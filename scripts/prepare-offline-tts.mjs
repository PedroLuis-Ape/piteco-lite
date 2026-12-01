import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const destination = path.join(root, "src-tauri", "resources", "tts", "supertonic-3");
const source = process.env.PITECO_TTS_MODEL_DIR?.trim() || "";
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

async function exists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function sha256(file) {
  const bytes = await fs.readFile(file);
  return createHash("sha256").update(bytes).digest("hex");
}

// PITECO_VOICE_OUTSIDE_INSTALLER=1: the installer does not carry the voice (401 MB that every update downloaded
// again). The app downloads it once into its data folder and checks every file (src-tauri/src/tts_model.rs), so the
// staged copy is removed here and the installer keeps only the small files of resources/tts.
if (process.env.PITECO_VOICE_OUTSIDE_INSTALLER === "1") {
  await fs.rm(destination, { recursive: true, force: true });
  console.log("[tts] voice outside the installer: no model staged; the app downloads it once");
  process.exit(0);
}

// Release builds must ship the neural voice: an installer without it would
// install fine and only fail later, on the student's machine, as
// NEURAL_UNAVAILABLE. PITECO_TTS_REQUIRED=1 turns the missing model into a
// build failure instead.
const modelRequired = process.env.PITECO_TTS_REQUIRED === "1";
if (!source) {
  if (modelRequired) {
    console.error("[tts] PITECO_TTS_REQUIRED=1 but no PITECO_TTS_MODEL_DIR supplied; refusing to build without the neural voice");
    process.exit(1);
  }
  console.log("[tts] no PITECO_TTS_MODEL_DIR supplied; keeping neural resources optional");
  process.exit(0);
}

const missing = [];
for (const relative of required) {
  if (!(await exists(path.join(source, relative)))) missing.push(relative);
}
if (missing.length) {
  console.error(`[tts] model directory is incomplete: ${missing.join(", ")}`);
  process.exit(1);
}

await fs.mkdir(destination, { recursive: true });
const files = [];
for (const relative of required) {
  const from = path.join(source, relative);
  const to = path.join(destination, relative);
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.copyFile(from, to);
  const stat = await fs.stat(to);
  files.push({ path: relative.replaceAll(path.sep, "/"), bytes: stat.size, sha256: await sha256(to) });
}

await fs.writeFile(
  path.join(destination, "manifest.json"),
  `${JSON.stringify({
    model: "supertonic-3",
    revision: "aafc6e32416a594460b32413efc49d7fe4ce6d46",
    installed: true,
    source: "https://huggingface.co/supertone-oss-archive/supertonic-3",
    license: "OpenRAIL-M; see the upstream LICENSE and model terms",
    supportedLanguages: ["en", "ko", "ja", "ar", "bg", "cs", "da", "de", "el", "es", "et", "fi", "fr", "hi", "hr", "hu", "id", "it", "lt", "lv", "nl", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk", "vi"],
    files,
  }, null, 2)}\n`,
  "utf8",
);
console.log(`[tts] staged ${files.length} Supertonic 3 files in ${destination}`);
