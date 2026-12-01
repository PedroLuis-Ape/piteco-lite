import type { StoredStudyImage } from "./imageFileStore";

const FORMATS = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" } as const;
type Format = keyof typeof FORMATS;

/** Stable, portable metadata only; the actual bytes live outside the database. */
export function formatStudyImageReference(image: StoredStudyImage): string {
  const format = (Object.keys(FORMATS) as Format[]).find((key) => FORMATS[key] === image.mime);
  if (!format || !/^[0-9a-f]{64}$/.test(image.hash)) throw new Error("Referência de imagem inválida.");
  return `piteco-image:v1:${image.hash}:${format}`;
}

export function parseStudyImageReference(value: string | null | undefined): StoredStudyImage | null {
  const match = /^piteco-image:v1:([0-9a-f]{64}):(jpeg|png|webp|gif)$/.exec(value ?? "");
  return match ? { hash: match[1], mime: FORMATS[match[2] as Format] } : null;
}
