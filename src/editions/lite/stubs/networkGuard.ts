/**
 * Lite replacement for src/local/networkGuard.ts. The Personal guard lets the app reach the owner's cloud and the
 * release list; the Lite guard lets it reach nothing outside the app itself (gate G9: zero external connections).
 * Same interception points as the Personal guard: fetch, WebSocket, EventSource, beacons and XHR.
 */
import { isDesktopLocalRuntime } from "@/local/runtime";

let installed = false;
const BLOCKED_MESSAGE = "O Piteco Lite funciona sem internet.";

function isAllowedLocalUrl(value: RequestInfo | URL | string): boolean {
  try {
    const raw = typeof value === "string" ? value : value instanceof URL ? value.href : value.url;
    const parsed = new URL(raw, window.location.href);
    return parsed.protocol === "file:"
      || parsed.protocol === "blob:"
      || parsed.protocol === "data:"
      || parsed.hostname === "localhost"
      || parsed.hostname === "127.0.0.1"
      || parsed.hostname.endsWith(".localhost");
  } catch {
    return false;
  }
}

export function installDesktopNetworkGuard(): void {
  if (!isDesktopLocalRuntime() || installed) return;
  installed = true;

  const attempts: string[] = ((window as { __REMOTE_ATTEMPTS__?: string[] }).__REMOTE_ATTEMPTS__ ??= []);
  const note = (value: RequestInfo | URL | string) => {
    if (attempts.length >= 200) return;
    try { attempts.push(String(typeof value === "string" || value instanceof URL ? value : value.url).slice(0, 200)); } catch { /* ignore */ }
  };

  const originalFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (!isAllowedLocalUrl(input)) {
      note(input);
      return Promise.reject(new Error(BLOCKED_MESSAGE));
    }
    return originalFetch(input, init);
  }) as typeof window.fetch;

  const blocked = () => new DOMException(BLOCKED_MESSAGE, "SecurityError");
  const NativeWebSocket = window.WebSocket;
  if (NativeWebSocket) {
    window.WebSocket = new Proxy(NativeWebSocket, {
      construct(target, args: [string | URL, (string | string[])?]) {
        if (!isAllowedLocalUrl(args[0])) { note(args[0]); throw blocked(); }
        return Reflect.construct(target, args);
      },
    });
  }
  const NativeEventSource = (window as { EventSource?: typeof EventSource }).EventSource;
  if (NativeEventSource) {
    (window as { EventSource?: typeof EventSource }).EventSource = new Proxy(NativeEventSource, {
      construct(target, args: [string | URL, EventSourceInit?]) {
        if (!isAllowedLocalUrl(args[0])) { note(args[0]); throw blocked(); }
        return Reflect.construct(target, args);
      },
    });
  }
  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    const nativeBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => (isAllowedLocalUrl(url) ? nativeBeacon(url, data) : (note(url), false));
  }

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function guardedOpen(method: string, url: string | URL, ...rest: unknown[]) {
    if (!isAllowedLocalUrl(url)) {
      note(url);
      throw new Error(BLOCKED_MESSAGE);
    }
    return (originalOpen as (...args: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;
}

/** The Personal cloud storage host does not exist in the Lite; this value never matches a real origin. */
export const PERSONAL_STORAGE_ORIGIN = "about:invalid";
