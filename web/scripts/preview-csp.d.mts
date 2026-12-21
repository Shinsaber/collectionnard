// Types de scripts/preview-csp.mjs, pour vite.config.ts et son test (src/lib/previewCsp.test.ts).
import type { Plugin } from "vite";

export function productionCsp(conf: string): string;
export function previewCsp(confPath?: string | URL): Plugin;
