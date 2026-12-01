/**
 * The three official image formats of Piteco (shared/image-formats.json is the only source): the interface sizes a
 * picture by its format, the MCP and the Knowledge Pack tell agents which one to generate, the importers keep any other
 * proportion as it is. Nothing here crops, resizes or rewrites an existing image.
 */
import contract from "../../shared/image-formats.json";

export type ImageFormatId = "square" | "standard" | "wide";
export type ImageFormatClass = ImageFormatId | "other";

export interface ImageFormat {
  id: ImageFormatId;
  ratio: string;
  width: number;
  height: number;
  label: string;
  purpose: string;
  uses: string[];
  scopes: string[];
}

export const IMAGE_FORMATS = contract.formats as ImageFormat[];
export const IMAGE_FORMAT_TOLERANCE = contract.tolerance;
export const IMAGE_FORMATS_VERSION = contract.version;

export function imageFormat(id: ImageFormatId): ImageFormat {
  return IMAGE_FORMATS.find((format) => format.id === id) ?? IMAGE_FORMATS[0];
}

/** Which official format a picture of this size is (within the tolerance), or "other". */
export function classifyImageAspect(width: number, height: number): ImageFormatClass {
  if (!(width > 0) || !(height > 0)) return "other";
  const ratio = width / height;
  let best: { id: ImageFormatId; distance: number } | null = null;
  for (const format of IMAGE_FORMATS) {
    const distance = Math.abs(ratio / (format.width / format.height) - 1);
    if (!best || distance < best.distance) best = { id: format.id, distance };
  }
  return best && best.distance <= IMAGE_FORMAT_TOLERANCE ? best.id : "other";
}

/**
 * The format to generate for a purpose. A list image, a rule or an explanation is 4:3. A card image is 1:1 for a word or
 * a short expression and 16:9 for a sentence (a situation to picture). An explicit use from the contract wins.
 */
export function recommendImageFormat(input: { scope: "card" | "list" | "rule" | "explanation"; use?: string; text?: string }): ImageFormat {
  if (input.use) {
    const byUse = IMAGE_FORMATS.find((format) => format.uses.includes(input.use!));
    if (byUse) return byUse;
  }
  if (input.scope !== "card") return imageFormat("standard");
  const words = (input.text ?? "").replace(/\[[^\]]*\]/g, " ").trim().split(/\s+/).filter(Boolean);
  const sentence = words.length >= 4 || /[.!?…]$/.test((input.text ?? "").trim());
  return imageFormat(sentence ? "wide" : "square");
}

/** One line per format, for agents and documentation (generated, so it never drifts from the contract). */
export function describeImageFormats(): string {
  return IMAGE_FORMATS.map((format) => `${format.label} ${format.ratio} (${format.width} × ${format.height} px): ${format.purpose}`).join("\n");
}
