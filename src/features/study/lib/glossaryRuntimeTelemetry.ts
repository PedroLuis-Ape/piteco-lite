/**
 * Telemetria DEV do pipeline de glossário da sessão.
 *
 * Serve para responder objetivamente "por que o card apareceu com 3 palavras e
 * depois ficou com 12": deck pronto, camada global, camada contextual, fallback
 * e primeiro render de hints, com tempo e contagem.
 *
 * Nunca registra conteúdo do glossário nem identidade de usuário — apenas
 * listId, origem, contagem, cache hit/miss, fallback e milissegundos.
 */

export type GlossaryRuntimeEventName =
  | "deckReady"
  | "accountGlossaryStart"
  | "accountGlossaryReady"
  | "scopedGlossaryStart"
  | "scopedGlossaryReady"
  | "effectiveGlossaryReady"
  | "firstHintRender";

export interface GlossaryRuntimeEventDetails {
  listId?: string;
  source?: string;
  entries?: number;
  cacheHit?: boolean;
  fallback?: string[];
}

export interface GlossaryRuntimeEvent extends GlossaryRuntimeEventDetails {
  name: GlossaryRuntimeEventName;
  /** ms desde o primeiro evento observado nesta sessão. */
  at: number;
}

const enabled = Boolean(import.meta.env?.DEV);

let startedAt: number | null = null;
let events: GlossaryRuntimeEvent[] = [];

function now(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

/**
 * Marca um passo do pipeline. Só a primeira marcação da sessão define o zero,
 * então o relatório é comparável entre listas.
 */
export function markGlossaryRuntime(
  name: GlossaryRuntimeEventName,
  details: GlossaryRuntimeEventDetails = {},
): void {
  if (!enabled) return;
  const timestamp = now();
  if (startedAt === null) startedAt = timestamp;
  const event: GlossaryRuntimeEvent = {
    name,
    at: Math.round(timestamp - startedAt),
    ...details,
  };
  events = [...events, event];

  if (name === "effectiveGlossaryReady") {
    console.debug("[GlossaryRuntime]", formatGlossaryRuntimeReport());
  }
}

export function readGlossaryRuntimeReport(): GlossaryRuntimeEvent[] {
  return events;
}

/** Formato curto e legível para colar em relatório de bug. */
export function formatGlossaryRuntimeReport(): string {
  return events
    .map((event) => {
      const extras: string[] = [];
      if (typeof event.entries === "number") extras.push(`${event.entries} entradas`);
      if (event.source) extras.push(event.source);
      if (event.cacheHit !== undefined) extras.push(event.cacheHit ? "cache hit" : "cache miss");
      if (event.fallback?.length) extras.push(`fallback: ${event.fallback.length}`);
      const suffix = extras.length ? ` (${extras.join(", ")})` : "";
      return `${event.name} ${event.at}ms${suffix}`;
    })
    .join(" → ");
}

/** Reinicia a janela de medição (troca de lista/sessão ou teste). */
export function resetGlossaryRuntimeTelemetry(): void {
  startedAt = null;
  events = [];
}
