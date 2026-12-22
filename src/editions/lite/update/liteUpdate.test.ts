import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
const check = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => "1.1.0" }));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: () => check() }));

async function load(userAgent: string) {
  vi.resetModules();
  vi.stubGlobal("navigator", { userAgent });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined });
  return import("./liteUpdate");
}

describe("who updates this copy of the Lite", () => {
  beforeEach(() => {
    invoke.mockReset();
    check.mockReset().mockResolvedValue(null);
    vi.stubGlobal("fetch", vi.fn());
    vi.unstubAllEnvs();
  });

  it("a Microsoft Store copy never looks for an update, not even when asked", async () => {
    invoke.mockResolvedValue("store");
    const update = await load("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    await update.checkForLiteUpdate();
    await update.checkForLiteUpdate({ manual: true });
    expect(invoke).toHaveBeenCalledWith("lite_install_channel");
    expect(check).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("the direct installer asks the signed channel", async () => {
    invoke.mockResolvedValue("direct");
    const update = await load("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    await update.checkForLiteUpdate({ manual: true });
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("a copy that cannot say what it is behaves like the direct installer", async () => {
    invoke.mockRejectedValue(new Error("unknown command"));
    const update = await load("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    await update.checkForLiteUpdate({ manual: true });
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("Android only reads the public release and never asks for the Store", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ tag_name: "v1.1.0" }) } as Response);
    const update = await load("Mozilla/5.0 (Linux; Android 14)");
    await update.checkForLiteUpdate({ manual: true });
    expect(invoke).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(check).not.toHaveBeenCalled();
  });

  it("a Google Play copy never looks for an update, not even when asked", async () => {
    vi.stubEnv("VITE_PITECO_LITE_CHANNEL", "play");
    const update = await load("Mozilla/5.0 (Linux; Android 14)");
    await update.checkForLiteUpdate();
    await update.checkForLiteUpdate({ manual: true });
    expect(fetch).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
  });
});
