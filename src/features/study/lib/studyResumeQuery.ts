/**
 * Query única do card "Voltar para onde parou".
 *
 * Antes: o ponteiro local (`ape_state_study_resume:v2:<scope>`) era a
 * prioridade absoluta e só era consultado o remoto quando ele não existia.
 * Como apenas `/study` publicava o ponteiro, qualquer sessão criada em outra
 * superfície (Prática Mista, outro aparelho, outra aba) ficava invisível e o
 * card permanecia preso na lista antiga, mesmo com a sessão nova aberta em
 * `study_sessions`.
 *
 * Agora (P0 2026-09-15): o ponteiro continua sendo a identidade exata da sessão
 * do aparelho, mas a decisão é por ÚLTIMA INTERAÇÃO REAL DO USUÁRIO
 * (`study_sessions.last_activity_at`, escrito só pelo RPC de atividade). O
 * `updated_at` só participa como fallback legado, para usuários que ainda não
 * têm nenhuma atividade rastreada. Sessão concluída pode ser a última atividade
 * — nesse caso o card fica vazio e nenhuma sessão antiga ressuscita.
 */
import {
  clearStudyResumePointer,
  isStudySessionCompleted,
  readStudyResumePointer,
  studyResumePointerMatchesInstitution,
  writeStudyResumePointer,
  type StudyResumeSnapshotV2,
} from "./studyResumePointer";
import {
  RESUMABLE_STUDY_SESSION_COLUMNS,
  deriveStudyResumeProgress,
  resumableFromPointer,
  resumableFromRemoteSession,
  type ResumableStudySession,
} from "./resumableStudySession";
import { selectStudyResumeByActivity } from "./studyResumeSelection";
import { isDesktopLocalRuntime } from "@/local/runtime";
import { countLocalFlashcards, getLocalList } from "@/local/libraryRepository";
import { getLocalStudySession, listLocalResumeCandidates } from "@/local/studyRepository";

type StudyResumeRow = Record<string, any>;

export interface StudyResumeResponse {
  data: unknown;
  error: { message?: string } | null;
}

export interface StudyResumeQueryBuilder extends PromiseLike<StudyResumeResponse> {
  select(columns: string): StudyResumeQueryBuilder;
  eq(column: string, value: unknown): StudyResumeQueryBuilder;
  order(column: string, options: { ascending: boolean; nullsFirst?: boolean }): StudyResumeQueryBuilder;
  limit(count: number): StudyResumeQueryBuilder;
  maybeSingle(): PromiseLike<StudyResumeResponse>;
}

export interface StudyResumeQueryClient {
  from(table: string): StudyResumeQueryBuilder;
}

export type StudyResumeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface LatestStudyResumeInput {
  userId: string;
  institutionId: string | null;
  client: StudyResumeQueryClient;
  storage?: StudyResumeStorage | null;
  now?: number;
}

/** Mesmo limite histórico: sessões abertas recentes são poucas por usuário. */
const RECENT_OPEN_SESSION_LIMIT = 10;
/** Últimas atividades reais rastreadas (inclui sessões concluídas). */
const RECENT_ACTIVITY_SESSION_LIMIT = 10;

function listFromRow(row: StudyResumeRow): StudyResumeRow | null {
  const list = Array.isArray(row?.lists) ? row.lists[0] : row?.lists;
  return list && typeof list.id === "string" ? list : null;
}

interface PointerCandidateOutcome {
  /** A sessão apontada não existe mais (concluída, removida ou sem acesso). */
  missing: boolean;
  session: ResumableStudySession | null;
}

async function readPointerCandidate(input: {
  userId: string;
  pointer: StudyResumeSnapshotV2;
  client: StudyResumeQueryClient;
}): Promise<PointerCandidateOutcome | null> {
  const { pointer } = input;
  let query = input.client
    .from("study_sessions")
    .select(RESUMABLE_STUDY_SESSION_COLUMNS)
    .eq("id", pointer.sessionId)
    .eq("user_id", input.userId)
    .eq("mode", pointer.gameMode)
    .eq("completed", false);
  if (pointer.resourceKind === "list") {
    query = query.eq("list_id", pointer.resourceId);
  }
  const { data, error } = await query.maybeSingle();
  // Falha de transporte não autoriza apagar o ponteiro: o chamador mantém a
  // sessão do aparelho como candidata degradada.
  if (error) return null;

  const row = (data ?? null) as StudyResumeRow | null;
  if (!row) return { missing: true, session: null };

  const remoteResume = resumableFromRemoteSession(row);
  if (pointer.resourceKind === "list" && !remoteResume) {
    return { missing: true, session: null };
  }

  const progress = remoteResume ?? deriveStudyResumeProgress({
    sessionSnapshot: row.session_snapshot,
    cardsOrder: row.cards_order,
    currentIndex: row.current_index,
  });
  const list = listFromRow(row);
  return {
    missing: false,
    session: resumableFromPointer(pointer, {
      title: remoteResume?.title ?? (typeof list?.title === "string" ? list.title : null),
      totalCards: progress.totalCards,
      progressCount: progress.progressCount,
      progressUnit: progress.progressUnit,
    }),
  };
}

