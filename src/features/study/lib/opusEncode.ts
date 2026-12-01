/**
 * A generated phrase as a small Opus file instead of a WAV.
 *
 * The engine writes mono 16-bit PCM, about 260 KB for three seconds. At 48 kbit/s the same speech is about 18 KB, which
 * is what makes a library of fourteen thousand audios fit on a phone and travel between devices. It uses what the
 * WebView already has (WebCodecs and Web Audio); where that is missing the caller keeps the WAV, so nothing is ever lost.
 */
import { buildOggOpus, DEFAULT_PRE_SKIP, OPUS_SAMPLE_RATE, type OpusPacket } from "./oggOpus";
import { readWavPcm16Mono, trimWavSilence } from "./wavSilence";

export const OPUS_BITRATE = 48_000;
export const OGG_OPUS_TYPE = "audio/ogg; codecs=opus";
/** The decoded file may differ from the source by the codec's own padding, never by more than this. */
const DURATION_TOLERANCE_SECONDS = 0.06;

type AnyGlobal = Record<string, any>;
const g = globalThis as unknown as AnyGlobal;

/** Whether this WebView can make Opus files. Checked once, with a real configuration. */
let availability: Promise<boolean> | null = null;
export function isOpusEncodingAvailable(): Promise<boolean> {
  availability ??= (async () => {
    try {
      if (typeof g.AudioEncoder === "undefined" || typeof g.AudioData === "undefined" || typeof g.OfflineAudioContext === "undefined") return false;
      const support = await g.AudioEncoder.isConfigSupported({ codec: "opus", sampleRate: OPUS_SAMPLE_RATE, numberOfChannels: 1, bitrate: OPUS_BITRATE });
      return Boolean(support?.supported);
    } catch {
      return false;
    }
  })();
  return availability;
}

export function resetOpusAvailabilityForTests(): void {
  availability = null;
}

async function resampleTo48k(samples: Int16Array, sampleRate: number): Promise<Float32Array> {
  const source = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) source[index] = samples[index] / 32768;
  if (sampleRate === OPUS_SAMPLE_RATE) return source;
  const frames = Math.ceil((samples.length * OPUS_SAMPLE_RATE) / sampleRate);
  const context = new g.OfflineAudioContext(1, frames, OPUS_SAMPLE_RATE);
  const buffer = context.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(source, 0);
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.connect(context.destination);
  node.start();
  const rendered = await context.startRendering();
  return rendered.getChannelData(0).slice();
}

function preSkipOf(description: unknown): number | null {
  try {
    const bytes = description instanceof ArrayBuffer ? new Uint8Array(description) : ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : null;
    if (!bytes || bytes.length < 12 || String.fromCharCode(...bytes.subarray(0, 8)) !== "OpusHead") return null;
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(10, true);
  } catch {
    return null;
  }
}

async function encodePackets(pcm: Float32Array): Promise<{ packets: OpusPacket[]; preSkip: number }> {
  const packets: OpusPacket[] = [];
  let preSkip = DEFAULT_PRE_SKIP;
  let failure: unknown = null;
  const encoder = new g.AudioEncoder({
    output: (chunk: any, metadata: any) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({ data, samples: Math.round(((chunk.duration ?? 20_000) * OPUS_SAMPLE_RATE) / 1_000_000) });
      const fromEncoder = preSkipOf(metadata?.decoderConfig?.description);
      if (fromEncoder !== null) preSkip = fromEncoder;
    },
    error: (error: unknown) => { failure = error; },
  });
  try {
    encoder.configure({ codec: "opus", sampleRate: OPUS_SAMPLE_RATE, numberOfChannels: 1, bitrate: OPUS_BITRATE });
    const block = OPUS_SAMPLE_RATE; // one second at a time
    for (let start = 0; start < pcm.length; start += block) {
      const part = pcm.subarray(start, Math.min(pcm.length, start + block));
      const data = new g.AudioData({ format: "f32", sampleRate: OPUS_SAMPLE_RATE, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round((start * 1_000_000) / OPUS_SAMPLE_RATE), data: part });
      encoder.encode(data);
      data.close();
    }
    await encoder.flush();
  } finally {
    try { encoder.close(); } catch { /* already closed after an error */ }
  }
  if (failure) throw failure instanceof Error ? failure : new Error(String(failure));
  if (packets.length === 0) throw new Error("opus-empty");
  return { packets, preSkip };
}

export interface EncodedAudio {
  blob: Blob;
  /** What the source lasted, after the silence was cut: what the file must decode to. */
  seconds: number;
}

/**
 * A WAV as an Ogg Opus file, with the silence at both ends cut (the same cut the player used to make at every play).
 * Null when the audio cannot be read or this WebView cannot encode: the caller keeps the WAV.
 */
export async function wavToOpus(wav: ArrayBuffer): Promise<EncodedAudio | null> {
  if (!(await isOpusEncodingAvailable())) return null;
  const trimmed = trimWavSilence(wav) ?? wav;
  const pcm16 = readWavPcm16Mono(trimmed);
  if (!pcm16 || pcm16.samples.length === 0) return null;
  const pcm = await resampleTo48k(pcm16.samples, pcm16.sampleRate);
  const { packets, preSkip } = await encodePackets(pcm);
  const bytes = buildOggOpus(packets, { sampleCount: pcm.length, preSkip, inputRate: pcm16.sampleRate });
  return { blob: new Blob([bytes], { type: OGG_OPUS_TYPE }), seconds: pcm16.samples.length / pcm16.sampleRate };
}

/** Decodes the file the way a player would and checks it lasts what it should and is not silent. */
export async function verifyOpus(blob: Blob, expectedSeconds: number): Promise<boolean> {
  try {
    const context = new g.OfflineAudioContext(1, 1, OPUS_SAMPLE_RATE);
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    if (Math.abs(decoded.duration - expectedSeconds) > DURATION_TOLERANCE_SECONDS) return false;
    const channel: Float32Array = decoded.getChannelData(0);
    let peak = 0;
    for (let index = 0; index < channel.length; index += 1) peak = Math.max(peak, Math.abs(channel[index]));
    return peak > 0.001;
  } catch {
    return false;
  }
}
