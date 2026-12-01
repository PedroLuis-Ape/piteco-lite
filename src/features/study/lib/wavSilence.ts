/**
 * The generated voice carries silence at both ends: measured on a real library, about 0.4 s before the first
 * sound and 0.55 s after the last one, in a clip of 1.8 s. Playing it as it is means every click waits that
 * long before the voice starts, and every phrase spoken after another leaves a long hole between them.
 *
 * This cuts the silence at playback and leaves what was stored untouched, so nothing already generated has to
 * be generated again. A margin stays at each end, so a soft consonant at the start or a fading vowel at the end
 * is never clipped, and a few milliseconds of fade keep the cut from clicking.
 */

export interface WavTrimOptions {
  /** Peak, from 0 to 1, below which a sample counts as silence. */
  threshold?: number;
  /** Silence kept before the first sound. */
  leadMs?: number;
  /** Silence kept after the last sound. */
  tailMs?: number;
  /** Not worth rewriting the audio for less than this. */
  minSavedMs?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
}

const DEFAULTS: Required<WavTrimOptions> = {
  threshold: 0.004,
  leadMs: 90,
  tailMs: 200,
  minSavedMs: 80,
  fadeInMs: 6,
  fadeOutMs: 14,
};

interface PcmLayout {
  sampleRate: number;
  dataOffset: number;
  samples: number;
}

/** Mono 16-bit PCM, which is what the engine writes. Anything else is left alone. */
function readLayout(view: DataView): PcmLayout | null {
  if (view.byteLength < 44) return null;
  const tag = (offset: number) => String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let sampleRate = 0;
  let pcm16Mono = false;
  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt " && body + 16 <= view.byteLength) {
      pcm16Mono = view.getUint16(body, true) === 1 && view.getUint16(body + 2, true) === 1 && view.getUint16(body + 14, true) === 16;
      sampleRate = view.getUint32(body + 4, true);
    } else if (id === "data") {
      if (!pcm16Mono || !sampleRate) return null;
      const available = Math.min(size, view.byteLength - body);
      return { sampleRate, dataOffset: body, samples: Math.floor(available / 2) };
    }
    offset = body + size + (size % 2);
  }
  return null;
}

/** The samples of a mono 16-bit WAV, or null when it is anything else. */
export function readWavPcm16Mono(buffer: ArrayBuffer): { sampleRate: number; samples: Int16Array } | null {
  const view = new DataView(buffer);
  const layout = readLayout(view);
  if (!layout) return null;
  const samples = new Int16Array(layout.samples);
  for (let index = 0; index < layout.samples; index += 1) samples[index] = view.getInt16(layout.dataOffset + index * 2, true);
  return { sampleRate: layout.sampleRate, samples };
}

/** The same audio without the long silences at its ends, or null when there is nothing worth cutting. */
export function trimWavSilence(buffer: ArrayBuffer, options: WavTrimOptions = {}): ArrayBuffer | null {
  const settings = { ...DEFAULTS, ...options };
  const view = new DataView(buffer);
  const layout = readLayout(view);
  if (!layout || layout.samples === 0) return null;
  const { sampleRate, dataOffset, samples } = layout;
  const limit = Math.round(settings.threshold * 32768);
  const loud = (index: number) => Math.abs(view.getInt16(dataOffset + index * 2, true)) >= limit;

  let first = 0;
  while (first < samples && !loud(first)) first += 1;
  if (first === samples) return null; // all silence: nothing to anchor the cut on
  let last = samples - 1;
  while (last > first && !loud(last)) last -= 1;

  const perMs = sampleRate / 1000;
  const start = Math.max(0, first - Math.round(settings.leadMs * perMs));
  const end = Math.min(samples, last + 1 + Math.round(settings.tailMs * perMs));
  if (start + (samples - end) < settings.minSavedMs * perMs) return null;

  const kept = end - start;
  const out = new ArrayBuffer(44 + kept * 2);
  const outView = new DataView(out);
  new Uint8Array(out, 0, 44).set(new Uint8Array(buffer, 0, 44));
  outView.setUint32(4, 36 + kept * 2, true);
  outView.setUint32(40, kept * 2, true);
  const fadeIn = Math.min(kept, Math.round(settings.fadeInMs * perMs));
  const fadeOut = Math.min(kept, Math.round(settings.fadeOutMs * perMs));
  for (let i = 0; i < kept; i += 1) {
    let sample = view.getInt16(dataOffset + (start + i) * 2, true);
    if (i < fadeIn) sample = Math.round(sample * (i / fadeIn));
    else if (i >= kept - fadeOut) sample = Math.round(sample * ((kept - 1 - i) / fadeOut));
    outView.setInt16(44 + i * 2, sample, true);
  }
  return out;
}

/** What `speakWithOfflineNeuralTts` plays: the clip without its dead air, or the clip itself if it cannot be read. */
export async function withoutDeadAir(blob: Blob): Promise<Blob> {
  try {
    const trimmed = trimWavSilence(await blob.arrayBuffer());
    return trimmed ? new Blob([trimmed], { type: "audio/wav" }) : blob;
  } catch {
    return blob;
  }
}
