import { IMAGE_LEGACY_INPUT_TYPES, IMAGE_MAX_PIXELS, IMAGE_SOURCE_MAX_BYTES } from "./imagePolicy";
import { mayHaveImageAnimation } from "./imageAnimation";

const TYPES = new Set<string>(IMAGE_LEGACY_INPUT_TYPES);

/**
 * Conservative lossless optimization: keep animation, resolution, transparency and the original whenever a PNG
 * re-encoding is not smaller. Photo-specific lossy compression and thumbnails require a separate quality policy.
 */
export async function prepareStudyImage(file: Blob): Promise<Blob> {
  if (!TYPES.has(file.type) || file.size === 0 || file.size > IMAGE_SOURCE_MAX_BYTES) {
    throw new Error("Escolha uma imagem JPEG, PNG, WebP, GIF ou BMP de até 20 MB.");
  }
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("Não consegui abrir essa imagem.");
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > IMAGE_MAX_PIXELS) throw new Error("A imagem tem dimensões grandes demais.");
    if (mayHaveImageAnimation(new Uint8Array(await file.arrayBuffer()), file.type)) return file;
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não consegui preparar a imagem.");
    context.drawImage(bitmap, 0, 0);
    const lossless = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (file.type === "image/bmp") {
      if (!lossless || lossless.size === 0 || lossless.size > IMAGE_SOURCE_MAX_BYTES) throw new Error("Não consegui preparar esse BMP dentro do limite.");
      return lossless;
    }
    return lossless && lossless.size > 0 && lossless.size < file.size ? lossless : file;
  } finally {
    bitmap.close();
  }
}
