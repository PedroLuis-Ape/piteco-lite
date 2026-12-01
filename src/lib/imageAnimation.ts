/** Conservatively preserve formats whose animation canvas conversion would flatten. */
export function mayHaveImageAnimation(bytes: Uint8Array, mime: string): boolean {
  if (mime === "image/gif") return true;
  const text = (offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === "image/png") {
    if (bytes.length < 8) return true;
    let pos = 8;
    while (pos + 12 <= bytes.length) {
      const size = view.getUint32(pos);
      const kind = text(pos + 4, 4);
      if (size > bytes.length - pos - 12) return true;
      if (kind === "acTL") return true;
      if (kind === "IDAT" || kind === "IEND") return false;
      pos += 12 + size;
    }
    return true;
  }
  if (mime === "image/webp") {
    if (bytes.length < 12) return true;
    let pos = 12;
    while (pos + 8 <= bytes.length) {
      const kind = text(pos, 4);
      const size = view.getUint32(pos + 4, true);
      if (size > bytes.length - pos - 8) return true;
      if (kind === "ANIM" || kind === "ANMF") return true;
      if (kind === "VP8X" && (size < 1 || (bytes[pos + 8] & 2) !== 0)) return true;
      pos += 8 + size + (size & 1);
    }
    return pos !== bytes.length;
  }
  return false;
}
