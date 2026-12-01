import { supabase } from "@/integrations/supabase/client";
import { isDesktopLocalRuntime, openLocalDatabase } from "@/local";

/** Update one face of one card without touching text, progress or its other face. */
export async function saveStudyCardImage(id: string, side: "A" | "B", value: string | null): Promise<void> {
  const column = side === "A" ? "image_url_a" : "image_url_b";
  if (isDesktopLocalRuntime()) {
    const result = await (await openLocalDatabase()).execute(`UPDATE flashcards SET ${column}=$1 WHERE id=$2 AND owner_id=$3 AND deleted_at IS NULL`, [value, id, "local-admin"]);
    if (!result.rowsAffected) throw new Error("O card não está disponível para edição.");
  } else {
    const { data, error } = await supabase.from("flashcards").update({ [column]: value } as any).eq("id", id).select("id").maybeSingle();
    if (error) throw error;
    if (!data?.id) throw new Error("O banco não confirmou a alteração da imagem.");
  }
}

/** Update a deck in memory, including a selected layer, without changing session order. */
export function patchStudyCardImage<T extends { id: string }>(cards: T[], id: string, side: "A" | "B", value: string | null): T[] {
  const column = side === "A" ? "image_url_a" : "image_url_b";
  return cards.map((card) => {
    if (card.id === id) return { ...card, [column]: value };
    const layers = (card as T & { __layers?: T[] }).__layers;
    return layers?.some((layer) => layer.id === id)
      ? { ...card, __layers: layers.map((layer) => layer.id === id ? { ...layer, [column]: value } : layer) }
      : card;
  });
}
