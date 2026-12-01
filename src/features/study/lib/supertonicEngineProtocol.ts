/** Messages between the study screen and the Supertonic engine worker. */
export type EngineProvider = "webgpu" | "wasm";

export type EngineRequest =
  | { id: number; type: "load"; onnxDir: string; threads: number; providers: EngineProvider[] }
  | { id: number; type: "style"; url: string }
  // `seed` makes the initial noise reproducible; only the engine parity check uses it.
  | { id: number; type: "synthesize"; text: string; lang: string; styleUrl: string; steps: number; speed: number; seed?: number };

export type EngineResponse =
  | {
      id: number;
      type: "loaded";
      sampleRate: number;
      threads: number;
      crossOriginIsolated: boolean;
      provider: EngineProvider;
      /** Why the GPU was not used, when it was asked for. */
      gpuFallbackReason?: string;
      ms: number;
    }
  | { id: number; type: "style-ready" }
  /** Progress notes from the worker (id 0): where loading is, for diagnostics only. */
  | { id: 0; type: "trace"; name: string; detail?: Record<string, unknown> }
  | { id: number; type: "audio"; wav: Float32Array; inferenceMs: number }
  | { id: number; type: "error"; message: string };
