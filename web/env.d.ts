/// <reference types="vite/client" />
/// <reference types="element-plus/global" />
/// <reference types="vite-plugin-pwa/client" />

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<
    Record<string, unknown>,
    Record<string, unknown>,
    unknown
  >;
  export default component;
}

// Lecture de texte (lot M6) : construction ESM de tesseract.js, chargée à la demande par lib/ocr.ts, et adresse de
// ses fichiers servis par l'application (scripts/ocr-assets.mjs).
declare module "tesseract.js/dist/tesseract.esm.min.js" {
  const Tesseract: typeof import("tesseract.js");
  export default Tesseract;
}
declare const __OCR_BASE__: string;
