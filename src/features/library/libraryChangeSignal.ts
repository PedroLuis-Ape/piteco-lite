export const LIBRARY_CHANGE_SIGNAL_KEY = "app-piteco:library-change-signal";

/**
 * Notifica outras abas do mesmo app que uma mutação alterou a biblioteca.
 * A aba que originou a mutação já invalida seu próprio QueryClient; o evento
 * de storage cobre a sincronização quando o Realtime não entrega o evento.
 */
export function emitLibraryChangeSignal(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LIBRARY_CHANGE_SIGNAL_KEY, `${Date.now()}:${Math.random()}`);
  } catch {
    // Storage indisponível não pode impedir a mutação; Realtime continua como fallback.
  }
}
