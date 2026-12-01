import { supabase } from "@/integrations/supabase/client";
import { isDesktopLocalRuntime, openLocalDatabase } from "@/local";
import type { StudyPreset, StudyPresetOverride } from "./studyPreset";
import {
  localGlobalPreferenceKey,
  localListPreferenceKey,
  mapGlobalPreferenceRow,
  mapListPreferenceRow,
  normalizeGameMode,
  toGlobalPreferenceRow,
  toListPreferenceRow,
  type GlobalPreferenceRow,
  type ListPreferenceRow,
} from "./studyPreferenceRows";

export { mapGlobalPreferenceRow, mapListPreferenceRow, toGlobalPreferenceRow, toListPreferenceRow } from "./studyPreferenceRows";

type SupabaseLike = {
  from: (table: string) => any;
};

export function isMissingStudyPreferenceSchemaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const input = error as { code?: unknown; message?: unknown };
  const code = typeof input.code === "string" ? input.code : "";
  const message = typeof input.message === "string" ? input.message.toLowerCase() : "";
  return ["42P01", "42703", "PGRST204", "PGRST205"].includes(code)
    || message.includes("user_study_preferences") && message.includes("not found")
    || message.includes("user_list_study_preferences") && message.includes("not found")
    || message.includes("game_mode") && message.includes("column")
    || message.includes("play_target") && message.includes("column")
    || message.includes("study_flow_mode") && message.includes("column")
    || message.includes("write_activity_mode") && message.includes("column")
    || message.includes("write_rewrite_side") && message.includes("column")
    || message.includes("write_rewrite_prompt_mode") && message.includes("column")
    || message.includes("write_correction_mode") && message.includes("column");
}

export function isUnacknowledgedPreferenceWrite(error: unknown): boolean {
  return Boolean(
    error
    && typeof error === "object"
    && (error as { name?: unknown }).name === "UnacknowledgedPreferenceWriteError",
  );
}

export function isRetryableStudyPreferenceError(error: unknown): boolean {
  if (isMissingStudyPreferenceSchemaError(error)) return true;
  if (isUnacknowledgedPreferenceWrite(error)) return true;
  if (!error || typeof error !== "object") return false;
  const input = error as { status?: unknown; message?: unknown; code?: unknown };
  const status = typeof input.status === "number" ? input.status : 0;
  const message = typeof input.message === "string" ? input.message.toLowerCase() : "";
  const code = typeof input.code === "string" ? input.code : "";
  return status >= 500
    || status === 0
    || ["57014", "08000", "08003", "08006"].includes(code)
    || message.includes("fetch")
    || message.includes("network")
    || message.includes("timeout");
}

// The local table holds one row per person, so a preset saved in one mode used to overwrite the others.
// Each mode and each list keeps its own entry in app_preferences. The old row and the list preferences
// recovered from the cloud are only read until the first change.
const localGlobalKey = localGlobalPreferenceKey;
const localListKey = localListPreferenceKey;

async function readLocalPreference<T>(key: string): Promise<{ value: T | null } | null> {
  const rows = await (await openLocalDatabase()).select<Array<{ value_json: string }>>(
    "SELECT value_json FROM app_preferences WHERE key = $1 LIMIT 1",
    [key],
  );
  return rows[0] ? { value: JSON.parse(rows[0].value_json) as T | null } : null;
}

async function writeLocalPreference(key: string, value: unknown): Promise<void> {
  await (await openLocalDatabase()).execute(
    "INSERT INTO app_preferences (key, value_json, updated_at) VALUES ($1, $2, datetime('now')) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')",
    [key, JSON.stringify(value)],
  );
}