/**
 * Windows: the pointer is a device cache, and the local database says whether its session can still be resumed.
 * Closing a row or deleting a list does not reach the pointer. A failed read says nothing about the session.
 */
async function readLocalPointerCandidate(input: {
  userId: string;
  pointer: StudyResumeSnapshotV2;
}): Promise<PointerCandidateOutcome | null> {
  const { userId, pointer } = input;
  if (pointer.resourceKind !== "list") return null;
  try {
    const [row, list, liveCards] = await Promise.all([
      getLocalStudySession(userId, pointer.sessionId, pointer.resourceId, pointer.gameMode, false),
      getLocalList(userId, pointer.resourceId),
      countLocalFlashcards(userId, pointer.resourceId),
    ]);
    if (!row || !list || liveCards === 0) return { missing: true, session: null };
    const progress = deriveStudyResumeProgress({
      sessionSnapshot: row.session_snapshot,
      cardsOrder: row.cards_order,
      currentIndex: row.current_index,
    });
    return {
      missing: false,
      session: resumableFromPointer(pointer, {
        title: list.title,
        totalCards: progress.totalCards,
        progressCount: progress.progressCount,
        progressUnit: progress.progressUnit,
      }),
    };
  } catch {
    return null;
  }
}

async function readRecentOpenSessions(input: {
  userId: string;
  client: StudyResumeQueryClient;
  storage: StudyResumeStorage | null;
}): Promise<ResumableStudySession[] | null> {
  const { data, error } = await input.client
    .from("study_sessions")
    .select(RESUMABLE_STUDY_SESSION_COLUMNS)
    .eq("user_id", input.userId)
    .eq("completed", false)
    .order("updated_at", { ascending: false })
    .limit(RECENT_OPEN_SESSION_LIMIT);
  if (error) return null;

  const rows = Array.isArray(data) ? (data as StudyResumeRow[]) : [];
  const candidates: ResumableStudySession[] = [];
  for (const row of rows) {
    const resume = resumableFromRemoteSession(row);
    if (!resume) continue;
    // Conclusão confirmada localmente (a gravação remota ainda pode estar na
    // fila) já terminou para o usuário e não pode ressuscitar no card.
    if (input.storage && isStudySessionCompleted(input.userId, resume.sessionId, input.storage)) continue;
    candidates.push(resume);
  }
  return candidates;
}

/**
 * Últimas INTERAÇÕES REAIS do usuário (`last_activity_at`), incluindo sessões
 * concluídas: uma sessão concluída pode ser a última atividade e, nesse caso, o
 * card precisa ficar vazio em vez de ressuscitar uma sessão antiga aberta.
 */
async function readRecentActivitySessions(input: {
  userId: string;
  client: StudyResumeQueryClient;
  storage: StudyResumeStorage | null;
}): Promise<ResumableStudySession[] | null> {
  const { data, error } = await input.client
    .from("study_sessions")
    .select(RESUMABLE_STUDY_SESSION_COLUMNS)
    .eq("user_id", input.userId)
    .order("last_activity_at", { ascending: false, nullsFirst: false })
    .limit(RECENT_ACTIVITY_SESSION_LIMIT);
  if (error) return null;

  const rows = Array.isArray(data) ? (data as StudyResumeRow[]) : [];
  const candidates: ResumableStudySession[] = [];
  for (const row of rows) {
    const resume = resumableFromRemoteSession(row, { allowCompleted: true });
    if (!resume) continue;
    if (resume.lastActivityAt === null) continue;
    const locallyCompleted = Boolean(
      input.storage && isStudySessionCompleted(input.userId, resume.sessionId, input.storage),
    );
    candidates.push(locallyCompleted ? { ...resume, completed: true } : resume);
  }
  return candidates;
}

/**
 * Personal edition: the same two candidate sets as the remote path (last activity, finished included; and open
 * sessions), read from the local database for the chosen institution. A failed read gives nulls, which leaves the
 * device pointer to decide, as a transport failure does on the web.
 */
