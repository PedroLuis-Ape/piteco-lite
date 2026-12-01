/** Layered cards in the local database: one principal row that never plays, and its ordered layers. Same shape as the cloud RPCs. */
import { insertLocalCard } from "./cardWrites";
import { openLocalDatabase, withLocalTransaction } from "./database";

const OWNER = "local-admin";

export interface LocalLayerDraft {
  id?: string | null;
  front: string;
  back: string;
  example?: string | null;
  exampleTranslation?: string | null;
  shortObservation?: string | null;
}

export interface LocalLayerRow {
  id: string;
  term: string;
  translation: string;
  example_text: string | null;
  example_translation: string | null;
  layer_index: number | null;
}

export async function listLocalLayers(principalId: string): Promise<LocalLayerRow[]> {
  const db = await openLocalDatabase();
  return db.select<LocalLayerRow[]>(
    "SELECT id, term, translation, example_text, example_translation, layer_index FROM flashcards WHERE owner_id = $1 AND parent_card_id = $2 AND deleted_at IS NULL ORDER BY layer_index, rowid LIMIT 500",
    [OWNER, principalId],
  );
}

export async function saveLocalLayeredGroup(input: {
  principalId?: string | null;
  listId: string;
  title: string;
  layers: LocalLayerDraft[];
}): Promise<{ principalId: string; layerIds: string[] }> {
  const principalId = input.principalId ?? crypto.randomUUID();
  const stored = input.principalId ? await listLocalLayers(input.principalId) : [];
  const kept = new Set(input.layers.map((layer) => layer.id).filter(Boolean));
  const layerIds: string[] = [];
  await withLocalTransaction(async (tx) => {
    if (input.principalId) {
      await tx.execute(
        "UPDATE flashcards SET term = $1, translation = $2, updated_at = datetime('now') WHERE id = $3 AND owner_id = $4",
        [input.title, input.layers[0].back, principalId, OWNER],
      );
    } else {
      await insertLocalCard(tx, { id: principalId, list_id: input.listId, owner_id: OWNER, term: input.title, translation: input.layers[0].back });
    }
    for (const row of stored) {
      if (!kept.has(row.id)) {
        await tx.execute("UPDATE flashcards SET deleted_at = datetime('now') WHERE id = $1 AND owner_id = $2", [row.id, OWNER]);
      }
    }
    for (const [index, layer] of input.layers.entries()) {
      const values = [layer.front, layer.back, layer.example ?? null, layer.exampleTranslation ?? null, layer.shortObservation ?? null, index];
      if (layer.id) {
        await tx.execute(
          "UPDATE flashcards SET term = $1, translation = $2, example_text = $3, example_translation = $4, short_explanation = COALESCE($5, short_explanation), layer_index = $6, updated_at = datetime('now') WHERE id = $7 AND owner_id = $8",
          [...values, layer.id, OWNER],
        );
        layerIds.push(layer.id);
      } else {
        const id = crypto.randomUUID();
        await insertLocalCard(tx, {
          id,
          list_id: input.listId,
          owner_id: OWNER,
          term: layer.front,
          translation: layer.back,
          example_text: layer.example ?? null,
          example_translation: layer.exampleTranslation ?? null,
          short_explanation: layer.shortObservation ?? null,
          layer_index: index,
          parent_card_id: principalId,
          status_group_uid: principalId,
        });
        layerIds.push(id);
      }
    }
  });
  return { principalId, layerIds };
}

export async function mergeLocalCardsIntoLayers(input: { listId: string; cardIds: string[]; title: string }): Promise<{ principalId: string }> {
  const db = await openLocalDatabase();
  const placeholders = input.cardIds.map((_, index) => `$${index + 3}`).join(", ");
  const rows = await db.select<Array<{ id: string; translation: string; parent_card_id: string | null }>>(
    `SELECT id, translation, parent_card_id FROM flashcards WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL AND id IN (${placeholders})`,
    [OWNER, input.listId, ...input.cardIds],
  );
  if (rows.length !== input.cardIds.length) throw new Error("Alguns cards não existem mais nesta lista.");
  if (rows.some((row) => row.parent_card_id)) throw new Error("Um card em camadas não pode ser mesclado de novo. Separe as camadas primeiro.");
  const first = rows.find((row) => row.id === input.cardIds[0])!;
  const principalId = crypto.randomUUID();
  await withLocalTransaction(async (tx) => {
    await insertLocalCard(tx, { id: principalId, list_id: input.listId, owner_id: OWNER, term: input.title, translation: first.translation });
    for (const [index, id] of input.cardIds.entries()) {
      await tx.execute(
        "UPDATE flashcards SET parent_card_id = $1, status_group_uid = $1, layer_index = $2, updated_at = datetime('now') WHERE id = $3 AND owner_id = $4",
        [principalId, index, id, OWNER],
      );
    }
  });
  return { principalId };
}

export async function unmergeLocalLayers(principalId: string): Promise<void> {
  await withLocalTransaction(async (tx) => {
    await tx.execute(
      "UPDATE flashcards SET parent_card_id = NULL, status_group_uid = id, layer_index = NULL, updated_at = datetime('now') WHERE owner_id = $1 AND parent_card_id = $2",
      [OWNER, principalId],
    );
    await tx.execute("UPDATE flashcards SET deleted_at = datetime('now') WHERE id = $1 AND owner_id = $2", [principalId, OWNER]);
  });
}
