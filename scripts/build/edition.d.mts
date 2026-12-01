export type PitecoEdition = "personal" | "lite";
export declare const PITECO_EDITIONS: readonly PitecoEdition[];
export declare const DEFAULT_PITECO_EDITION: "personal";
export declare function resolvePitecoEdition(env?: Record<string, string | undefined>): PitecoEdition;
