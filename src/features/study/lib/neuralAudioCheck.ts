/**
 * Whether generated samples are a usable audio: finite, not silence, not saturated noise.
 * Returns null when they are, or the reason they are not. Used to reject a GPU engine whose
 * driver produces broken output before any student hears it.
 */
export function audioProblem(wav: Float32Array): string | null {
  if (wav.length < 2400) return "too-short";
  let sum = 0;
  let clipped = 0;
  for (let i = 0; i < wav.length; i++) {
    const value = wav[i];
    if (!Number.isFinite(value)) return "non-finite-samples";
    sum += value * value;
    if (Math.abs(value) >= 0.999) clipped++;
  }
  const rms = Math.sqrt(sum / wav.length);
  if (rms < 0.005) return `silent (rms ${rms.toFixed(4)})`;
  if (clipped / wav.length > 0.05) return "clipped";
  return null;
}

/**
 * Log-magnitude spectrogram (frames of 1024 samples, hop 512, 96 bins up to ~8 kHz at 44.1 kHz),
 * flattened. Comparing spectrograms tolerates the small phase shifts that make two renderings
 * of the same speech differ sample by sample.
 */
export function logSpectrogram(wav: Float32Array, frame = 1024, hop = 512, bins = 96): Float32Array {
  const frames = Math.max(0, Math.floor((wav.length - frame) / hop) + 1);
  const out = new Float32Array(frames * bins);
  const window = Float32Array.from({ length: frame }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frame - 1)));
  for (let f = 0; f < frames; f++) {
    const offset = f * hop;
    for (let k = 0; k < bins; k++) {
      const bin = 1 + 2 * k; // every other DFT bin up to ~bins*2*fs/frame
      let re = 0;
      let im = 0;
      const step = (2 * Math.PI * bin) / frame;
      for (let n = 0; n < frame; n++) {
        const value = wav[offset + n] * window[n];
        re += value * Math.cos(step * n);
        im -= value * Math.sin(step * n);
      }
      out[f * bins + k] = Math.log(1e-6 + Math.sqrt(re * re + im * im));
    }
  }
  return out;
}

/** Correlation of the two log spectrograms: 1 = same sound, near 0 = unrelated. */
export function spectralSimilarity(a: Float32Array, b: Float32Array): number {
  return waveformCorrelation(logSpectrogram(a), logSpectrogram(b));
}

/** Pearson correlation of two waveforms over their common length (engine parity check). */
export function waveformCorrelation(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    cov += da * db; va += da * da; vb += db * db;
  }
  return va && vb ? cov / Math.sqrt(va * vb) : 0;
}
