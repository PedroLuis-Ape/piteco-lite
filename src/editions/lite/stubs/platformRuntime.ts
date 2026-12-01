/**
 * Lite replacement for src/integrations/supabase/platformRuntime.ts: same names, no project. The Lite has no cloud,
 * so these values only satisfy the shared code that reads them; nothing connects to them (the Lite client is
 * stubs/supabaseClient.ts and the Lite network guard allows no host).
 */
export type PlatformRuntime = {
  projectId?: string;
  url: string;
  publicValue: string;
};

export const MANAGED_SUPABASE_PROJECT_ID = "lite-offline";
export const PRODUCTION_DATA_PROJECT_ID = "lite-offline";
export const PRODUCTION_DATA_URL = "http://lite-offline.invalid";
export const PRODUCTION_DATA_PUBLIC_VALUE = "lite-offline";
export const PRODUCTION_DATA_RUNTIME: PlatformRuntime = Object.freeze({
  projectId: PRODUCTION_DATA_PROJECT_ID,
  url: PRODUCTION_DATA_URL,
  publicValue: PRODUCTION_DATA_PUBLIC_VALUE,
});

export function resolvePlatformRuntime(): PlatformRuntime {
  return { ...PRODUCTION_DATA_RUNTIME };
}

export function installPlatformRuntime(): void {
  // Nothing to install: the Lite has no cloud runtime.
}

export function readPlatformRuntime(): PlatformRuntime {
  return { ...PRODUCTION_DATA_RUNTIME };
}
