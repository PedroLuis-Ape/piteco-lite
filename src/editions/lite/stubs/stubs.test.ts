import { describe, expect, it, vi } from "vitest";
import { supabase } from "./supabaseClient";
import { isBlockedInPersonalEdition, PERSONAL_EDITION_HOME } from "./personalEdition";
import { readPlatformRuntime } from "./platformRuntime";
import { diagnoseRuntimeConfig } from "./runtimeDiagnostics";

describe("Lite offline Supabase client", () => {
  it("has no session and no user", async () => {
    await expect(supabase.auth.getSession()).resolves.toEqual({ data: { session: null }, error: null });
    await expect(supabase.auth.getUser()).resolves.toEqual({ data: { user: null }, error: null });
  });

  it("reports the starting state once, like the real client", async () => {
    vi.useFakeTimers();
    const listener = vi.fn();
    const { data } = supabase.auth.onAuthStateChange(listener);
    vi.runAllTimers();
    expect(listener).toHaveBeenCalledWith("INITIAL_SESSION", null);
    data.subscription.unsubscribe();
    vi.useRealTimers();
  });

  it("answers every query, RPC and function call with LOCAL_ONLY and no data", async () => {
    const query = await supabase.from("flashcards").select("*").eq("list_id", "x").order("created_at").maybeSingle();
    expect(query.data).toBeNull();
    expect(query.error?.code).toBe("LOCAL_ONLY");
    const rpc = await supabase.rpc("anything" as never);
    expect(rpc.error?.code).toBe("LOCAL_ONLY");
    const invoked = await supabase.functions.invoke("anything");
    expect(invoked.data).toBeNull();
    expect(invoked.error).not.toBeNull();
  });

  it("refuses every sign-in", async () => {
    const result = await supabase.auth.signInWithPassword({ email: "a@b.c", password: "x" });
    expect(result.data.user).toBeNull();
    expect(result.error).not.toBeNull();
  });

  it("opens no realtime channel", async () => {
    const channel = supabase.channel("x").on("postgres_changes" as never, {} as never, () => undefined).subscribe();
    await expect(supabase.removeChannel(channel)).resolves.toBe("ok");
  });
});

describe("Lite screen rule", () => {
  it("allows the Lite screens, with their parameters", () => {
    for (const path of ["/", "/dashboard", "/folders", "/folder/abc", "/list/abc", "/list/abc/study", "/list/abc/games/", "/import", "/settings/voice"]) {
      expect(isBlockedInPersonalEdition(path), path).toBe(false);
    }
  });

  it("blocks every screen the Lite does not have", () => {
    for (const path of ["/settings/mcp", "/settings/sync", "/settings/update", "/settings/ai-activity", "/ape-notebook", "/local-recovery", "/store", "/turmas", "/admin/logs", "/auth", "/landing", "/list/abc/itens", "/pt-br"]) {
      expect(isBlockedInPersonalEdition(path), path).toBe(true);
    }
  });

  it("lands on the study home", () => {
    expect(PERSONAL_EDITION_HOME).toBe("/dashboard");
  });
});

describe("Lite runtime configuration", () => {
  it("points nowhere and needs no diagnosis", () => {
    expect(readPlatformRuntime().url).toBe("http://lite-offline.invalid");
    expect(diagnoseRuntimeConfig().status).toBe("ok");
  });
});
