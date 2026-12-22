import { useEffect, useState } from "react";
import { Loader2, Play, RefreshCw, Search, Stethoscope, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useTTS } from "@/features/study/hooks/useTTS";
import { getLangLabel } from "@/features/study/lib/languages";
import { regenerateOfflineNeuralAudio } from "@/features/study/lib/offlineNeuralTts";
import { clearVoicePlays, onVoicePlaysChanged, readVoicePlays, VOICE_CHECK_PHRASES, type VoicePlayRecord } from "@/features/study/lib/voicePlayLog";
import {
  auditVoiceLanguages,
  findCardsByText,
  removeWrongLanguageAudio,
  type ListLanguageIssue,
  type VoiceLanguageAudit,
} from "@/features/study/lib/voiceLanguageAudit";
import { getSpeechRate } from "./SpeechRateControl";

const ORIGIN: Record<VoicePlayRecord["origin"], string> = {
  stored: "áudio guardado",
  generated: "gerado agora",
  "phone-voice": "voz do celular",
  none: "não tocou",
};

const SOURCE: Record<string, string> = {
  "side-metadata": "idioma do lado do card",
  "list-metadata": "idioma da lista",
  "folder-metadata": "idioma da pasta",
  preference: "escolha sua",
  text: "detecção pelo texto (sem idioma cadastrado)",
  script: "sistema de escrita (alfabeto diferente do cadastrado)",
  none: "nenhuma",
};

const PROBLEM: Record<ListLanguageIssue["problem"], string> = {
  "missing-language": "a lista não tem os dois idiomas cadastrados; o texto decide",
  "deck-inverted": "os cards estão escritos ao contrário do cadastro; o estudo já troca os idiomas",
  "side-reads-as-other-language": "um lado tem textos no outro idioma da lista; a voz lê esses textos com o sotaque errado",
};

const label = (code: string | null | undefined) => (code ? getLangLabel(code) || code : "sem idioma");
const time = (at: number) => new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function Field({ name, value }: { name: string; value: string | number | undefined | null }) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-2 text-xs">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 break-words font-mono">{value}</dd>
    </div>
  );
}

