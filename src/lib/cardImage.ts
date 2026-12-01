/**
 * Pictures on cards. A picture the person sends from the computer is shrunk and kept inside the card, as a data URL in
 * the same column a link would use. It lives in the database file, so the backups carry it and nothing depends on a
 * folder or on the internet; and the page's security policy already allows it.
 */
import { IMAGE_LEGACY_INPUT_TYPES, IMAGE_LEGACY_JPEG_QUALITY, IMAGE_LEGACY_MAX_SIDE, IMAGE_SOURCE_MAX_BYTES } from "./imagePolicy";

export const CARD_IMAGE_MAX_SIDE = IMAGE_LEGACY_MAX_SIDE;
export const CARD_IMAGE_QUALITY = IMAGE_LEGACY_JPEG_QUALITY;
export const MAX_CARD_IMAGE_FILE_BYTES = IMAGE_SOURCE_MAX_BYTES;

const ACCEPTED = new Set<string>(IMAGE_LEGACY_INPUT_TYPES);

/** The size a picture is drawn at: never larger than before, and no side longer than `max`. */
export function fitWithin(width: number, height: number, max: number = CARD_IMAGE_MAX_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A picture kept inside the card, as opposed to a link to somewhere else. */
export function isEmbeddedImage(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith("data:image/");
}

/** How a stored picture is named where its bytes would only be noise (lists, the AI's view). */
export function describeEmbeddedImage(value: string): string {
  const comma = value.indexOf(",");
  const bytes = Math.round(((comma < 0 ? value.length : value.length - comma - 1) * 3) / 4);
  return `(imagem guardada no app, ${bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`})`;
}

/** The same row with its embedded pictures replaced by a short description. Links are left as they are. */
export function maskEmbeddedImages<T extends Record<string, unknown>>(row: T): T {
  let masked: Record<string, unknown> | null = null;
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "string" && isEmbeddedImage(value)) {
      masked ??= { ...row };
      masked[key] = describeEmbeddedImage(value);
    }
  }
  return (masked ?? row) as T;
}

/** Reads a picture the person chose and returns it as a JPEG data URL, shrunk to a size a card can hold. */
export async function cardImageFromFile(file: Blob & { name?: string }): Promise<string> {
  if (!ACCEPTED.has(file.type)) throw new Error("Escolha uma imagem (JPEG, PNG, WebP ou GIF).");
  if (file.size > MAX_CARD_IMAGE_FILE_BYTES) throw new Error("Essa imagem é grande demais. Escolha uma com menos de 20 MB.");
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("Não consegui abrir essa imagem.");
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não consegui preparar a imagem.");
    // JPEG has no transparency: a transparent PNG would turn black without a background.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", CARD_IMAGE_QUALITY);
  } finally {
    bitmap.close();
  }
}
