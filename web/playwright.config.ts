// Contrôles dans un navigateur (décision 3 de l'audit d'ergonomie du 2026-11-14, docs/tests.md § 1) : mise en page
// à trois largeurs sur une pile jetable (e2e/stack.sh) et le bundle de production (`vite preview`).
// `nix develop .#e2e -c npm run e2e` ; captures avant / après d'un changement visuel : `npm run e2e:captures`.
import { defineConfig, devices } from "@playwright/test";

if (!process.env.PLAYWRIGHT_BROWSERS_PATH)
  throw new Error(
    "Navigateurs introuvables : lancer depuis `nix develop .#e2e` (Chromium de nixpkgs), jamais `npx playwright install`.",
  );

const API_PORT = process.env.E2E_API_PORT ?? "18080";
const WEB_PORT = process.env.E2E_WEB_PORT ?? "4180";
const baseURL = `http://127.0.0.1:${WEB_PORT}`;
const chrome = devices["Desktop Chrome"];

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e/.results",
  // Une seule pile, des données créées une fois : les contrôles ne s'en partagent que la lecture.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  timeout: 60_000,
  use: {
    baseURL,
    // Chromium complet en mode sans tête : `browsers-chromium` de nixpkgs n'a pas le « headless shell ».
    channel: "chromium",
    locale: "fr-FR",
    colorScheme: "light",
    // Sans transitions : une couleur ou une place mesurée en route n'est pas celle que voit le lecteur.
    contextOptions: { reducedMotion: "reduce" },
    // Le service worker (PWA) n'a rien à faire ici et garderait d'anciennes versions entre deux lancements.
    serviceWorkers: "block",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "données", testMatch: /donnees\.setup\.ts/ },
    {
      name: "mobile",
      testMatch: /layout\.spec\.ts/,
      dependencies: ["données"],
      use: {
        ...chrome,
        viewport: { width: 375, height: 812 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "tablette",
      testMatch: /layout\.spec\.ts/,
      dependencies: ["données"],
      use: {
        ...chrome,
        viewport: { width: 768, height: 1024 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "bureau",
      testMatch: /layout\.spec\.ts/,
      dependencies: ["données"],
      use: { ...chrome, viewport: { width: 1280, height: 800 } },
    },
    // Parcours de bout en bout (Phase 8, lot 6) : une fois, au bureau ; la mise en page reste l'affaire de layout.spec.ts.
    {
      name: "parcours",
      testMatch: /parcours\.spec\.ts/,
      dependencies: ["données"],
      use: { ...chrome, viewport: { width: 1280, height: 800 } },
    },
    {
      name: "captures",
      testMatch: /captures\.spec\.ts/,
      dependencies: ["données"],
      use: { ...chrome },
    },
  ],
  webServer: [
    {
      command: "sh e2e/stack.sh",
      url: `http://127.0.0.1:${API_PORT}/api/v1/healthz`,
      env: { E2E_API_PORT: API_PORT },
      // Première compilation du serveur comprise.
      timeout: 600_000,
      reuseExistingServer: false,
      stdout: "pipe",
      // SIGTERM d'abord : le `trap` de stack.sh arrête PostgreSQL et efface ses données. Sans cela, Playwright tue
      // le groupe par SIGKILL et PostgreSQL, lancé par pg_ctl hors du groupe, survit en gardant son port.
      gracefulShutdown: { signal: "SIGTERM", timeout: 15_000 },
    },
    {
      command: `npx vite build --outDir e2e/.dist --emptyOutDir --logLevel warn && npx vite preview --outDir e2e/.dist --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: baseURL,
      env: { API_TARGET: `http://127.0.0.1:${API_PORT}` },
      timeout: 300_000,
      reuseExistingServer: false,
    },
  ],
});
