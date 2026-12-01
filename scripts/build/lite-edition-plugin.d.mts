import type { Plugin } from "vite";

export declare const LITE_REPLACEMENTS: Readonly<Record<string, string>>;
export declare const LITE_PUBLIC_FILES: readonly string[];
export declare function liteEditionPlugin(options?: {
  root?: string;
  replacements?: Record<string, string>;
  publicFiles?: readonly string[];
  copyPublic?: boolean;
  reportFile?: string;
  moduleListFile?: string;
}): Plugin;
export declare function liteIndexHtml(html: string): string;
