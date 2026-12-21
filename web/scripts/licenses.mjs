// Notices des logiciels embarqués dans le front (Phase 8, lot 1b), lancé avant `vite build` :
//   node scripts/licenses.mjs [racine]
// Les dépendances de production de package.json, et les leurs, lues dans node_modules : leurs licences (MIT,
// Apache-2.0, OFL-1.1 des polices…) demandent que leurs notices accompagnent le code distribué. Écrit
// public/third-party-licenses.json (nom, version, licence, site), listé par la page « Sources et licences », et
// public/third-party-licenses.txt (textes complets). Ni l'un ni l'autre n'est suivi par git.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const LICENSE_FILE = /^(?:licen[cs]e|copying|notice)(?:[.-]|$)/i;

/** Dossier d'un paquet vu depuis `from`, comme la résolution de Node ; `null` s'il manque (dépendance facultative). */
function resolvePackage(name, from, root) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dir === root || dirname(dir) === dir) return null;
  }
}

function licenseOf(pkg) {
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license?.type) return pkg.license.type;
  if (Array.isArray(pkg.licenses))
    return pkg.licenses.map((l) => l.type ?? l).join(" OR ");
  return "UNKNOWN";
}

function homepageOf(pkg) {
  if (pkg.homepage) return pkg.homepage;
  const repo =
    typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  return repo?.replace(/^git\+/, "").replace(/\.git$/, "");
}

/** Dossier `web/`, où vit ce script. */
const WEB_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Modèles de la lecture de texte (lot M6) : les paquets `@tesseract.js-data/<code>` sont sous MIT mais n'ont pas de
 * fichier de licence, et les modèles qu'ils portent viennent de tessdata, sous Apache 2.0 (texte complet : notice de
 * tesseract.js-core).
 */
const TESSDATA = {
  license: "MIT AND Apache-2.0",
  text:
    "Modèles de reconnaissance de Tesseract (tessdata_best, versions entières « best_int »), " +
    "© Google et les contributeurs de tesseract-ocr, sous licence Apache 2.0 : " +
    "https://github.com/tesseract-ocr/tessdata_best. Empaquetés pour tesseract.js sous licence MIT : " +
    "https://github.com/naptha/tessdata.",
};

/** Paquets de production atteints depuis `root/package.json`, triés par nom puis version. */
export function collectLicenses(root = WEB_ROOT) {
  const found = new Map();
  const visit = (name, from) => {
    const dir = resolvePackage(name, from, root);
    if (!dir) return;
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const key = `${pkg.name}@${pkg.version}`;
    if (found.has(key)) return;
    const tessdata = pkg.name.startsWith("@tesseract.js-data/");
    found.set(key, {
      name: pkg.name,
      version: pkg.version,
      license: tessdata ? TESSDATA.license : licenseOf(pkg),
      homepage: homepageOf(pkg),
      texts: [
        ...readdirSync(dir)
          .filter((f) => LICENSE_FILE.test(f))
          .sort()
          .map((f) => readFileSync(join(dir, f), "utf8").trim()),
        ...(tessdata ? [TESSDATA.text] : []),
      ],
    });
    for (const dep of Object.keys({
      ...pkg.dependencies,
      ...pkg.optionalDependencies,
    }))
      visit(dep, dir);
  };
  const app = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  for (const dep of Object.keys(app.dependencies ?? {})) visit(dep, root);
  return [...found.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = resolve(process.argv[2] ?? WEB_ROOT);
  const packages = collectLicenses(root);
  const list = packages.map(({ texts: _texts, ...entry }) => entry);
  writeFileSync(
    join(root, "public", "third-party-licenses.json"),
    JSON.stringify(list, null, 2) + "\n",
  );
  const texts = packages.map(
    (p) =>
      `${p.name} ${p.version} — ${p.license}\n\n${p.texts.join("\n\n") || "(pas de fichier de licence dans le paquet)"}`,
  );
  writeFileSync(
    join(root, "public", "third-party-licenses.txt"),
    texts.join(`\n\n${"-".repeat(78)}\n\n`) + "\n",
  );
  console.log(`notices : ${packages.length} paquets`);
}
