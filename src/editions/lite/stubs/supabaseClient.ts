/**
 * Lite replacement for every Supabase client (src/integrations/supabase/client.ts, publicClient.ts,
 * guestSyncClient.ts). The Lite has no cloud: the Supabase library and every project address stay out of the
 * package, and each call answers the way the Personal app's blocked network already does, with a LOCAL_ONLY error
 * and no data. Shared screens therefore follow the same local path they follow in the Personal app.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const LOCAL_ONLY = Object.freeze({
  name: "LocalOnlyError",
  message: "O Piteco Lite funciona sem nuvem.",
  code: "LOCAL_ONLY",
  details: "",
  hint: "",
  status: 503,
});

const failed = () => ({ data: null, error: LOCAL_ONLY, count: null, status: 503, statusText: "LOCAL_ONLY" });

/** A query builder, channel or function handle that accepts any chain of calls and settles with `result`. */
function inert(result: unknown): any {
  const promise = Promise.resolve(result);
  const target = function inertTarget() {};
  const proxy: any = new Proxy(target, {
    get(_target, property) {
      if (property === "then") return promise.then.bind(promise);
      if (property === "catch") return promise.catch.bind(promise);
      if (property === "finally") return promise.finally.bind(promise);
      if (typeof property === "symbol") return undefined;
      return proxy;
    },
    apply() {
      return proxy;
    },
  });
  return proxy;
}

type AuthListener = (event: string, session: null) => void;

const authMethods: Record<string, unknown> = {
  getSession: async () => ({ data: { session: null }, error: null }),
  getUser: async () => ({ data: { user: null }, error: null }),
  getUserIdentities: async () => ({ data: { identities: [] }, error: LOCAL_ONLY }),
  refreshSession: async () => ({ data: { session: null, user: null }, error: null }),
  signOut: async () => ({ error: null }),
  startAutoRefresh: async () => undefined,
  stopAutoRefresh: async () => undefined,
  onAuthStateChange(listener: AuthListener) {
    // The real client reports the starting state once; screens waiting for it must not hang.
    const timer = setTimeout(() => listener("INITIAL_SESSION", null), 0);
    return { data: { subscription: { id: "lite-offline", callback: listener, unsubscribe: () => clearTimeout(timer) } } };
  },
};

const auth = new Proxy(authMethods, {
  get(target, property) {
    if (typeof property === "symbol") return undefined;
    if (property in target) return target[property];
    // Sign-in, sign-up, identity linking, OAuth, MFA, admin: none exists offline.
    return inert({ data: { user: null, session: null }, error: LOCAL_ONLY });
  },
});

function createOfflineClient(): SupabaseClient<Database> {
  const client = {
    auth,
    from: () => inert(failed()),
    rpc: () => inert(failed()),
    schema: () => client,
    channel: () => inert("ok"),
    removeChannel: async () => "ok",
    removeAllChannels: async () => [],
    getChannels: () => [],
    functions: { invoke: async () => ({ data: null, error: LOCAL_ONLY }), setAuth: () => undefined },
    storage: { from: () => inert(failed()) },
    realtime: inert("ok"),
  };
  return client as unknown as SupabaseClient<Database>;
}

export const supabase = createOfflineClient();
export const publicSupabase = supabase;
export const guestSyncClient = supabase;
