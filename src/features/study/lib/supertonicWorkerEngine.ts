import type { EngineProvider, EngineRequest, EngineResponse } from "./supertonicEngineProtocol";
import type { NeuralSynthesisModel } from "./neuralSynthesisModel";
import { ttsTrace } from "./ttsTrace";

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

/** A voice style already held by the worker: only its URL crosses the boundary. */
export interface WorkerVoiceStyle { url: string }

export interface WorkerEngine extends NeuralSynthesisModel<WorkerVoiceStyle, { wav: Float32Array; inferenceMs: number }> {
  loadStyle(url: string): Promise<WorkerVoiceStyle>;
  threads: number;
  crossOriginIsolated: boolean;
  provider: EngineProvider;
  gpuFallbackReason?: string;
  loadMs: number;
  terminate(): void;
}

/** Threads for the engine: half the logical processors, at most 4, and one when not isolated. */
export function engineThreadCount(): number {
  const cores = typeof navigator !== "undefined" && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
  return Math.min(4, Math.max(1, Math.floor(cores / 2)));
}

export function canUseWorkerEngine(): boolean {
  // The queue QA build swaps in a simulated engine whose log the page reads: keep it on the page.
  if (typeof __PITECO_TTS_PAGE_ENGINE__ !== "undefined" && __PITECO_TTS_PAGE_ENGINE__) return false;
  return typeof Worker !== "undefined" && typeof window !== "undefined";
}

export interface WorkerEngineLoadLimits {
  gpuMs?: number;
  cpuMs?: number;
  generationMs?: number;
}

// Measured on the installed app (Ryzen 3 3100, RX 5500 XT, model on a hard disk): WebGPU loads in
// 22.5 s and speaks a phrase in about 1 s; one-thread WebAssembly loads in 18 s and takes 7-12 s.
export const DEFAULT_GPU_ENGINE_LOAD_LIMIT_MS = 60_000;
export const DEFAULT_CPU_ENGINE_LOAD_LIMIT_MS = 60_000;
export const DEFAULT_WORKER_GENERATION_LIMIT_MS = 120_000;
export const DEFAULT_ENGINE_PROVIDER_ORDER: EngineProvider[] = ["webgpu", "wasm"];
/**
 * The engine's WebAssembly threads are workers started from this worker, and in the installed
 * WebView2 a worker started from a worker fails at once: with more than one thread the first
 * ONNX session never finishes loading. One thread needs no child worker.
 */
export const WORKER_ENGINE_THREADS = 1;

export class WorkerLoadTimeoutError extends Error {
  constructor(
    readonly provider: EngineProvider,
    readonly timeoutMs: number,
    readonly stage: string,
  ) {
    super(`tts-worker:${provider}-load-timeout:${timeoutMs}ms:stage=${stage}`);
    this.name = "WorkerLoadTimeoutError";
  }
}

export class WorkerGenerationTimeoutError extends Error {
  constructor(
    readonly provider: EngineProvider,
    readonly timeoutMs: number,
  ) {
    super(`tts-worker:${provider}-generation-timeout:${timeoutMs}ms`);
    this.name = "WorkerGenerationTimeoutError";
  }
}

/** How long a provider may take to load before its Worker is terminated. */
export const GPU_ENGINE_LOAD_LIMIT_MS = DEFAULT_GPU_ENGINE_LOAD_LIMIT_MS;
export const CPU_ENGINE_LOAD_LIMIT_MS = DEFAULT_CPU_ENGINE_LOAD_LIMIT_MS;

/** Starts the engine: on the graphics card when one works within the limit, otherwise on the processor. */
export async function createWorkerEngine(
  onnxDir: string,
  providers: EngineProvider[] = DEFAULT_ENGINE_PROVIDER_ORDER,
  limits: WorkerEngineLoadLimits = {},
): Promise<WorkerEngine> {
  const gpuLimit = limits.gpuMs ?? GPU_ENGINE_LOAD_LIMIT_MS;
  const cpuLimit = limits.cpuMs ?? CPU_ENGINE_LOAD_LIMIT_MS;
  const generationLimit = limits.generationMs ?? DEFAULT_WORKER_GENERATION_LIMIT_MS;
  const preferred = providers[0] ?? "wasm";
  if (preferred === "wasm") {
    try {
      return await startWorkerEngine(onnxDir, ["wasm"], cpuLimit, generationLimit);
    } catch (wasmError) {
      if (!providers.includes("webgpu")) throw wasmError;
      ttsTrace("worker-provider-fallback", { from: "wasm", to: "webgpu", reason: wasmError instanceof Error ? wasmError.message : String(wasmError) });
      return startWorkerEngine(onnxDir, ["webgpu", "wasm"], gpuLimit, generationLimit);
    }
  }
  if (!providers.includes("webgpu")) return startWorkerEngine(onnxDir, providers, cpuLimit, generationLimit);
  try {
    return await startWorkerEngine(onnxDir, ["webgpu", "wasm"], gpuLimit, generationLimit);
  } catch (error) {
    ttsTrace("worker-provider-fallback", { from: "webgpu", to: "wasm", reason: error instanceof Error ? error.message : String(error) });
    const engine = await startWorkerEngine(onnxDir, ["wasm"], cpuLimit, generationLimit);
    return { ...engine, gpuFallbackReason: `gpu-load-failed:${error instanceof Error ? error.message : String(error)}` };
  }
}

