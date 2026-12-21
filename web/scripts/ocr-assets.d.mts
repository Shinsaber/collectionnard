// Types de scripts/ocr-assets.mjs, pour vite.config.ts et son test (src/lib/ocrAssets.test.ts).
import type { Plugin } from "vite";

export interface OcrFile {
  /** Nom sous `assets/ocr/<empreinte>/`. */
  name: string;
  /** Chemin du fichier dans node_modules. */
  path: string;
}

/** `root` : dossier du package.json de l'application, `web/` par défaut. */
export function ocrFiles(root?: string): OcrFile[];
export function ocrFingerprint(files: OcrFile[]): string;
export function ocrAssets(root?: string): Plugin;
