// Cliquet des planchers de couverture du front (audit Q-027, docs/tests.md § 2), pendant de covercheck côté Go, lancé
// par `npm run test:coverage` après Vitest :
//   node scripts/coverage-ratchet.mjs [coverage/coverage-summary.json]
// Vitest échoue sous un plancher ; ce script échoue au-dessus : quand une mesure dépasse son plancher de RAISE_MARGIN
// points ou plus, il dit l'entier sous la mesure, à écrire dans scripts/coverage-floors.mjs dans le même commit.
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { coverageFloors } from "./coverage-floors.mjs";

export const METRICS = ["statements", "branches", "functions", "lines"];
export const RAISE_MARGIN = 2;
const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Pourcentage comme istanbul le calcule (deux décimales, arrondi par défaut ; 100 sans rien à couvrir). */
export function percent(covered, total) {
  return total > 0
    ? Math.floor((1000 * 100 * covered) / total / 10) / 100
    : 100;
}

/** Expression d'un motif de fichiers à la Vitest : `**` pour tout chemin, `*` pour un segment. */
export function globToRegExp(glob) {
  const source = glob
    .split(/(\*\*\/?|\*)/)
    .map((part) =>
      part === "**" || part === "**/"
        ? ".*"
        : part === "*"
          ? "[^/]*"
          : part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"),
    )
    .join("");
  return new RegExp(`^${source}$`);
}

/**
 * Mesures de chaque périmètre des planchers, lues dans un résumé `json-summary` d'istanbul : l'ensemble (`total`, tous
 * les fichiers comme pour Vitest), puis chaque motif, sur les fichiers dont le chemin relatif à `root` lui répond.
 */
export function measure(summary, floors, root = ROOT) {
  const out = {
    ensemble: Object.fromEntries(METRICS.map((m) => [m, summary.total[m].pct])),
  };
  for (const [scope, value] of Object.entries(floors)) {
    if (METRICS.includes(scope) || typeof value !== "object") continue;
    const re = globToRegExp(scope);
    const sums = Object.fromEntries(
      METRICS.map((m) => [m, { covered: 0, total: 0 }]),
    );
    let files = 0;
    for (const [file, cover] of Object.entries(summary)) {
      if (
        file === "total" ||
        !re.test(relative(root, file).split("\\").join("/"))
      )
        continue;
      files++;
      for (const m of METRICS) {
        sums[m].covered += cover[m].covered;
        sums[m].total += cover[m].total;
      }
    }
    // Un motif sans fichier n'a pas de mesure : le cliquet le signale au lieu d'y lire 100 %.
    if (files > 0)
      out[scope] = Object.fromEntries(
        METRICS.map((m) => [m, percent(sums[m].covered, sums[m].total)]),
      );
  }
  return out;
}

/** Planchers de chaque périmètre : l'ensemble, puis chaque motif. */
export function floorsByScope(floors) {
  const out = {
    ensemble: Object.fromEntries(METRICS.map((m) => [m, floors[m]])),
  };
  for (const [scope, value] of Object.entries(floors)) {
    if (!METRICS.includes(scope) && typeof value === "object")
      out[scope] = value;
  }
  return out;
}

/** Lignes du rapport et planchers à relever (mesure ≥ plancher + RAISE_MARGIN : l'entier sous la mesure). */
export function ratchet(measured, floors) {
  const lines = [];
  const raises = [];
  for (const [scope, values] of Object.entries(floorsByScope(floors))) {
    for (const m of METRICS) {
      const pct = measured[scope]?.[m];
      if (pct === undefined) {
        raises.push(`${scope} ${m} : aucune mesure (motif sans fichier ?)`);
        continue;
      }
      let note = "";
      if (pct - values[m] >= RAISE_MARGIN) {
        note = `  à relever : plancher à ${Math.floor(pct)} %`;
        raises.push(
          `${scope} ${m} : ${pct} % pour un plancher de ${values[m]} % → ${Math.floor(pct)}`,
        );
      }
      lines.push(
        `${`${scope} ${m}`.padEnd(32)} ${pct.toFixed(2).padStart(6)} %   plancher ${String(values[m]).padStart(3)} %${note}`,
      );
    }
  }
  return { lines, raises };
}

function main() {
  const file =
    process.argv[2] ?? resolve(ROOT, "coverage/coverage-summary.json");
  const summary = JSON.parse(readFileSync(file, "utf8"));
  const { lines, raises } = ratchet(
    measure(summary, coverageFloors),
    coverageFloors,
  );
  for (const line of lines) console.log(line);
  if (raises.length > 0) {
    console.error(
      `\nCliquet des planchers (docs/tests.md § 2) : à relever dans scripts/coverage-floors.mjs, dans ce commit :\n  ${raises.join("\n  ")}`,
    );
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main();
