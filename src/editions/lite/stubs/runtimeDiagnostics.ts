/** Lite replacement for src/lib/runtimeDiagnostics.ts: there is no cloud configuration to diagnose. */
export type RuntimeConfigInput = {
  projectId?: string;
  url?: string;
  publicValue?: string;
};

export type RuntimeDiagnostic = {
  status: "ok" | "warning" | "error";
  code: "BUILT_IN_RUNTIME" | "CONFIG_INCOMPLETE" | "CONFIG_INVALID" | "CONFIG_VALID";
  message: string;
  action: string;
  source: "injected" | "built-in";
};

export function diagnoseRuntimeConfig(_input?: RuntimeConfigInput): RuntimeDiagnostic {
  return {
    status: "ok",
    code: "BUILT_IN_RUNTIME",
    message: "O Piteco Lite funciona sem nuvem.",
    action: "Nenhuma ação necessária.",
    source: "built-in",
  };
}