/** Starts one worker and loads the four ONNX sessions inside it. */
async function startWorkerEngine(onnxDir: string, providers: EngineProvider[], loadLimitMs: number | null, generationLimitMs: number | null): Promise<WorkerEngine> {
  ttsTrace("worker-create", { providers });
  const worker = new Worker(new URL("./supertonicEngine.worker.ts", import.meta.url), { type: "module" });
  const provider = providers.includes("webgpu") ? "webgpu" : "wasm";
  let lastStage = "worker-created";
  let nextId = 1;
  const pending = new Map<number, { resolve: (value: EngineResponse) => void; reject: (error: Error) => void }>();
  const failAll = (error: Error) => {
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  };
  worker.onmessage = (event: MessageEvent<EngineResponse>) => {
    if (event.data.type === "trace") {
      lastStage = event.data.name;
      ttsTrace(`worker:${event.data.name}`, event.data.detail);
      return;
    }
    const entry = pending.get(event.data.id);
    if (!entry) return;
    pending.delete(event.data.id);
    if (event.data.type === "error") entry.reject(new Error(event.data.message));
    else entry.resolve(event.data);
  };
  worker.onerror = (event) => {
    lastStage = "worker-error";
    ttsTrace("worker-error", { message: event.message || "error" });
    event.preventDefault?.();
    failAll(new Error(`tts-worker:${event.message || "error"}`));
  };
  worker.onmessageerror = () => {
    lastStage = "worker-message-error";
    ttsTrace("worker-message-error");
    failAll(new Error("tts-worker:message-error"));
  };
  const send = (request: WithoutId<EngineRequest>) => new Promise<EngineResponse>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    worker.postMessage({ ...request, id } as EngineRequest);
  });

  let loaded: EngineResponse;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const load = send({ type: "load", onnxDir, threads: WORKER_ENGINE_THREADS, providers });
    loaded = loadLimitMs === null ? await load : await Promise.race([
      load,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeout = new WorkerLoadTimeoutError(provider, loadLimitMs, lastStage);
          ttsTrace("worker-load-timeout", { provider, timeoutMs: loadLimitMs, stage: lastStage });
          reject(timeout);
        }, loadLimitMs);
      }),
    ]);
  } catch (error) {
    failAll(error instanceof Error ? error : new Error(String(error)));
    worker.terminate();
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (loaded.type !== "loaded") {
    worker.terminate();
    throw new Error("tts-worker:unexpected-load-reply");
  }

  return {
    cfgs: { ae: { sample_rate: loaded.sampleRate } },
    threads: loaded.threads,
    crossOriginIsolated: loaded.crossOriginIsolated,
    provider: loaded.provider,
    gpuFallbackReason: loaded.gpuFallbackReason,
    loadMs: loaded.ms,
    terminate: () => { failAll(new Error("tts-worker:terminated")); worker.terminate(); },
    async loadStyle(url) {
      await send({ type: "style", url });
      return { url };
    },
    textToSpeech: {
      async call(text, lang, style, steps, speed, seed) {
        const synthesis = send({ type: "synthesize", text, lang, styleUrl: style.url, steps, speed, seed });
        let timer: ReturnType<typeof setTimeout> | undefined;
        let reply: EngineResponse;
        try {
          reply = generationLimitMs === null ? await synthesis : await Promise.race([
            synthesis,
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => {
                const timeout = new WorkerGenerationTimeoutError(provider, generationLimitMs);
                ttsTrace("worker-generation-timeout", { provider, timeoutMs: generationLimitMs });
                failAll(timeout);
                worker.terminate();
                reject(timeout);
              }, generationLimitMs);
            }),
          ]);
        } finally {
          if (timer) clearTimeout(timer);
        }
        if (reply.type !== "audio") throw new Error("tts-worker:unexpected-audio-reply");
        return { wav: reply.wav, inferenceMs: reply.inferenceMs };
      },
    },
  };
}
