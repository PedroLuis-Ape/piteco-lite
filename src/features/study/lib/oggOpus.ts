/**
 * Puts Opus packets into an Ogg file (RFC 3533 and RFC 7845), so a browser can play what the encoder made.
 * The WebCodecs encoder hands out bare packets; the player needs the container around them.
 *
 * Everything is mono at 48 kHz, which is what the voice is encoded as.
 */

export const OPUS_SAMPLE_RATE = 48000;
/** A packet of the default 20 ms frame. */
export const SAMPLES_PER_PACKET = 960;
/** What libopus delays its output by at 48 kHz; the player skips this many samples at the start. */
export const DEFAULT_PRE_SKIP = 312;

export interface OpusPacket {
  data: Uint8Array;
  /** How many 48 kHz samples this packet covers. */
  samples: number;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index << 24;
    for (let bit = 0; bit < 8; bit += 1) value = value & 0x80000000 ? ((value << 1) ^ 0x04c11db7) >>> 0 : (value << 1) >>> 0;
    table[index] = value >>> 0;
  }
  return table;
})();

/** The checksum Ogg uses: CRC-32 with polynomial 0x04C11DB7, no reflection, starting from zero. */
export function oggCrc(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ byte) & 0xff]) >>> 0;
  return crc >>> 0;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function page(options: { headerType: number; granule: number; serial: number; sequence: number; packets: Uint8Array[] }): Uint8Array {
  const segments: number[] = [];
  for (const packet of options.packets) {
    let remaining = packet.length;
    while (remaining >= 255) { segments.push(255); remaining -= 255; }
    segments.push(remaining);
  }
  if (segments.length > 255) throw new Error("ogg page overflow");
  const header = new Uint8Array(27 + segments.length);
  const view = new DataView(header.buffer);
  header.set([0x4f, 0x67, 0x67, 0x53], 0); // "OggS"
  header[4] = 0;
  header[5] = options.headerType;
  view.setUint32(6, options.granule % 0x100000000, true);
  view.setUint32(10, Math.floor(options.granule / 0x100000000), true);
  view.setUint32(14, options.serial, true);
  view.setUint32(18, options.sequence, true);
  view.setUint32(22, 0, true);
  header[26] = segments.length;
  header.set(segments, 27);
  const body = concat(options.packets);
  const whole = concat([header, body]);
  new DataView(whole.buffer).setUint32(22, oggCrc(whole), true);
  return whole;
}

function opusHead(preSkip: number, inputRate: number): Uint8Array {
  const head = new Uint8Array(19);
  const view = new DataView(head.buffer);
  head.set(new TextEncoder().encode("OpusHead"), 0);
  head[8] = 1; // version
  head[9] = 1; // mono
  view.setUint16(10, preSkip, true);
  view.setUint32(12, inputRate, true);
  view.setUint16(16, 0, true); // output gain
  head[18] = 0; // channel mapping family 0
  return head;
}

function opusTags(): Uint8Array {
  const vendor = new TextEncoder().encode("Piteco");
  const tags = new Uint8Array(8 + 4 + vendor.length + 4);
  const view = new DataView(tags.buffer);
  tags.set(new TextEncoder().encode("OpusTags"), 0);
  view.setUint32(8, vendor.length, true);
  tags.set(vendor, 12);
  view.setUint32(12 + vendor.length, 0, true); // no comments
  return tags;
}

/** A page holds at most 255 lacing values; packets of a few hundred bytes leave room for plenty. */
const PACKETS_PER_PAGE = 40;

/**
 * @param sampleCount how many real samples (at 48 kHz) the audio has, so the player stops there and not at the end of
 *   the last, padded, packet.
 */
export function buildOggOpus(packets: OpusPacket[], options: { sampleCount: number; preSkip?: number; inputRate?: number; serial?: number }): Uint8Array {
  const preSkip = options.preSkip ?? DEFAULT_PRE_SKIP;
  const serial = options.serial ?? 0x50697465; // "Pite"
  const pages: Uint8Array[] = [
    page({ headerType: 0x02, granule: 0, serial, sequence: 0, packets: [opusHead(preSkip, options.inputRate ?? OPUS_SAMPLE_RATE)] }),
    page({ headerType: 0x00, granule: 0, serial, sequence: 1, packets: [opusTags()] }),
  ];
  let sequence = 2;
  let covered = 0;
  for (let start = 0; start < packets.length; start += PACKETS_PER_PAGE) {
    const group = packets.slice(start, start + PACKETS_PER_PAGE);
    covered += group.reduce((sum, packet) => sum + packet.samples, 0);
    const last = start + PACKETS_PER_PAGE >= packets.length;
    // The end of the stream says where the real audio stops: padding after it is cut by the player.
    const granule = last ? preSkip + options.sampleCount : preSkip + covered;
    pages.push(page({ headerType: last ? 0x04 : 0x00, granule, serial, sequence, packets: group.map((packet) => packet.data) }));
    sequence += 1;
  }
  return concat(pages);
}

export interface ParsedOgg {
  head: { channels: number; preSkip: number; inputRate: number };
  packets: Uint8Array[];
  /** Granule position of the last page: the total samples at 48 kHz, pre-skip included. */
  finalGranule: number;
  pages: number;
}

/** Reads back what `buildOggOpus` wrote, checking every checksum. For tests and for verifying a file before it is trusted. */
export function parseOggOpus(bytes: Uint8Array): ParsedOgg {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const packets: Uint8Array[] = [];
  let offset = 0;
  let pages = 0;
  let finalGranule = 0;
  let head: ParsedOgg["head"] | null = null;
  let carry: Uint8Array[] = [];
  while (offset < bytes.length) {
    if (offset + 27 > bytes.length || String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]) !== "OggS") throw new Error("not an ogg page");
    const segmentCount = bytes[offset + 26];
    const table = bytes.subarray(offset + 27, offset + 27 + segmentCount);
    const bodyLength = table.reduce((sum, value) => sum + value, 0);
    const end = offset + 27 + segmentCount + bodyLength;
    if (end > bytes.length) throw new Error("truncated ogg page");
    const copy = bytes.slice(offset, end);
    const stored = new DataView(copy.buffer).getUint32(22, true);
    new DataView(copy.buffer).setUint32(22, 0, true);
    if (oggCrc(copy) !== stored) throw new Error("ogg checksum mismatch");
    finalGranule = view.getUint32(offset + 6, true) + view.getUint32(offset + 10, true) * 0x100000000;
    let position = offset + 27 + segmentCount;
    for (const length of table) {
      carry.push(bytes.subarray(position, position + length));
      position += length;
      if (length < 255) {
        const packet = concat(carry);
        carry = [];
        if (pages === 0 && !head) {
          const packetView = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
          if (String.fromCharCode(...packet.subarray(0, 8)) !== "OpusHead") throw new Error("not an opus stream");
          head = { channels: packet[9], preSkip: packetView.getUint16(10, true), inputRate: packetView.getUint32(12, true) };
        } else if (pages >= 2) packets.push(packet);
      }
    }
    pages += 1;
    offset = end;
  }
  if (!head) throw new Error("no opus header");
  return { head, packets, finalGranule, pages };
}
