// Budget du bundle (audit Q-021, garde de docs/tests.md § 4), lancé après `npm run build` :
//   node scripts/bundle-budget.mjs [dist]
// - le chargement initial (le chunk d'entrée et ce qu'il importe statiquement, gzip) reste sous un plafond ;
// - le précache du service worker (fichiers listés dans sw.js) reste sous un plafond, sans doublon ni fichier que
//   scripts/precache-ignores.mjs en écarte ;
// - la fiche d'un item n'embarque pas markdown-it : avis et articles se chargent à la demande.
// Un plafond se relève par décision, avec la raison, comme un plancher de couverture.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { gzipSync } from "node:zlib";
import { uncachedChunks } from "./precache-ignores.mjs";

const KIB = 1024;
/**
 * Plafonds : une mesure plus une marge. Précache abaissé de 4 100 à 3 000 KiB le 2026-12-27 (2 855 KiB mesurés, sans
 * les gros morceaux inutiles hors ligne) : ECharts ou Cytoscape revenus le dépasseraient. Chargement initial resserré
 * le 2026-12-22 (252 KiB, catalogues des langues autres que le français chargés à la demande, audit Q-032) : le
 * catalogue anglais (≈ 21 KiB) revenu au démarrage le dépasserait.
 */
const BUDGET = {
  initialGzip: 265 * KIB,
  precache: 3000 * KIB,
};

const dist = process.argv[2] ?? "dist";
const assets = join(dist, "assets");
const read = (file) => readFileSync(join(assets, file), "utf8");

/** Fichiers JS qu'un chunk importe statiquement (`from"./x.js"`, `import"./x.js"`), lui compris, transitivement. */
function staticClosure(file, readChunk = read) {
  const seen = new Set();
  const stack = [file];
  while (stack.length > 0) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const m of readChunk(f).matchAll(
      /(?:from|import)"\.\/([^"]+\.js)"/g,
    )) {
      stack.push(m[1]);
    }
  }
  return [...seen];
}

function chunkOf(prefix) {
  const html = readFileSync(join(dist, "index.html"), "utf8");
  if (prefix === "index") {
    const m = html.match(
      /<script type="module"[^>]*src="\/assets\/([^"]+\.js)"/,
    );
    if (!m) throw new Error("index.html : chunk d'entrée introuvable");
    return m[1];
  }
  const files = readFileSync(join(dist, "sw.js"), "utf8");
  const m = files.match(new RegExp(`assets/(${prefix}-[^"]+\\.js)`));
  if (!m) throw new Error(`${prefix} : chunk introuvable dans le précache`);
  return m[1];
}

function main() {
  const failures = [];
  const entry = staticClosure(chunkOf("index"));
  const initial = entry.reduce((sum, f) => sum + gzipSync(read(f)).length, 0);
  console.log(
    `chargement initial : ${(initial / KIB).toFixed(1)} KiB gzip (${entry.length} fichiers, plafond ${BUDGET.initialGzip / KIB})`,
  );
  if (initial > BUDGET.initialGzip)
    failures.push("le chargement initial dépasse son plafond");

  const sw = readFileSync(join(dist, "sw.js"), "utf8");
  const urls = [...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
  const precache = urls.reduce(
    (sum, u) => sum + statSync(join(dist, u)).size,
    0,
  );
  console.log(
    `précache : ${(precache / KIB).toFixed(1)} KiB (${urls.length} fichiers, plafond ${BUDGET.precache / KIB})`,
  );
  if (precache > BUDGET.precache)
    failures.push("le précache dépasse son plafond");
  if (urls.some((u) => /primeicons-.*\.svg$/.test(u)))
    failures.push("la police SVG de primeicons est précachée");

  const twice = urls.filter((u, i) => urls.indexOf(u) !== i);
  if (twice.length)
    failures.push(`fichiers précachés deux fois : ${twice.join(", ")}`);
  // Un morceau renommé par le bundler reviendrait au précache sans bruit : son nom doit encore désigner un fichier.
  const files = readdirSync(assets);
  for (const [name, why] of Object.entries(uncachedChunks)) {
    const own = files.filter(
      (f) => f.startsWith(`${name}-`) && f.endsWith(".js"),
    );
    if (!own.length)
      failures.push(`${name} (${why}) : écarté du précache, mais introuvable`);
    if (own.some((f) => urls.includes(`assets/${f}`)))
      failures.push(`${name} (${why}) est précaché`);
  }

  const item = staticClosure(chunkOf("ItemDetailView"));
  const markdown = item.filter((f) => read(f).includes("markdown-it"));
  console.log(
    `fiche d'un item : ${item.length} fichiers statiques, markdown-it ${markdown.length ? "présent" : "absent"}`,
  );
  if (markdown.length)
    failures.push(
      `la fiche d'un item embarque markdown-it (${markdown.join(", ")})`,
    );

  if (failures.length) {
    console.error("Budget du bundle dépassé :\n- " + failures.join("\n- "));
    process.exit(1);
  }
}

main();
