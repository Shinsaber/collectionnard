/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath, URL } from "node:url";
import { ocrAssets } from "./scripts/ocr-assets.mjs";
import { previewCsp } from "./scripts/preview-csp.mjs";

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    // Lecture de texte (lot M6) : worker, cœurs wasm et modèles servis sous `assets/ocr/<empreinte>/`.
    ocrAssets(),
    // Contrôles dans un navigateur (`vite preview`, e2e/) : CSP de production, lue dans nginx-security-headers.conf.
    previewCsp(),
    // Application installable (lot E5a) : le service worker garde l'application (JS, CSS, polices
    // latines, icônes) pour qu'elle s'ouvre sans réseau. Aucune réponse de l'API n'est mise en cache
    // ici : les données hors ligne vivent dans IndexedDB (lib/offline). Mise à jour proposée à
    // l'utilisateur (registerType « prompt », src/pwa.ts).
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Collectionnard",
        short_name: "Collectionnard",
        description: "Gestion de collections (séries, BD, manga, DVD…)",
        lang: "fr",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#eef0eb",
        theme_color: "#f7f8f5",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          {
            src: "maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: [
          "**/*.{js,css,html,svg,png}",
          "**/*-latin-*.woff2",
          "**/*-latin-ext-*.woff2",
          "**/primeicons-*.woff2",
          // Lecteur de codes-barres (lot M2) : le wasm de zxing est servi et précaché ici, pas par un CDN.
          "**/*.wasm",
        ],
        // Police SVG de primeicons : repli pour d'anciens navigateurs, 342 kB inutiles au précache (audit Q-021).
        // Lecture de texte (lot M6) : 15 Mo de fichiers, dont un cœur et un modèle (≈ 2 Mo compressés en français)
        // chargés au premier usage ; jamais hors ligne (le catalogue ne se modifie pas sans réseau), le cache HTTP les garde.
        // Le module de tesseract.js qui les charge (60 ko) suit la même règle : précaché, il ne lirait rien hors ligne.
        globIgnores: [
          "**/primeicons-*.svg",
          "**/assets/ocr/**",
          "**/assets/tesseract.esm.min-*.js",
        ],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  // Drapeaux de compilation de vue-i18n : API Composition seule (pas de legacy), pas de devtools en prod.
  define: {
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // Aussi pour `vite preview` (preview.proxy reprend server.proxy). API_TARGET : serveur de la pile des contrôles
    // dans un navigateur (web/e2e/stack.sh).
    proxy: {
      "/api": {
        target: process.env.API_TARGET ?? "http://localhost:8080",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    // Un jsdom par worker plutôt que par fichier (52 créations ≈ la moitié du temps de la suite),
    // en gardant l'isolation par fichier (audit Q-010).
    pool: "vmThreads",
    include: ["src/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    // Vitest rend vide tout CSS importé, `?raw` compris ; le garde des contrastes (G10) lit les jetons de main.css.
    css: { include: [/src\/assets\/main\.css/] },
    // Planchers de couverture (docs/tests.md § 2, `npm run test:coverage`) : ils ne baissent pas
    // sans décision du mainteneur et se relèvent quand la mesure les dépasse de 2 points.
    // Fournisseur istanbul : le fournisseur v8 compte pour zéro instruction les fichiers
    // qu'aucun test ne charge, une vue ajoutée sans test ne ferait donc pas baisser le taux.
    coverage: {
      provider: "istanbul",
      include: ["src/**/*.{ts,vue}"],
      exclude: ["src/**/*.test.ts"],
      reporter: ["text-summary", "json-summary", "html"],
      // Relevés quand la mesure dépasse un seuil de 2 points (correctifs de l'audit du 2026-11-11) :
      // lot B, instructions 53 → 55, lignes 54 → 56, fonctions de src/lib 85 → 87 ;
      // lot C, branches 54 → 56, fonctions 43 → 45 ; lot E (tests de 83 vues et composants), cibles
      // dépassées : ensemble 82 / 79 / 72 / 83, src/lib 90 / 85 / 92 / 92. Lot 5 de l'audit d'ergonomie
      // (2026-11-17) : ensemble 84 / 81 / 75 / 85, branches de src/lib 87.
      thresholds: {
        statements: 84,
        branches: 83,
        functions: 75,
        lines: 87,
        "src/lib/**": {
          statements: 92,
          branches: 87,
          functions: 92,
          lines: 94,
        },
      },
    },
  },
});