export function createStudyPreferenceRepository(client: SupabaseLike = supabase as unknown as SupabaseLike) {
  return {
    async readGlobal(userId: string, gameMode: StudyPreset["mode"]): Promise<StudyPreset | null> {
      const identityMode = normalizeGameMode(gameMode);
      if (isDesktopLocalRuntime()) {
        const saved = await readLocalPreference<GlobalPreferenceRow>(localGlobalKey(userId, identityMode));
        if (saved) return mapGlobalPreferenceRow(saved.value, identityMode);
        const rows = await (await openLocalDatabase()).select<GlobalPreferenceRow[]>(
          "SELECT game_mode, mode, direction, card_order, scope, fast_mode, play_mode, play_side, play_target, study_flow_mode, write_activity_mode, write_rewrite_side, write_rewrite_prompt_mode, write_correction_mode FROM user_study_preferences WHERE user_id = $1 LIMIT 1",
          [userId],
        );
        return mapGlobalPreferenceRow(rows[0] ?? null, identityMode);
      }
      const { data, error } = await client
        .from("user_study_preferences")
        .select("game_mode,mode,direction,card_order,scope,fast_mode,play_mode,play_side,play_target,study_flow_mode,write_activity_mode,write_rewrite_side,write_rewrite_prompt_mode,write_correction_mode")
        .eq("user_id", userId)
        .eq("game_mode", identityMode)
        .maybeSingle();
      if (error) throw error;
      return mapGlobalPreferenceRow(data, identityMode);
    },

    async upsertGlobal(
      userId: string,
      gameMode: StudyPreset["mode"],
      preset: StudyPreset,
    ): Promise<void> {
      const identityMode = normalizeGameMode(gameMode);
      if (isDesktopLocalRuntime()) {
        await writeLocalPreference(localGlobalKey(userId, identityMode), toGlobalPreferenceRow(userId, preset, identityMode));
        return;
      }
      const { data, error } = await client
        .from("user_study_preferences")
        .upsert(toGlobalPreferenceRow(userId, preset, identityMode), {
          onConflict: "user_id,game_mode",
        })
        .select("user_id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        const unacknowledged = new Error("O banco não confirmou a preferência global salva");
        unacknowledged.name = "UnacknowledgedPreferenceWriteError";
        throw unacknowledged;
      }
    },

    async readListOverride(
      userId: string,
      listId: string,
      gameMode: StudyPreset["mode"],
    ): Promise<StudyPresetOverride | null> {
      const identityMode = normalizeGameMode(gameMode);
      if (isDesktopLocalRuntime()) {
        const saved = await readLocalPreference<ListPreferenceRow>(localListKey(userId, listId, identityMode));
        if (saved) return mapListPreferenceRow(saved.value, identityMode);
        const recovered = await (await openLocalDatabase()).select<Array<{ row_json: string }>>(
          "SELECT row_json FROM recovery_rows WHERE table_name = 'user_list_study_preferences' AND json_extract(row_json, '$.list_id') = $1 AND json_extract(row_json, '$.game_mode') = $2 LIMIT 1",
          [listId, identityMode],
        );
        return recovered[0] ? mapListPreferenceRow(JSON.parse(recovered[0].row_json), identityMode) : null;
      }
      const { data, error } = await client
        .from("user_list_study_preferences")
        .select("game_mode,mode,direction,card_order,scope,fast_mode,play_mode,play_side,play_target,study_flow_mode,write_activity_mode,write_rewrite_side,write_rewrite_prompt_mode,write_correction_mode")
        .eq("user_id", userId)
        .eq("list_id", listId)
        .eq("game_mode", identityMode)
        .maybeSingle();
      if (error) throw error;
      return mapListPreferenceRow(data, identityMode);
    },

    async upsertListOverride(
      userId: string,
      listId: string,
      gameMode: StudyPreset["mode"],
      override: StudyPresetOverride,
    ): Promise<void> {
      const identityMode = normalizeGameMode(gameMode);
      if (isDesktopLocalRuntime()) {
        await writeLocalPreference(localListKey(userId, listId, identityMode), toListPreferenceRow(userId, listId, override, identityMode));
        return;
      }
      const { data, error } = await client
        .from("user_list_study_preferences")
        .upsert(toListPreferenceRow(userId, listId, override, identityMode), {
          onConflict: "user_id,list_id,game_mode",
        })
        .select("user_id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        const unacknowledged = new Error("O banco não confirmou a preferência da lista salva");
        unacknowledged.name = "UnacknowledgedPreferenceWriteError";
        throw unacknowledged;
      }
    },

    async deleteListOverride(
      userId: string,
      listId: string,
      gameMode: StudyPreset["mode"],
    ): Promise<void> {
      const identityMode = normalizeGameMode(gameMode);
      if (isDesktopLocalRuntime()) {
        // An explicit null, so a preference recovered from the cloud does not come back.
        await writeLocalPreference(localListKey(userId, listId, identityMode), null);
        return;
      }
      const { error } = await client
        .from("user_list_study_preferences")
        .delete()
        .eq("user_id", userId)
        .eq("list_id", listId)
        .eq("game_mode", identityMode);
      if (error) throw error;
    },
  };
}

export type StudyPreferenceRepository = ReturnType<typeof createStudyPreferenceRepository>;
