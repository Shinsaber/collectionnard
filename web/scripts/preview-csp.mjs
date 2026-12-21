// Contrôles dans un navigateur (e2e/, `vite preview`) : le bundle est servi sous la CSP de production, lue dans la
// configuration de nginx, seule source. Sans elle, un module qui demanderait `eval` ou une origine tierce (worker et
// cœur wasm de la lecture de texte, lot M6) passerait les contrôles et casserait en production.
import { readFileSync } from "node:fs";

/** Valeur de l'en-tête Content-Security-Policy d'un fichier de configuration de nginx. */
export function productionCsp(conf) {
  const found = /add_header\s+Content-Security-Policy\s+"([^"]+)"/.exec(conf);
  if (!found)
    throw new Error(
      "Content-Security-Policy introuvable dans la configuration de nginx",
    );
  return found[1];
}

/** Lu au démarrage de `vite preview` seulement : `vite build` ne dépend pas du fichier. */
export function previewCsp(
  confPath = new URL("../nginx-security-headers.conf", import.meta.url),
) {
  return {
    name: "colec-preview-csp",
    configurePreviewServer(server) {
      const csp = productionCsp(readFileSync(confPath, "utf8"));
      server.middlewares.use((_req, res, next) => {
        res.setHeader("Content-Security-Policy", csp);
        next();
      });
    },
  };
}
