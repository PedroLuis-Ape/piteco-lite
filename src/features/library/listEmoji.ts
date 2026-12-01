import { FOLDER_EMOJI_CHOICES } from "@/features/library/folderEmoji";

export const DEFAULT_LIST_EMOJI = "🎮";

// Lists use the same curated palette as folders so the visual language stays
// consistent across the library. Custom pasted emojis are still supported.
export const LIST_EMOJI_CHOICES = FOLDER_EMOJI_CHOICES;

export function resolveListEmoji(cloudEmoji: string | null | undefined): string {
  const normalized = cloudEmoji?.trim();
  return normalized || DEFAULT_LIST_EMOJI;
}
