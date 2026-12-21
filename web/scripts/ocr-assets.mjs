// Fichiers de la lecture de texte (lot M6, docs/phases/mobile.md), servis par l'application et jamais par un CDN (la
// CSP le bloquerait, et la photo ne quitte pas l'appareil) : le worker de tesseract.js, les trois cœurs wasm LSTM (le
// worker prend celui que le navigateur sait exécuter : SIMD détendu, SIMD ou sans) et le modèle `best_int` de chaque
// paquet `@tesseract.js-data/<code>` des dépendances. Greffon Vite : copiés dans `assets/ocr/<empreinte>/` à la
// construction, servis à la même adresse en développement ; l'empreinte de leur contenu change l'adresse à chaque
// montée de version, ce qui permet à nginx de les garder un an en cache (`/assets/`, immutable). Exclus du précache du
// service worker (vite.config.ts) : la lecture de texte n'a pas lieu hors ligne. L'adresse est donnée au code par
// `__OCR_BASE__` (lib/ocr.ts).
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Dossier `web/`, où vit ce script. */
const WEB_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const CORES = [
  "tesseract-core-relaxedsimd-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-lstm.wasm.js",
];

/** Modèles rapides (« best_int ») : même lecture que `4.0.0` pour un poids neuf fois moindre (essai du 2026-12-21). */
const MODEL_DIR = "4.0.0_best_int";

/**
 * Fichiers à servir : nom sous `assets/ocr/<empreinte>/` et chemin sur le disque. Les modèles sont ceux des
 * dépendances `@tesseract.js-data/<code>` de package.json (un par langue de l'interface, `OCR_MODELS` de
 * src/i18n/langs.ts).
 */
export function ocrFiles(root = WEB_ROOT) {
  const modules = join(root, "node_modules");
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const codes = Object.keys(pkg.dependencies ?? {})
    .filter((name) => name.startsWith("@tesseract.js-data/"))
    .map((name) => name.slice("@tesseract.js-data/".length))
    .sort();
  const files = [
    {
      name: "worker.min.js",
      path: join(modules, "tesseract.js", "dist", "worker.min.js"),
    },
    {
      name: "worker.min.js.LICENSE.txt",
      path: join(modules, "tesseract.js", "dist", "worker.min.js.LICENSE.txt"),
    },
    ...CORES.map((name) => ({
      name,
      path: join(modules, "tesseract.js-core", name),
    })),
    ...codes.map((code) => ({
      name: `${code}.traineddata.gz`,
      path: join(
        modules,
        "@tesseract.js-data",
        code,
        MODEL_DIR,
        `${code}.traineddata.gz`,
      ),
    })),
  ];
  for (const f of files)
    if (!existsSync(f.path))
      throw new Error(`lecture de texte : fichier introuvable, ${f.path}`);
  return files;
}

/** Empreinte des fichiers (noms et contenus), 12 caractères hexadécimaux. */
export function ocrFingerprint(files) {
  const hash = createHash("sha256");
  for (const f of files) {
    hash.update(f.name);
    hash.update("\0");
    hash.update(readFileSync(f.path));
  }
  return hash.digest("hex").slice(0, 12);
}

const TYPES = { ".js": "text/javascript", ".txt": "text/plain" };

/** Greffon Vite : `__OCR_BASE__`, fichiers servis en développement et écrits à la construction. */
export function ocrAssets(root = WEB_ROOT) {
  const files = ocrFiles(root);
  const dir = `assets/ocr/${ocrFingerprint(files)}/`;
  let base = "/";
  return {
    name: "colec-ocr-assets",
    config(config) {
      base = config.base ?? "/";
      return { define: { __OCR_BASE__: JSON.stringify(base + dir) } };
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        const file =
          path.startsWith(base + dir) &&
          files.find((f) => base + dir + f.name === path);
        if (!file) return next();
        const ext = file.name.slice(file.name.lastIndexOf("."));
        res.setHeader("Content-Type", TYPES[ext] ?? "application/octet-stream");
        res.end(readFileSync(file.path));
      });
    },
    generateBundle() {
      for (const f of files)
        this.emitFile({
          type: "asset",
          fileName: dir + f.name,
          source: readFileSync(f.path),
        });
    },
  };
}
