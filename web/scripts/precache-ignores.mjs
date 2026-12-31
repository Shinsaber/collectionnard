// Fichiers laissés hors du précache du service worker : lus par vite.config.ts (workbox `globIgnores`) et par
// scripts/bundle-budget.mjs, qui vérifie que chacun existe encore et n'est pas précaché. Hors ligne, seule la page de
// consultation s'ouvre (`router`, `offline`) : ce qui ne sert qu'à une autre page n'a rien à y faire s'il pèse lourd.
// Un fichier exclu se télécharge au premier usage, puis reste dans le cache HTTP (`immutable`). S'il a disparu du serveur
// après un déploiement, `src/missingFile.ts` propose de recharger.

/** Morceaux du bundle (nom sans l'empreinte), avec leur raison. */
export const uncachedChunks = {
  // Le module qui charge la lecture de texte (60 ko) : sans ses modèles, il ne lirait rien hors ligne.
  "tesseract.esm.min": "lecture de texte",
  // Page d'admin qui ne fait rien sans l'API, 50 ko pour tous les membres (version 1.0, lot 7).
  TypeEditorView: "éditeur de types",
  // Décision du 2026-12-27 : plus de 1 Mo que la consultation hors ligne n'utilise jamais.
  StatTile: "statistiques (ECharts)",
  GraphView: "graphe d'un item",
  GraphCanvas: "dessin du graphe (fiche, import, proposition)",
  MarkdownBody: "avis et articles (markdown-it, DOMPurify)",
  ImageCropDialog: "recadrage d'une image (Cropper)",
  ExternalImportView: "import externe",
};

export const precacheIgnores = [
  // Police SVG de primeicons : repli pour d'anciens navigateurs, 342 kB (audit Q-021).
  "**/primeicons-*.svg",
  // Lecture de texte (lot M6) : 15 Mo de fichiers, dont un cœur et un modèle (≈ 2 Mo compressés en français) chargés
  // au premier usage ; jamais hors ligne, le catalogue ne se modifie pas sans réseau.
  "**/assets/ocr/**",
  ...Object.keys(uncachedChunks).map((name) => `**/assets/${name}-*.js`),
];
