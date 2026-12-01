import { promises as fs } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const required = [
  "onnx/duration_predictor.onnx",
  "onnx/text_encoder.onnx",
  "onnx/tts.json",
  "onnx/unicode_indexer.json",
  "onnx/vector_estimator.onnx",
  "onnx/vocoder.onnx",
  "voice_styles/M1.json",
  "voice_styles/M2.json",
  "voice_styles/M3.json",
  "voice_styles/M4.json",
  "voice_styles/M5.json",
  "voice_styles/F1.json",
  "voice_styles/F2.json",
  "voice_styles/F3.json",
  "voice_styles/F4.json",
  "voice_styles/F5.json",
];

if (process.env.PITECO_ANDROID_BUILD !== "1") {
  console.log("[android-tts] Android asset staging not requested");
  process.exit(0);
}

// Android's generated Rust asset bundle would otherwise embed the same large
// ONNX files in libpiteco_lib.so. The Android WebView client serves these
// files from APK assets through a streaming AssetManager bridge, so keep the
// web dist free of a second copy for the mobile build only.
if (process.env.PITECO_ANDROID_TTS_STREAMING === "1") {
  const destination = path.join(root, "dist", "tts");
  await fs.rm(destination, { recursive: true, force: true });
  console.log("[android-tts] streaming mode: skipped dist/tts staging");
  process.exit(0);
}

const source = path.resolve(
  process.env.PITECO_TTS_MODEL_DIR?.trim() || path.join(root, "src-tauri", "resources", "tts", "supertonic-3"),
);
const destination = path.join(root, "dist", "tts", "supertonic-3");

const missing = [];
for (const relative of required) {
  try {
    await fs.access(path.join(source, relative));
  } catch {
    missing.push(relative);
  }
}
if (missing.length) {
  throw new Error(`[android-tts] model is incomplete at ${source}: ${missing.join(", ")}`);
}

await fs.mkdir(destination, { recursive: true });
for (const relative of required) {
  const target = path.join(destination, relative);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(path.join(source, relative), target);
}

const manifest = path.join(source, "manifest.json");
try {
  await fs.copyFile(manifest, path.join(destination, "manifest.json"));
} catch {
  // The runtime only needs the sixteen model files; the manifest is optional metadata.
}

console.log(`[android-tts] staged ${required.length} Supertonic files in ${destination}`);
