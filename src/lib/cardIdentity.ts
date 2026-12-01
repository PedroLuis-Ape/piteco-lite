/**
 * The one rule for "the same card": both sides equal, ignoring case, spacing and how Unicode happens to encode an
 * accent. Accents themselves still count, because "pais" and "país" are different words.
 */
import { stripColorTags } from "./semanticText";

export function normalizeCardText(value: string | null | undefined): string {
  return stripColorTags(String(value ?? "")).normalize("NFC").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

export function cardIdentity(front: string | null | undefined, back: string | null | undefined): string {
  return `${normalizeCardText(front)}\u0000${normalizeCardText(back)}`;
}
