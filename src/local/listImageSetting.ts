/**
 * "Mostrar imagem antes da resposta": a list whose pictures only illustrate can show them before the answer even in the
 * gamified mode. Off unless the person (or the AI, through the MCP) turns it on.
 *
 * Kept in app_preferences, one row per list that has it on, like the other per-list study choices: it is a choice of
 * this device and does not travel with the list.
 */
import { openLocalDatabase } from "./database";

export const imageBeforeAnswerKey = (listId: string) => `list_image_before_answer:${listId}`;

export async function getImageBeforeAnswer(listId: string): Promise<boolean> {
  const rows = await (await openLocalDatabase()).select<Array<{ value_json: string }>>("SELECT value_json FROM app_preferences WHERE key = $1 LIMIT 1", [imageBeforeAnswerKey(listId)]);
  return rows[0]?.value_json === "true";
}

export async function setImageBeforeAnswer(listId: string, on: boolean): Promise<void> {
  const db = await openLocalDatabase();
  if (on) {
    await db.execute(
      "INSERT INTO app_preferences (key, value_json, updated_at) VALUES ($1, 'true', datetime('now')) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
      [imageBeforeAnswerKey(listId)],
    );
  } else {
    await db.execute("DELETE FROM app_preferences WHERE key = $1", [imageBeforeAnswerKey(listId)]);
  }
}
