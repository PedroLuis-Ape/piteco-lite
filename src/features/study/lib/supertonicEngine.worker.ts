/// <reference lib="webworker" />
// The Supertonic engine, off the interface thread. ONNX inference cannot be interrupted and,
// on the page's own thread, it froze the study screen for the whole generation (seconds per
// phrase). Here the page keeps responding while a phrase is generated.
//
// The same model and the same 8 denoising steps run on the GPU (WebGPU) when the computer has
// one that works, and on the CPU (WebAssembly, several threads when the app is cross-origin
// isolated) otherwise. A GPU engine must first produce a sound audio for a test phrase; if it
// cannot, the engine is loaded again on the CPU.
import { configureOrtThreads, loadTextToSpeech, loadVoiceStyle } from "./supertonicWebRuntime";
import type { EngineProvider, EngineRequest, EngineResponse } from "./supertonicEngineProtocol";
import { audioProblem } from "./neuralAudioCheck";
// Emitted as separate files (not bundled): the engine's threads must start from the glue itself.
import ortGlueUrl from "onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs?url";
import ortWasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url";

interface Loaded { textToSpeech: any; cfgs: any; provider: EngineProvider; gpuFallbackReason?: string }

let engine: Promise<Loaded> | null = null;
const styles = new Map<string, Promise<unknown>>();
let threads = 1;

function trace(name: string, detail?: Record<string, unknown>) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id: 0, type: "trace", name, detail } satisfies EngineResponse);
}

function reply(message: EngineResponse, transfer: Transferable[] = []) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(message, transfer);
}

function style(url: string) {
  let pending = styles.get(url);
  if (!pending) {
    pending = loadVoiceStyle([url]);
    styles.set(url, pending);
    pending.catch(() => styles.delete(url));
  }
  return pending;
}

// Deterministic noise for the parity check (mulberry32).
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function synthesize(loaded: Loaded, text: string, lang: string, voice: unknown, steps: number, speed: number, seed?: number) {
  const random = Math.random;
  if (seed !== undefined) Math.random = seeded(seed);
  try {
    const result = await loaded.textToSpeech.call(text, lang, voice, steps, speed);
    return result.wav instanceof Float32Array ? result.wav : Float32Array.from(result.wav);
  } finally {
    Math.random = random;
  }
}

// Frees the GPU sessions of an engine that will not be used.
async function release(loaded: { textToSpeech: any }) {
  const tts = loaded.textToSpeech;
  for (const session of [tts?.dpOrt, tts?.textEncOrt, tts?.vectorEstOrt, tts?.vocoderOrt]) {
    try { await session?.release?.(); } catch { /* already gone */ }
  }
}

async function gpuAvailable(): Promise<string | null> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return "no-webgpu";
  try {
    const adapter = (await gpu.requestAdapter()) as { isFallbackAdapter?: boolean; info?: { isFallbackAdapter?: boolean } } | null;
    if (!adapter) return "no-gpu-adapter";
    // A software adapter (WARP/SwiftShader, e.g. a VM without a graphics card) is far slower than the CPU engine.
    if (adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter) return "software-gpu-adapter";
    return null;
  } catch (error) {
    return `gpu-adapter-error:${error instanceof Error ? error.message : String(error)}`;
  }
}

async function load(onnxDir: string, providers: EngineProvider[]): Promise<Loaded> {
  const options = (executionProviders: string[]) => ({ executionProviders, graphOptimizationLevel: "all" });
  let gpuFallbackReason: string | undefined;
  const progress = (provider: EngineProvider) => (name: string, index: number, total: number, phase: string, path: string) => {
    trace("model-stage", { provider, name, index, total, phase, path });
  };
  if (providers.includes("webgpu")) {
    gpuFallbackReason = (await gpuAvailable()) ?? undefined;
    trace("gpu-check", { reason: gpuFallbackReason ?? "adapter-ok" });
    if (!gpuFallbackReason) {
      try {
        trace("gpu-load-start", { onnxDir });
        const loaded = await loadTextToSpeech(onnxDir, options(["webgpu", "wasm"]), progress("webgpu"));
        // The first run also compiles the GPU programs, so the student's first phrase does not pay it.
        const voice = await style(`${onnxDir.replace(/\/onnx$/, "")}/voice_styles/M1.json`);
        trace("gpu-loaded");
        const wav = await synthesize({ ...loaded, provider: "webgpu" }, "Hello, this is a test.", "en", voice, 8, 1);
        trace("gpu-self-test", { samples: wav.length });
        const problem = audioProblem(wav);
        if (!problem) return { ...loaded, provider: "webgpu" };
        gpuFallbackReason = `gpu-self-test:${problem}`;
        await release(loaded);
      } catch (error) {
        gpuFallbackReason = `gpu-load:${error instanceof Error ? error.message : String(error)}`;
      }
    }
  }
  trace("cpu-load-start", { reason: gpuFallbackReason ?? null, onnxDir });
  const loaded = await loadTextToSpeech(onnxDir, options(["wasm"]), progress("wasm"));
  trace("cpu-loaded");
  return { ...loaded, provider: "wasm", gpuFallbackReason };
}

self.onmessage = async (event: MessageEvent<EngineRequest>) => {
  const request = event.data;
  try {
    if (request.type === "load") {
      if (!engine) {
        const wasmPaths = {
          mjs: new URL(ortGlueUrl, self.location.href).href,
          wasm: new URL(ortWasmUrl, self.location.href).href,
        };
        trace("ort-assets", { ...wasmPaths, requestedThreads: request.threads, crossOriginIsolated: self.crossOriginIsolated === true });
        threads = configureOrtThreads(request.threads, wasmPaths);
        engine = load(request.onnxDir, request.providers);
        engine.catch(() => { engine = null; });
      }
      const started = performance.now();
      const loaded = await engine;
      reply({
        id: request.id,
        type: "loaded",
        sampleRate: loaded.cfgs.ae.sample_rate,
        threads,
        crossOriginIsolated: self.crossOriginIsolated === true,
        provider: loaded.provider,
        gpuFallbackReason: loaded.gpuFallbackReason,
        ms: Math.round(performance.now() - started),
      });
      return;
    }
    if (request.type === "style") {
      await style(request.url);
      reply({ id: request.id, type: "style-ready" });
      return;
    }
    if (request.type === "synthesize") {
      if (!engine) throw new Error("engine-not-loaded");
      const loaded = await engine;
      const voice = await style(request.styleUrl);
      const started = performance.now();
      const wav = await synthesize(loaded, request.text, request.lang, voice, request.steps, request.speed, request.seed);
      reply({ id: request.id, type: "audio", wav, inferenceMs: Math.round(performance.now() - started) }, [wav.buffer]);
      return;
    }
  } catch (error) {
    reply({ id: request.id, type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
