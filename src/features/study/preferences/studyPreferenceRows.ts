/**
 * The rows study preferences are stored in, and how they map to a preset. Pure: the screens (through
 * studyPreferenceRepository) and the local MCP use the same mapping.
 */
import {
  normalizeStudyPreset,
  normalizeStudyPresetOverride,
  type StudyPreset,
  type StudyPresetOverride,
} from "./studyPreset";

export type GlobalPreferenceRow = {
  game_mode?: unknown;
  mode?: unknown;
  direction?: unknown;
  card_order?: unknown;
  scope?: unknown;
  fast_mode?: unknown;
  /** @deprecated contrato v2 — lido apenas para migrar. */
  play_mode?: unknown;
  /** @deprecated contrato v2 — lido apenas para migrar. */
  play_side?: unknown;
  play_target?: unknown;
  study_flow_mode?: unknown;
  write_activity_mode?: unknown;
  write_rewrite_side?: unknown;
  write_rewrite_prompt_mode?: unknown;
  write_correction_mode?: unknown;
};

export type ListPreferenceRow = GlobalPreferenceRow;

export function normalizeGameMode(value: unknown): StudyPreset["mode"] {
  return normalizeStudyPreset({ mode: value }).mode;
}

export function mapGlobalPreferenceRow(
  row: GlobalPreferenceRow | null | undefined,
  gameMode?: StudyPreset["mode"],
): StudyPreset | null {
  if (!row) return null;
  const identityMode = normalizeGameMode(gameMode ?? row.game_mode ?? row.mode);
  return normalizeStudyPreset({
    mode: identityMode,
    direction: row.direction,
    order: row.card_order,
    scope: row.scope,
    fastMode: row.fast_mode,
    playTarget: row.play_target,
    playMode: row.play_mode,
    playSide: row.play_side,
    studyFlowMode: row.study_flow_mode,
    writeActivityMode: row.write_activity_mode,
    writeRewriteSide: row.write_rewrite_side,
    writeRewritePromptMode: row.write_rewrite_prompt_mode,
    writeCorrectionMode: row.write_correction_mode,
  });
}

export function mapListPreferenceRow(
  row: ListPreferenceRow | null | undefined,
  gameMode?: StudyPreset["mode"],
): StudyPresetOverride | null {
  if (!row) return null;
  const override = normalizeStudyPresetOverride({
    mode: gameMode ? undefined : row.mode,
    direction: row.direction,
    order: row.card_order,
    scope: row.scope,
    fastMode: row.fast_mode,
    playTarget: row.play_target,
    playMode: row.play_mode,
    playSide: row.play_side,
    studyFlowMode: row.study_flow_mode,
    writeActivityMode: row.write_activity_mode,
    writeRewriteSide: row.write_rewrite_side,
    writeRewritePromptMode: row.write_rewrite_prompt_mode,
    writeCorrectionMode: row.write_correction_mode,
  });
  return Object.keys(override).length > 0 ? override : null;
}

export function toGlobalPreferenceRow(
  userId: string,
  preset: StudyPreset,
  gameMode: StudyPreset["mode"] = preset.mode,
) {
  const identityMode = normalizeGameMode(gameMode);
  const normalized = normalizeStudyPreset({ ...preset, mode: identityMode });
  return {
    user_id: userId,
    game_mode: identityMode,
    mode: identityMode,
    direction: normalized.direction,
    card_order: normalized.order,
    scope: normalized.scope,
    fast_mode: normalized.fastMode,
    play_target: normalized.playTarget,
    study_flow_mode: normalized.studyFlowMode,
    write_activity_mode: normalized.writeActivityMode,
    write_rewrite_side: normalized.writeRewriteSide,
    write_rewrite_prompt_mode: normalized.writeRewritePromptMode,
    write_correction_mode: normalized.writeCorrectionMode,
  };
}

export function toListPreferenceRow(
  userId: string,
  listId: string,
  override: StudyPresetOverride,
  gameMode: StudyPreset["mode"] = normalizeGameMode(override.mode),
) {
  const identityMode = normalizeGameMode(gameMode);
  const normalized = normalizeStudyPresetOverride(override);
  return {
    user_id: userId,
    list_id: listId,
    game_mode: identityMode,
    mode: null,
    direction: normalized.direction ?? null,
    card_order: normalized.order ?? null,
    scope: normalized.scope ?? null,
    fast_mode: normalized.fastMode ?? null,
    play_target: normalized.playTarget ?? null,
    study_flow_mode: normalized.studyFlowMode ?? null,
    write_activity_mode: normalized.writeActivityMode ?? null,
    write_rewrite_side: normalized.writeRewriteSide ?? null,
    write_rewrite_prompt_mode: normalized.writeRewritePromptMode ?? null,
    write_correction_mode: normalized.writeCorrectionMode ?? null,
  };
}

// In the personal edition each mode and each list keeps its own entry in app_preferences.
export const localGlobalPreferenceKey = (userId: string, mode: StudyPreset["mode"]) => `study_preset:${userId}:${mode}`;
export const localListPreferenceKey = (userId: string, listId: string, mode: StudyPreset["mode"]) => `study_list_preset:${userId}:${listId}:${mode}`;