function PlayRow({ record }: { record: VoicePlayRecord }) {
  const [cards, setCards] = useState<Awaited<ReturnType<typeof findCardsByText>> | null>(null);
  const [busy, setBusy] = useState<"find" | "regenerate" | null>(null);
  const registered = record.registered ?? record.listLanguage ?? record.folderLanguage;
  const sameLanguage = registered ? label(registered) === label(record.resolved) : true;

  const find = async () => {
    setBusy("find");
    try { setCards(await findCardsByText(record.original)); } catch { toast.error("Não consegui procurar os cards neste aparelho."); } finally { setBusy(null); }
  };

  const regenerate = async () => {
    if (!record.plan) return;
    setBusy("regenerate");
    try {
      const result = await regenerateOfflineNeuralAudio(record.plan);
      if (result.ok) toast.success(`Áudio refeito em ${label(record.plan.language)} (${((result.generationMs ?? 0) / 1000).toFixed(1)} s). Os outros áudios não mudaram.`);
      else toast.error(`Não consegui refazer este áudio: ${result.error ?? "erro"}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="space-y-2 rounded-lg border p-3">
      <p className="line-clamp-3 break-words text-sm font-medium">{record.original}</p>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{time(record.at)}</span>
        <span>Cadastrado: {label(registered)}</span>
        <span className={sameLanguage ? "" : "font-semibold text-destructive"}>Voz: {label(record.resolved)}</span>
        <span>{ORIGIN[record.origin]}{record.origin === "generated" && record.generationMs ? ` (${(record.generationMs / 1000).toFixed(1)} s)` : ""}</span>
        {record.segments ? <span>{record.segments} partes</span> : null}
      </p>
      {record.textSignal ? (
        <p className="text-xs text-amber-700 dark:text-amber-400">O detector acha que as palavras parecem {label(record.textSignal.split(" ")[0])}; a voz seguiu o idioma cadastrado ({label(registered)}). Corrija o card só se ele estiver mesmo no lado errado.</p>
      ) : null}
      <details className="text-xs">
        <summary className="cursor-pointer py-1 text-muted-foreground">Detalhes técnicos</summary>
        <dl className="mt-2 space-y-1">
          <Field name="Origem do idioma" value={SOURCE[record.source] ?? record.source} />
          <Field name="Motivo" value={record.reason} />
          <Field name="Texto enviado" value={record.plan?.text ?? record.spoken} />
          <Field name="Código enviado" value={record.plan?.language} />
          <Field name="Motor" value={record.provider === "native" ? "voz do celular (Android)" : "Supertonic (neural)"} />
          <Field name="Voz" value={record.plan?.voice ?? record.phoneVoice} />
          <Field name="Idioma da voz do celular" value={record.phoneLocale} />
          <Field name="Modelo" value={record.plan ? `${record.plan.model} @ ${record.plan.revision.slice(0, 10)}` : undefined} />
          <Field name="Velocidade" value={record.plan?.rate} />
          <Field name="Passos" value={record.plan?.steps} />
          <Field name="Pausas" value={record.plan?.pauses} />
          <Field name="Chave do áudio" value={record.plan?.key} />
          <Field name="Reserva usada" value={record.fallbackReason} />
          <Field name="Erro" value={record.error} />
          <Field name="Até começar a tocar" value={record.timeToPlaybackMs !== undefined ? `${record.timeToPlaybackMs} ms` : undefined} />
        </dl>
      </details>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => void find()} disabled={busy !== null}>
          {busy === "find" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}Achar o card
        </Button>
        {record.plan && record.provider === "neural" ? (
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => void regenerate()} disabled={busy !== null}>
            {busy === "regenerate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Refazer este áudio
          </Button>
        ) : null}
      </div>
      {cards ? (
        cards.length === 0 ? <p className="text-xs text-muted-foreground">Nenhum card tem exatamente este texto (pode ser um exemplo, uma regra ou uma palavra do glossário).</p> : (
          <ul className="space-y-1 text-xs">
            {cards.map((card) => (
              <li key={`${card.cardId}-${card.side}`} className="break-words">
                Lista <strong>{card.listTitle}</strong>, lado {card.side} ({label(card.side === "A" ? card.langA : card.langB)}) · <span className="font-mono">{card.cardId}</span>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </li>
  );
}

function AuditView({ audit, onCleaned }: { audit: VoiceLanguageAudit & { staleOnDevice: number }; onCleaned: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const clean = async () => {
    setCleaning(true);
    try {
      const removed = await removeWrongLanguageAudio();
      toast.success(`${removed} áudio(s) antigo(s) apagado(s) deste aparelho.`);
      onCleaned();
    } catch {
      toast.error("Não consegui apagar esses áudios.");
    } finally {
      setCleaning(false);
      setConfirming(false);
    }
  };
  const swaps = audit.listIssues.filter((issue) => issue.problem === "deck-inverted").length;
  const other = audit.listIssues.filter((issue) => issue.problem !== "deck-inverted");
  return (
    <div className="space-y-3 text-sm">
      <p>{audit.cards} cards em {audit.lists} listas. {swaps ? `${swaps} lista(s) têm os cards escritos ao contrário do cadastro e o estudo já troca os idiomas delas.` : ""}</p>
      {other.length ? (
        <ul className="space-y-2">
          {other.map((issue) => (
            <li key={`${issue.listId}-${issue.problem}-${issue.side ?? ""}`} className="rounded-md border p-2 text-xs">
              <p className="break-words font-medium">{issue.listTitle}{issue.folderTitle ? ` · ${issue.folderTitle}` : ""}</p>
              <p className="text-muted-foreground">
                {PROBLEM[issue.problem]}
                {issue.side ? ` (lado ${issue.side}, cadastrado ${label(issue.registered)}: ${issue.disagree} de ${issue.classified} textos parecem ${label(issue.looksLike)})` : ` (${label(issue.langA)} / ${label(issue.langB)})`}
              </p>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted-foreground">Nenhuma lista com idioma faltando ou com textos do outro idioma.</p>}
      {audit.sideSignalTotal ? (
        <details>
          <summary className="cursor-pointer">{audit.sideSignalTotal} texto(s) parecem o outro idioma da lista (a voz segue o cadastro)</summary>
          <ul className="mt-2 space-y-1 text-xs">
            {audit.sideSignals.map((signal) => (
              <li key={`${signal.cardId}-${signal.side}`} className="break-words">
                <strong>{signal.listTitle}</strong>, lado {signal.side} ({label(signal.registered)}): “{signal.text}” · <span className="font-mono">{signal.cardId}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <div className="space-y-2 rounded-md bg-muted p-3 text-xs">
        <p>
          A versão anterior lia {audit.wrongLanguageAudioTotal} texto(s) no idioma errado. Esses áudios ficaram guardados com o idioma errado e nenhum card os usa mais: os certos são feitos sozinhos.
          {audit.staleOnDevice ? ` ${audit.staleOnDevice} deles ainda ocupam espaço neste aparelho.` : " Nenhum deles ocupa espaço neste aparelho."}
        </p>
        {audit.staleOnDevice ? (
          confirming ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="destructive" size="sm" className="gap-1.5" onClick={() => void clean()} disabled={cleaning}>
                {cleaning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}Apagar {audit.staleOnDevice} áudio(s)
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={cleaning}>Cancelar</Button>
            </div>
          ) : <Button type="button" variant="outline" size="sm" onClick={() => setConfirming(true)}>Liberar esse espaço</Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">Nada foi mudado nos seus cards. Para corrigir um card, abra a lista e troque os lados ou o idioma.</p>
    </div>
  );
}

/**
 * Configurações › Voz › Diagnóstico: what each recent audio was asked and got, the voice-language check phrases, and
 * the language audit of the library. For the owner and for whoever fixes the app; never shown inside a game.
 */
export function VoiceDiagnosticsCard() {
  const [plays, setPlays] = useState<VoicePlayRecord[]>(readVoicePlays);
  const [audit, setAudit] = useState<(VoiceLanguageAudit & { staleOnDevice: number }) | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [checking, setChecking] = useState<number | "all" | null>(null);
  const { speak } = useTTS();

  useEffect(() => onVoicePlaysChanged(() => setPlays([...readVoicePlays()])), []);

  const runAudit = async () => {
    setAuditing(true);
    try { setAudit(await auditVoiceLanguages()); } catch { toast.error("A verificação só funciona no app instalado."); } finally { setAuditing(false); }
  };

  const hear = async (index: number) => {
    const phrase = VOICE_CHECK_PHRASES[index];
    setChecking(index);
    try { await speak(phrase.text, { langOverride: phrase.language, rate: getSpeechRate() }); } finally { setChecking((current) => (current === index ? null : current)); }
  };

  const hearAll = async () => {
    setChecking("all");
    try {
      for (const phrase of VOICE_CHECK_PHRASES) {
        const result = await speak(phrase.text, { langOverride: phrase.language, rate: getSpeechRate() });
        if (result.reason === "cancelled") break;
      }
    } finally {
      setChecking(null);
    }
  };

  return (
    <Card data-voice-diagnostics="true">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Stethoscope className="h-5 w-5 text-primary" />Diagnóstico da voz</CardTitle>
        <CardDescription>O idioma cadastrado de cada áudio e o que a voz recebeu. Nada aqui muda seus cards.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="space-y-2" aria-label="Últimos áudios">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Últimos áudios deste aparelho</h3>
            {plays.length ? <Button type="button" variant="ghost" size="sm" onClick={() => clearVoicePlays()}>Limpar</Button> : null}
          </div>
          {plays.length ? (
            <ul className="space-y-2">{plays.map((record) => <PlayRow key={`${record.at}-${record.original}`} record={record} />)}</ul>
          ) : <p className="text-sm text-muted-foreground">Toque o áudio de um card e ele aparece aqui.</p>}
        </section>

        <section className="space-y-2" aria-label="Frases de verificação">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Frases de verificação</h3>
            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => void hearAll()} disabled={checking !== null}>
              {checking === "all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}Ouvir todas
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Cada frase tem de soar no idioma ao lado. O que a voz recebeu aparece em “Últimos áudios”.</p>
          <ul className="divide-y rounded-md border">
            {VOICE_CHECK_PHRASES.map((phrase, index) => (
              <li key={`${phrase.language}-${phrase.text}`} className="flex items-center gap-2 px-2 py-1">
                <Button type="button" variant="ghost" size="icon" aria-label={`Ouvir: ${phrase.text}`} onClick={() => void hear(index)} disabled={checking !== null}>
                  {checking === index ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                </Button>
                <span className="min-w-0 flex-1 break-words text-sm">{phrase.text}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{label(phrase.language)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-2" aria-label="Idiomas dos cards">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Idiomas dos cards</h3>
            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => void runAudit()} disabled={auditing}>
              {auditing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}Verificar a biblioteca
            </Button>
          </div>
          {audit ? <AuditView audit={audit} onCleaned={() => void runAudit()} /> : (
            <p className="text-xs text-muted-foreground">Procura listas sem idioma ou com textos do outro idioma, e os áudios antigos gravados no idioma errado.</p>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
