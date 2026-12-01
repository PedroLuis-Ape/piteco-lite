/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __BUILD_TIMESTAMP__: string;
/** Edition chosen at build time by PITECO_EDITION; read it through src/editions/edition.ts. */
declare const __PITECO_EDITION__: "personal" | "lite";
/** True only in the queue QA build, whose simulated TTS engine must run on the page. */
declare const __PITECO_TTS_PAGE_ENGINE__: boolean;