async function readLocalSessions(input: {
  userId: string;
  institutionId: string | null;
  storage: StudyResumeStorage | null;
}): Promise<[ResumableStudySession[] | null, ResumableStudySession[] | null]> {
  let rows: Awaited<ReturnType<typeof listLocalResumeCandidates>>;
  try {
    rows = await listLocalResumeCandidates(input.userId, input.institutionId, RECENT_ACTIVITY_SESSION_LIMIT);
  } catch {
    return [null, null];
  }
  const completedHere = (sessionId: string) => Boolean(input.storage && isStudySessionCompleted(input.userId, sessionId, input.storage));
  const activity: ResumableStudySession[] = [];
  for (const row of rows.recent) {
    const resume = resumableFromRemoteSession(row, { allowCompleted: true });
    if (!resume || resume.lastActivityAt === null) continue;
    activity.push(completedHere(resume.sessionId) ? { ...resume, completed: true } : resume);
  }
  const open: ResumableStudySession[] = [];
  for (const row of rows.open) {
    const resume = resumableFromRemoteSession(row);
    if (resume && !completedHere(resume.sessionId)) open.push(resume);
  }
  return [activity, open];
}

export async function fetchLatestStudyResume(
  input: LatestStudyResumeInput,
): Promise<ResumableStudySession | null> {
  const { userId, client } = input;
  if (!userId) return null;

  const storage = input.storage ?? null;
  const now = input.now ?? Date.now();
  const storedPointer = storage ? readStudyResumePointer(userId, storage, now) : null;
  const pointer = storedPointer && studyResumePointerMatchesInstitution(storedPointer, input.institutionId)
    ? storedPointer
    : null;

  // Personal edition (PC and phone): sessions live only in the local database, which plays the part of the remote
  // sources. The device pointer is a single slot that the last session played overwrites, so on its own it lost
  // the session of every other institution.
  const remoteReads = !isDesktopLocalRuntime();
  const readPointer = (found: StudyResumeSnapshotV2) => (remoteReads
    ? readPointerCandidate({ userId, pointer: found, client })
    : readLocalPointerCandidate({ userId, pointer: found }));
  const [pointerOutcome, [activitySessions, legacySessions]] = await Promise.all([
    pointer ? readPointer(pointer) : Promise.resolve(null),
    remoteReads
      ? Promise.all([
        readRecentActivitySessions({ userId, client, storage }),
        readRecentOpenSessions({ userId, client, storage }),
      ])
      : readLocalSessions({ userId, institutionId: input.institutionId, storage }),
  ]);

  // `missing` = a linha apontada não existe mais: o ponteiro não pode ser
  // usado como candidato. Só a falha de transporte mantém a sessão do aparelho.
  const pointerSession = pointerOutcome
    ? (pointerOutcome.missing ? null : pointerOutcome.session)
    : (pointer ? resumableFromPointer(pointer) : null);
  // A mesma sessão pode aparecer nas duas consultas; a versão com atividade
  // rastreada tem precedência.
  const remote: ResumableStudySession[] = [...(activitySessions ?? [])];
  const seen = new Set(remote.map((session) => session.sessionId));
  for (const session of legacySessions ?? []) {
    if (seen.has(session.sessionId)) continue;
    seen.add(session.sessionId);
    remote.push(session);
  }
  // Sem nenhuma das duas fontes confiáveis, o card não pode inventar sessão.
  // Personal edition: the local database could not be read and there is no
  // pointer, so there is nothing to offer. Keep the error for the web path,
  // where it distinguishes transport failure from an empty account.
  if (!activitySessions && !legacySessions && !pointerSession) {
    if (isDesktopLocalRuntime()) {
      if (storage && pointerOutcome?.missing) clearStudyResumePointer(userId, storage);
      return null;
    }
    throw new Error("study-resume-unavailable");
  }

  const selection = selectStudyResumeByActivity({
    pointer: pointerSession,
    remote,
    institutionId: input.institutionId,
  });
  const winner = selection.resume;

  if (storage) {
    if (pointer && pointerOutcome?.missing) clearStudyResumePointer(userId, storage);
    // A última atividade é de uma sessão concluída: o ponteiro do aparelho não
    // pode continuar apontando para uma sessão que não é mais retomável.
    if (pointer && !winner && selection.contract === "activity") {
      clearStudyResumePointer(userId, storage);
    }
    const winnerCameFromPointer = Boolean(pointerSession && winner && winner.sessionId === pointerSession.sessionId);
    if (winner && !winnerCameFromPointer) {
      // O ponteiro é um cache da sessão exata do aparelho: realinhar mantém o
      // botão Continuar apontando para a mesma lista exibida no card.
      writeStudyResumePointer({
        userId,
        sessionId: winner.sessionId,
        resourceKind: winner.resourceKind,
        resourceId: winner.resourceId,
        gameMode: winner.gameMode,
        institutionId: winner.institutionId,
        path: winner.path,
        settingsSummary: winner.settings,
        currentIndex: winner.currentIndex,
        currentCardId: winner.currentCardId,
        layerIndex: winner.layerIndex,
        activityRevision: winner.activityRevision,
      }, storage);
    }
  }

  return winner;
}
