import { invoke } from "@tauri-apps/api/core";
import { IMAGE_LEGACY_INPUT_TYPES, IMAGE_MAX_PIXELS, IMAGE_NATIVE_TYPES, IMAGE_SOURCE_MAX_BYTES } from "@/lib/imagePolicy";
import { prepareStudyImage } from "@/lib/prepareStudyImage";

export interface StoredStudyImage {
  hash: string;
  mime: string;
}

const MAX_BYTES = IMAGE_SOURCE_MAX_BYTES;
const TYPES = new Set<string>(IMAGE_NATIVE_TYPES);
const INPUT_TYPES = new Set<string>(IMAGE_LEGACY_INPUT_TYPES);

function detectedType(bytes: Uint8Array): string | null {
  const starts = (signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x42, 0x4d])) return "image/bmp";
  const header = String.fromCharCode(...bytes.subarray(0, 12));
  if (header.startsWith("GIF87a") || header.startsWith("GIF89a")) return "image/gif";
  if (header.startsWith("RIFF") && header.slice(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Store a decoded image in the native data directory; bytes do not enter SQLite. */
export async function putStudyImage(file: Blob): Promise<StoredStudyImage> {
  if ((file.type && !INPUT_TYPES.has(file.type)) || file.size === 0 || file.size > MAX_BYTES) {
    throw new Error("Escolha uma imagem JPEG, PNG, WebP, GIF ou BMP de até 20 MB.");
  }
  const input = new Uint8Array(await file.arrayBuffer());
  const detected = detectedType(input);
  if (!detected || (file.type && detected !== file.type)) throw new Error("O conteúdo da imagem não corresponde ao tipo informado.");
  // Some mobile pickers and clipboard providers omit the MIME type; trust the
  // verified signature only in that case and still decode in the normal pipeline.
  const typed = file.type ? file : new Blob([input], { type: detected });
  const optimized = await prepareStudyImage(typed);
  const bytes = optimized === typed ? input : new Uint8Array(await optimized.arrayBuffer());
  if (detectedType(bytes) !== optimized.type) throw new Error("Não consegui validar a imagem preparada.");
  const stored = await invoke<StoredStudyImage>("image_put", bytes);
  // The native side may re-encode losslessly (PNG -> WebP when smaller): the type it returns is the one that counts.
  if (!TYPES.has(stored.mime)) throw new Error("Não consegui guardar a imagem.");
  return stored;
}

/** The native side validates the digest again on each read. */
export async function getStudyImage(image: StoredStudyImage): Promise<Blob> {
  if (!TYPES.has(image.mime)) throw new Error("Tipo de imagem não suportado.");
  const result = await invoke<unknown>("image_get", { hash: image.hash });
  const bytes = result instanceof ArrayBuffer ? result : Array.isArray(result) ? new Uint8Array(result as number[]).buffer : null;
  if (!bytes || bytes.byteLength === 0) throw new Error("Não consegui ler a imagem guardada.");
  return new Blob([bytes], { type: image.mime });
}

/** Save previously optimized, downloaded bytes without recompressing and changing their identity. */
export async function putVerifiedStudyImage(image: StoredStudyImage, blob: Blob): Promise<void> {
  if (!TYPES.has(image.mime) || blob.size === 0 || blob.size > MAX_BYTES) throw new Error("Imagem recebida inválida.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (detectedType(bytes) !== image.mime) throw new Error("Tipo de imagem recebida inválido.");
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const actual = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (actual !== image.hash) throw new Error("A integridade da imagem recebida não confere.");
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) throw new Error("Não consegui abrir a imagem recebida.");
  const validDimensions = bitmap.width > 0 && bitmap.height > 0 && bitmap.width * bitmap.height <= IMAGE_MAX_PIXELS;
  bitmap.close();
  if (!validDimensions) throw new Error("A imagem recebida tem dimensões inválidas.");
  // Stored exactly as received: re-encoding here would change the file's identity and the download would never finish.
  const stored = await invoke<StoredStudyImage>("image_put_verified", bytes, { headers: { "x-image-hash": image.hash } });
  if (stored.hash !== image.hash || stored.mime !== image.mime) throw new Error("A imagem não foi guardada corretamente.");
}
