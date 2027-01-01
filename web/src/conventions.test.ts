import { describe, expect, it } from "vitest";
import {
  againstExceptions,
  arrayGetterWatches,
  axiosMisuses,
  contrastRatio,
  cssColorTokens,
  handmadeColons,
  importedVueFiles,
  lineAt,
  lineCount,
  literalStorageNames,
  handmadeCards,
  handmadeItemLine,
  handmadeLabels,
  handmadeLinks,
  handmadeSelects,
  rowSelectingTables,
  sameJson,
  storageAccesses,
  stripComments,
  tinyText,
  truncatedLists,
  unguardedDialogs,
  unguardedPageForm,
  withoutReason,
} from "../tests/conventions";
import { expectAccessible } from "../tests/a11y";
import { STORAGE, type StorageEntry } from "./lib/storage";
import dockerfile from "../Dockerfile?raw";
import packageJson from "../package.json";
import viteConfig from "../vite.config.ts?raw";
import mainCss from "./assets/main.css?raw";
import contrastPairsJson from "../tests/contrast-pairs.json";
import fixtureJson from "../tests/fixtures/seed-schemas.json";
import fixturesMissingJson from "../tests/fixtures-missing.json";
import itemLinesJson from "../tests/item-lines.json";
import labelsJson from "../tests/labels.json";
import oversizedJson from "../tests/oversized.json";
import paginationJson from "../tests/pagination.json";
import rowSelectionJson from "../tests/row-selection.json";
import singlePointsJson from "../tests/single-points.json";
import untestedJson from "../tests/untested.json";

// Tests de garde du front (docs/tests.md § 4 ; lot 0 des correctifs de l'audit du 2026-11-11) :
// chacun vérifie une convention sur tout `src/`. Une liste d'exceptions (tests/*.json) associe
// un fichier à son constat et ne fait que fondre : une entrée devenue inutile fait échouer le
// garde, en ajouter une est une décision du mainteneur.

type Exceptions = Record<string, string>;
interface SeedSchema {
  id: string;
  name: string;
  schema: unknown;
}
interface PackageType {
  id: string;
  name: string;
  attributes_schema: unknown;
}
type PackageKind =
  "item_types" | "relation_types" | "collection_types" | "review_types";
type DomainPackage = Partial<Record<PackageKind, PackageType[]>>;

const untested = untestedJson as Exceptions;
const oversized = oversizedJson as Record<
  string,
  { max: number; reason: string }
>;
const singlePoints = singlePointsJson as Record<string, Exceptions>;
const fixturesMissing = fixturesMissingJson as Exceptions;
const fixture = fixtureJson as SeedSchema[];
const rowSelection = rowSelectionJson as Exceptions;
const pagination = paginationJson as Exceptions;
const itemLines = itemLinesJson as Exceptions;
const labels = labelsJson as Exceptions;
const contrastPairs = contrastPairsJson as {
  pairs: { fg: string; bg: string; min: number; role: string }[];
  exceptions: Exceptions;
};

/** Vérifie les écarts d'un garde contre sa liste d'exceptions (`tests/<fichier>`). */
function expectKnown(
  rule: string,
  file: string,
  found: string[],
  exceptions: Exceptions,
) {
  const { unlisted, stale } = againstExceptions(found, exceptions);
  expect(unlisted, `${rule}`).toEqual([]);
  expect(
    stale,
    `${rule} — entrée inutile de tests/${file} : l'écart a disparu, retirer l'entrée`,
  ).toEqual([]);
  expect(
    withoutReason(exceptions),
    `${rule} — entrée de tests/${file} sans constat ni raison`,
  ).toEqual([]);
}

/** Sources par chemin `src/…`. */
function sources(glob: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(glob).map(([path, src]) => [path.slice(1), src as string]),
  );
}
const vueSources = sources(
  import.meta.glob("/src/**/*.vue", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);
const tsSources = sources(
  import.meta.glob("/src/**/*.ts", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);
const isTest = (path: string) => path.endsWith(".test.ts");
const testSources = Object.entries(tsSources).filter(([path]) => isTest(path));
/** Code de l'application, tests exclus, commentaires retirés. */
const appCode = Object.entries({ ...vueSources, ...tsSources })
  .filter(([path]) => !isTest(path))
  .map(([path, src]) => [path, stripComments(src)] as const);

const packages = Object.values(
  import.meta.glob("../../server/internal/domains/packages/*.json", {
    import: "default",
    eager: true,
  }),
) as DomainPackage[];
const KINDS: PackageKind[] = [
  "item_types",
  "relation_types",
  "collection_types",
  "review_types",
];
const packageTypes = packages.flatMap((pkg) =>
  KINDS.flatMap((kind) => pkg[kind] ?? []),
);

/** Fichiers en écart avec une règle : `chemin` → lignes fautives. */
function offenders(
  find: (path: string, code: string) => number[],
): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const [path, code] of appCode) {
    const lines = find(path, code);
    if (lines.length > 0) out.set(path, lines);
  }
  return out;
}

function matchLines(code: string, re: RegExp): number[] {
  return [...code.matchAll(re)].map((m) => lineAt(code, m.index));
}

/** Vérifie les écarts d'un point unique contre sa liste de `tests/single-points.json`. */
function expectSinglePoint(
  rule: string,
  list: string,
  found: Map<string, number[]>,
) {
  const exceptions = singlePoints[list] ?? {};
  const { unlisted, stale } = againstExceptions(found.keys(), exceptions);
  expect(
    unlisted.map((path) => `${path}:${found.get(path)!.join(",")}`),
    `${rule} — écart hors des fichiers prévus (fichier:lignes)`,
  ).toEqual([]);
  expect(
    stale,
    `${rule} — entrée inutile de tests/single-points.json (« ${list} ») : l'écart a disparu, retirer l'entrée`,
  ).toEqual([]);
  expect(
    withoutReason(exceptions),
    `${rule} — entrée de tests/single-points.json sans constat ni raison`,
  ).toEqual([]);
}

describe("G5 — vues et composants testés", () => {
  const targets = Object.keys(vueSources).filter(
    (path) =>
      path.startsWith("src/views/") || path.startsWith("src/components/"),
  );
  const tested = new Set(
    testSources.flatMap(([path, src]) => importedVueFiles(path, src)),
  );

  it("tout .vue de views/ et de components/ est importé par un test", () => {
    expect(targets.length).toBeGreaterThan(100);
    expect(tested.size).toBeGreaterThan(30);
    const { unlisted, stale } = againstExceptions(
      targets.filter((path) => !tested.has(path)),
      untested,
    );
    expect(
      unlisted,
      "G5 — vue ou composant qu'aucun *.test.ts n'importe : écrire son test de montage (docs/tests.md § 5)",
    ).toEqual([]);
    expect(
      stale,
      "G5 — entrée inutile de tests/untested.json : le fichier a maintenant son test, ou n'existe plus ; retirer l'entrée",
    ).toEqual([]);
    expect(
      withoutReason(untested),
      "G5 — entrée de tests/untested.json sans constat ni raison",
    ).toEqual([]);
  });
});

describe("G6 — taille des fichiers .vue", () => {
  const MAX_LINES = 400;
  const sizes = Object.entries(vueSources).map(
    ([path, src]) => [path, lineCount(src)] as const,
  );

  it(`aucun .vue ne dépasse ${MAX_LINES} lignes`, () => {
    expect(sizes.length).toBeGreaterThan(100);
    const { unlisted, stale } = againstExceptions(
      sizes.filter(([, lines]) => lines > MAX_LINES).map(([path]) => path),
      oversized,
    );
    const size = new Map(sizes);
    expect(
      unlisted.map((path) => `${path} (${size.get(path)} lignes)`),
      `G6 — fichier .vue de plus de ${MAX_LINES} lignes : extraire un composant (web/CLAUDE.md, « Taille »)`,
    ).toEqual([]);
    expect(
      stale,
      `G6 — entrée inutile de tests/oversized.json : le fichier est revenu à ${MAX_LINES} lignes ou moins, ou n'existe plus ; retirer l'entrée`,
    ).toEqual([]);
    expect(
      withoutReason(oversized),
      "G6 — entrée de tests/oversized.json sans constat ni raison",
    ).toEqual([]);
  });

  it("un fichier en exception ne grandit pas", () => {
    const size = new Map(sizes);
    const grown = Object.entries(oversized)
      .filter(([path, { max }]) => (size.get(path) ?? 0) > max)
      .map(([path, { max }]) => `${path} (${size.get(path)} lignes > ${max})`);
    expect(
      grown,
      "G6 — fichier au-dessus de la taille notée dans tests/oversized.json : une exception ne grandit pas",
    ).toEqual([]);
  });
});

describe("G7 — points uniques", () => {
  // Un seul `v-html` : le rendu du Markdown des membres, assaini par lib/markdown.ts (audit S-014).
  it("v-html reste dans review/MarkdownBody.vue", () => {
    const allowed = "src/components/review/MarkdownBody.vue";
    const uses = (code: string) => matchLines(code, /\bv-html\b/g);
    expect(
      uses(stripComments(vueSources[allowed] ?? "")),
      "G7, v-html — review/MarkdownBody.vue en porte un, et un seul",
    ).toHaveLength(1);
    expectSinglePoint(
      "G7, v-html (rendre le texte d'un membre par review/MarkdownBody.vue)",
      "v-html",
      offenders((path, code) =>
        path.endsWith(".vue") && path !== allowed ? uses(code) : [],
      ),
    );
  });

  it("axios ne sort d'api/client.ts que pour isAxiosError", () => {
    expectSinglePoint(
      "G7, axios (web/CLAUDE.md : ajouter une fonction dans api/client.ts)",
      "axios",
      offenders((path, code) =>
        path === "src/api/client.ts" ? [] : axiosMisuses(code),
      ),
    );
  });

  it("une clé x-* ne se lit que dans lib/schema.ts et l'éditeur de schéma", () => {
    const allowed = (path: string) =>
      path === "src/lib/schema.ts" ||
      /^src\/components\/common\/(Schema[A-Za-z]*\.vue|schemaBuilder[A-Za-z]*\.ts)$/.test(
        path,
      );
    expect(appCode.filter(([path]) => allowed(path)).length).toBeGreaterThan(5);
    expectSinglePoint(
      "G7, clés x-* (passer par lib/schema.ts)",
      "x-keys",
      offenders((path, code) =>
        allowed(path) ? [] : matchLines(code, /["'`]x-[a-z]/g),
      ),
    );
  });

  // Pendant front du garde G3 (server/internal/domains) : rien de métier codé en dur.
  it("aucun type des paquets de domaine n'est nommé en dur", () => {
    expect(packages.length).toBeGreaterThanOrEqual(7);
    expect(packageTypes.length).toBeGreaterThan(50);
    const names = [...new Set(packageTypes.map((t) => t.name))];
    const nameRe = new RegExp("([\"'`])(?:" + names.join("|") + ")\\1", "g");
    const ids = packageTypes.map((t) => t.id);
    expectSinglePoint(
      "G7, type de paquet en dur (nom technique ou UUID ; lire le méta-type et lib/schema.ts)",
      "domain-literals",
      offenders((path, code) => [
        // Les catalogues i18n sont du texte d'interface (« Label », « Series »), pas du code.
        ...(path.startsWith("src/i18n/locales/")
          ? []
          : matchLines(code, nameRe)),
        ...ids
          .filter((id) => code.includes(id))
          .map((id) => lineAt(code, code.indexOf(id))),
      ]),
    );
  });
});

// web/CLAUDE.md § 6 : un getter qui rend un tableau en rend un nouveau à chaque dépendance touchée, même inchangée.
describe("Sources d'un watch", () => {
  it("plusieurs sources passent en tableau, jamais dans un getter qui rend un tableau", () => {
    expect(
      Object.fromEntries(offenders((_, code) => arrayGetterWatches(code))),
      "watch(() => [a, b]) — écrire watch([() => a, () => b]) (fichier : lignes)",
    ).toEqual({});
  });
});

// Audit Q-061 : l'espace avant les deux-points est propre au français, et le code l'écrivait aussi en anglais.
describe("Deux-points", () => {
  it("« libellé : valeur » vient du catalogue, jamais du code", () => {
    expect(
      Object.fromEntries(offenders((_, code) => handmadeColons(code))),
      "deux-points composé à la main — common.labelled ou common.colon (fichier : lignes)",
    ).toEqual({});
  });
});

// Audit Q-058 : une liste demandée par 100 sans page suivante se coupait sans le dire.
describe("Listes entières", () => {
  it("lib/fetchAll.ts est seul à demander 100 lignes à la fois", () => {
    expect(
      Object.fromEntries(offenders((_, code) => truncatedLists(code))),
      "per_page: 100 — lire la liste par fetchAll, ou la paginer (fichier : lignes)",
    ).toEqual({});
  });
});

describe("G8 — fixtures des schémas", () => {
  // Même transformation que scripts/seed-fixtures.mjs.
  const expected = new Map<string, SeedSchema>(
    packageTypes.map((t) => [
      t.id,
      { id: t.id, name: t.name, schema: t.attributes_schema },
    ]),
  );
  const actual = new Map(fixture.map((entry) => [entry.id, entry]));
  const regenerate =
    "régénérer tests/fixtures/seed-schemas.json (commande dans web/CLAUDE.md)";

  it("tests/fixtures/seed-schemas.json correspond aux paquets de domaine", () => {
    expect(expected.size).toBeGreaterThan(50);
    const label = (entry: SeedSchema) => `${entry.name} (${entry.id})`;
    expect(
      fixture.filter((entry) => !expected.has(entry.id)).map(label),
      `G8 — schéma de la fixture absent des paquets : ${regenerate}`,
    ).toEqual([]);
    expect(
      fixture
        .filter(
          (entry) =>
            expected.has(entry.id) && !sameJson(entry, expected.get(entry.id)),
        )
        .map(label),
      `G8 — schéma de la fixture différent de celui du paquet : ${regenerate}`,
    ).toEqual([]);
    const { unlisted, stale } = againstExceptions(
      [...expected.keys()].filter((id) => !actual.has(id)),
      fixturesMissing,
    );
    expect(
      unlisted.map((id) => label(expected.get(id)!)),
      `G8 — type d'un paquet absent de la fixture : ${regenerate}`,
    ).toEqual([]);
    expect(
      stale,
      "G8 — entrée inutile de tests/fixtures-missing.json : le type est dans la fixture, ou n'existe plus ; retirer l'entrée",
    ).toEqual([]);
    expect(
      withoutReason(fixturesMissing),
      "G8 — entrée de tests/fixtures-missing.json sans constat ni raison",
    ).toEqual([]);
  });
});

// Audit d'ergonomie du 2026-11-14, lot 0 : trois gardes nés de constats dont la forme peut revenir ailleurs.
describe("G9 — sélection par ligne de tableau", () => {
  // Audit U-003 : Element Plus 2.14 ne donne le focus ni à `tbody` ni aux lignes. Une ligne qui se choisit au clic
  // porte un lien (catalogue, types) ; un choix parmi des résultats se fait par radios.
  it("un ElTable qui choisit une ligne porte un RouterLink", () => {
    const found = offenders((path, code) =>
      path.endsWith(".vue") ? rowSelectingTables(code) : [],
    );
    expectKnown(
      "G9 — ElTable avec @current-change ou @row-click sans RouterLink : la ligne ne se choisit pas au clavier (web/CLAUDE.md, « Accessibilité »)",
      "row-selection.json",
      [...found.keys()],
      rowSelection,
    );
  });
});

describe("G10 — contrastes des jetons", () => {
  // Audits U-014 et U-059 : couples de jetons de main.css mesurés dans les deux thèmes ; le thème sombre reprend
  // les valeurs claires qu'il ne redéfinit pas. Seuils WCAG 2.x : 4,5:1 pour un texte, 3:1 pour un graphique ou
  // le contour d'un contrôle (1.4.11).
  const light = cssColorTokens(mainCss, ":root");
  const themes = {
    clair: light,
    sombre: { ...light, ...cssColorTokens(mainCss, "html.dark") },
  };

  it("chaque couple déclaré atteint son seuil, dans les deux thèmes", () => {
    expect(Object.keys(light).length).toBeGreaterThan(30);
    expect(
      Object.keys(cssColorTokens(mainCss, "html.dark")).length,
    ).toBeGreaterThan(30);
    const color = (tokens: Record<string, string>, ref: string) =>
      ref.startsWith("#") ? ref : tokens[ref];
    const missing: string[] = [];
    const weak = new Map<string, string>();
    for (const [theme, tokens] of Object.entries(themes)) {
      for (const { fg, bg, min, role } of contrastPairs.pairs) {
        const [a, b] = [color(tokens, fg), color(tokens, bg)];
        if (!a || !b) {
          missing.push(`${theme} : ${!a ? fg : bg}`);
          continue;
        }
        const ratio = contrastRatio(a, b);
        if (ratio < min)
          weak.set(
            `${theme} : ${fg} sur ${bg}`,
            `${ratio.toFixed(2)}:1 pour ${min}:1 (${role})`,
          );
      }
    }
    expect(missing, "G10 — jeton introuvable dans main.css").toEqual([]);
    const { unlisted } = againstExceptions(
      weak.keys(),
      contrastPairs.exceptions,
    );
    expect(
      unlisted.map((key) => `${key} : ${weak.get(key)}`),
      "G10 — couple de jetons sous son seuil de contraste (tests/contrast-pairs.json)",
    ).toEqual([]);
    expectKnown(
      "G10 — contrastes",
      "contrast-pairs.json",
      [...weak.keys()],
      contrastPairs.exceptions,
    );
  });
});

describe("G11 — une vue paginée montre sa pagination", () => {
  // Audit U-001 : « Mes collections » chargeait par pages de 20 sans ElPagination ; les suivantes étaient
  // introuvables.
  it("un .vue qui appelle usePagination contient une ElPagination", () => {
    const found = offenders((path, code) =>
      path.endsWith(".vue") &&
      /\busePagination\(/.test(code) &&
      !/<ElPagination\b/.test(code)
        ? [lineAt(code, code.search(/\busePagination\(/))]
        : [],
    );
    expect(
      appCode.filter(([, code]) => /\busePagination\(/.test(code)).length,
    ).toBeGreaterThan(10);
    expectKnown(
      "G11 — usePagination sans ElPagination : les pages suivantes sont inatteignables",
      "pagination.json",
      [...found.keys()],
      pagination,
    );
  });
});

describe("G12 — aucun texte sous 11 px", () => {
  // Audit U-044 : pastilles à 9 et 10 px. 12 px au moins pour du contenu, 11 px pour les étiquettes en capitales ;
  // une icône (`<i class="pi …">`) n'est pas du texte.
  it("aucun text-[Npx] sous 11 px hors des icônes", () => {
    const found = offenders((path, code) =>
      path.endsWith(".vue") ? tinyText(code) : [],
    );
    expect(
      [...found].map(([path, lines]) => `${path}:${lines.join(",")}`),
      "G12 — texte sous 11 px : 12 px pour du contenu, 11 px pour une étiquette en capitales",
    ).toEqual([]);
  });
});

describe("G18 — saisie d'un dialogue gardée", () => {
  // Version 1.0, lot 8 : fermer un dialogue (croix, voile, « Annuler », retour du navigateur) perdait sans rien
  // demander ce qu'on y avait saisi, dans 17 dialogues sur 24.
  it("un dialogue où l'on saisit porte :before-close (useCloseGuard)", () => {
    const found = [...appCode].flatMap(([path, code]) =>
      path.endsWith(".vue")
        ? unguardedDialogs(code).map((title) => `${path} : ${title}`)
        : [],
    );
    expect(
      found,
      "G18 — dialogue de saisie sans :before-close : useCloseGuard (web/CLAUDE.md, « Dialogues »)",
    ).toEqual([]);
  });
});

describe("G19 — rédaction dans une page gardée", () => {
  // Retours d'essai du 2026-12-28 : quitter la page perdait sans rien demander un profil modifié, un avis, un article,
  // un commentaire, une contestation ou un signalement en cours de rédaction.
  it("un formulaire de page où l'on rédige appelle useLeaveGuard", () => {
    const found = [...appCode].flatMap(([path, code]) =>
      path.endsWith(".vue") && unguardedPageForm(code) ? [path] : [],
    );
    expect(
      found,
      "G19 — texte long dans un formulaire de page : useLeaveGuard (web/CLAUDE.md, « Dialogues »)",
    ).toEqual([]);
  });

  it("reconnaît un formulaire à garder", () => {
    const form = '<form><ElInput type="textarea" /></form>';
    expect(unguardedPageForm(form)).toBe(true);
    expect(unguardedPageForm(`${form} useLeaveGuard(() => x)`)).toBe(false);
    // Dans un dialogue, c'est G18 ; sans formulaire, le champ est celui d'un parent.
    expect(unguardedPageForm(`<ElDialog>${form}</ElDialog>`)).toBe(false);
    expect(unguardedPageForm('<ElInput type="textarea" />')).toBe(false);
  });
});

describe("G20 — un item dans une liste", () => {
  // Retours du 2026-12-30 : type au-dessus du titre, vide entre les deux, lien de 24 px au toucher. Le même défaut se
  // corrigeait page par page, chacune ayant sa copie de la vignette, du titre et du type.
  it("une vignette va avec ItemLine, ou ItemTitle quand elle a sa propre colonne", () => {
    const found = [...appCode].flatMap(([path, code]) =>
      path.endsWith(".vue") && handmadeItemLine(code) ? [path] : [],
    );
    expectKnown(
      "G20 — ItemCover sans ItemLine ni ItemTitle : la ligne d'un item se compose par item/ItemLine (web/CLAUDE.md, « Catalogue »)",
      "item-lines.json",
      found,
      itemLines,
    );
  });

  it("reconnaît une ligne faite à la main", () => {
    expect(handmadeItemLine("<ItemCover /><span>Titre</span>")).toBe(true);
    expect(handmadeItemLine("<ItemCover /><ItemTitle />")).toBe(false);
    expect(handmadeItemLine("<ItemCover /><ItemLine />")).toBe(false);
    expect(handmadeItemLine("<!-- <ItemCover /> -->")).toBe(false);
  });
});

describe("G21 — un lien d'action", () => {
  // Chaque page écrivait sa zone de toucher, ou l'oubliait : 24 px au lieu de 44 dans la modération, l'historique…
  it("passe par TextLink, ou BackLink pour un retour", () => {
    const found = [...appCode].flatMap(([path, code]) =>
      path.endsWith(".vue") && path !== "src/components/common/TextLink.vue"
        ? handmadeLinks(code).map((line) => `${path}:${line}`)
        : [],
    );
    expect(
      found,
      "G21 — un lien à la couleur des liens se compose par common/TextLink (web/CLAUDE.md, « Accessibilité »)",
    ).toEqual([]);
  });

  it("reconnaît un lien fait à la main", () => {
    expect(handmadeLinks('<a href="/x" class="text-link">x</a>')).toEqual([1]);
    expect(
      handmadeLinks(
        '\n<button :a="b > c" class="font-bold text-link">x</button>',
      ),
    ).toEqual([2]);
    expect(
      handmadeLinks(
        '<TextLink to="/x" /><a class="hover:text-link" /><summary class="text-link" />',
      ),
    ).toEqual([]);
    expect(
      handmadeLinks('<button class="flex h-13 justify-center text-link" />'),
    ).toEqual([]);
  });
});

describe("G22 — pastilles et petites capitales", () => {
  // Une quarantaine de pastilles et une cinquantaine d'étiquettes, écrites de trente-quatre façons : l'état d'un prêt
  // était en 11 px, celui d'un paquet en 12.
  it("passent par AppBadge et label-caps", () => {
    const found = [...appCode].flatMap(([path, code]) =>
      path.endsWith(".vue") &&
      path !== "src/components/common/AppBadge.vue" &&
      handmadeLabels(code).length > 0
        ? [path]
        : [],
    );
    expectKnown(
      "G22 — pastille par common/AppBadge, étiquette en capitales par la classe label-caps (web/CLAUDE.md, « Mise en page »)",
      "labels.json",
      found,
      labels,
    );
  });

  it("reconnaît une pastille et des capitales faites à la main", () => {
    expect(
      handmadeLabels(
        '<span\n  v-if="a > b"\n  class="rounded-full px-2 bg-soft">x</span>',
      ),
    ).toEqual([3]);
    expect(
      handmadeLabels('<p class="font-mono text-xs uppercase">x</p>'),
    ).toEqual([1]);
    expect(
      handmadeLabels(
        '<AppBadge class="self-start" /><p class="label-caps">x</p><button class="rounded-full px-3" />',
      ),
    ).toEqual([]);
  });
});

describe("G23 — cartes", () => {
  // Plus de cent cartes écrites de soixante façons ; « rien à afficher » avait trois tailles et trois marges.
  it("passent par la classe card, ou empty-note quand il n'y a rien à montrer", () => {
    const found = [...appCode].flatMap(([path, code]) =>
      path.endsWith(".vue")
        ? handmadeCards(code).map((line) => `${path}:${line}`)
        : [],
    );
    expect(
      found,
      "G23 — carte par la classe card, message vide par empty-note (web/CLAUDE.md, « Mise en page »)",
    ).toEqual([]);
  });

  it("reconnaît une carte faite à la main, dans un :class aussi", () => {
    expect(
      handmadeCards('<p class="rounded-2xl bg-surface p-4 shadow-card">x</p>'),
    ).toEqual([1]);
    expect(
      handmadeCards("<p\n :class=\"a ? '' : 'bg-surface shadow-card'\" />"),
    ).toEqual([2]);
    expect(
      handmadeCards('<p class="card p-4" /><b class="bg-surface" />'),
    ).toEqual([]);
  });
});

describe("G24 — listes déroulantes", () => {
  // Neuf listes sur une quarantaine se filtraient en tapant, et une liste de 25 types se parcourait à la main.
  /** La brique, et la liste des langues, rendue à l'ouverture seulement et cherchée aussi par code. */
  const OWNERS = [
    "src/components/common/ChoiceSelect.vue",
    "src/components/common/LanguageField.vue",
  ];

  it("passent par ChoiceSelect, qui se filtre en tapant quand elle est longue", () => {
    const found = [...appCode].flatMap(([path, code]) =>
      path.endsWith(".vue") && !OWNERS.includes(path)
        ? handmadeSelects(code).map((line) => `${path}:${line}`)
        : [],
    );
    expect(
      found,
      "G24 — liste déroulante par common/ChoiceSelect (web/CLAUDE.md, « Element Plus »)",
    ).toEqual([]);
  });

  it("reconnaît une liste faite à la main, pas des choix écrits un à un ni une recherche au serveur", () => {
    const option = '<ElOption v-for="o in list" :key="o" />';
    expect(handmadeSelects(`<p />\n<ElSelect>${option}</ElSelect>`)).toEqual([
      2,
    ]);
    expect(
      handmadeSelects('<ElSelect><ElOption value="a" /></ElSelect>'),
    ).toEqual([]);
    expect(
      handmadeSelects(`<ElSelect filterable remote >${option}</ElSelect>`),
    ).toEqual([]);
  });
});

// Phase 8, lot 0 (docs/cadre-legal.md § 2.1) : tout ce que l'application garde sur l'appareil est déclaré
// dans le registre `lib/storage.ts`, que la politique de confidentialité liste, et tout y est exempté de consentement.
// Un stockage hors du registre échapperait à l'information ; un traceur soumis au consentement demanderait un bandeau.
describe("G13 — stockages du navigateur déclarés", () => {
  /** Seuls fichiers qui touchent à un stockage, et les API que chacun emploie. */
  const POINTS: Record<string, string[]> = {
    "src/lib/storage.ts": ["localStorage", "sessionStorage"],
    "src/lib/offlineDb.ts": ["indexedDB", "caches"],
    "src/lib/offlineCovers.ts": ["caches"],
  };

  it("seuls le registre et les deux modules hors ligne touchent aux stockages", () => {
    const found = appCode.flatMap(([path, code]) =>
      storageAccesses(code)
        .filter(({ api }) => !POINTS[path]?.includes(api))
        .map(({ api, line }) => `${path}:${line} ${api}`),
    );
    expect(
      found,
      "G13 — passer par readStored / writeStored de lib/storage.ts (une entrée du registre) ; aucun cookie écrit par le script",
    ).toEqual([]);
  });

  it("chaque fichier prévu emploie encore ses API", () => {
    const stale = Object.entries(POINTS).flatMap(([path, apis]) => {
      const used = new Set(
        storageAccesses(tsSources[path] ?? "").map(({ api }) => api),
      );
      return apis
        .filter((api) => !used.has(api))
        .map((api) => `${path} ${api}`);
    });
    expect(
      stale,
      "G13 — API qui n'est plus employée : la retirer de POINTS",
    ).toEqual([]);
  });

  it("aucun nom de base ou de cache écrit en dur", () => {
    const found = offenders((_, code) => literalStorageNames(code));
    expect(
      [...found].map(([path, lines]) => `${path}:${lines.join(",")}`),
      "G13 — prendre le nom dans STORAGE (lib/storage.ts)",
    ).toEqual([]);
  });

  it("chaque entrée du registre sert encore, une seule fois par stockage", () => {
    const others = appCode.filter(([path]) => path !== "src/lib/storage.ts");
    const unused = Object.entries(STORAGE as Record<string, StorageEntry>)
      .filter(([id, entry]) =>
        entry.managedBy
          ? !viteConfig.includes("VitePWA(")
          : !others.some(([, code]) =>
              new RegExp(
                `\\b(?:read|write|remove)Stored\\(\\s*["']${id}["']|\\bSTORAGE\\.${id}\\b`,
              ).test(code),
            ),
      )
      .map(([id]) => id);
    expect(
      unused,
      "G13 — entrée du registre que le code n'emploie plus : la retirer",
    ).toEqual([]);
    const keys = Object.values(STORAGE as Record<string, StorageEntry>).map(
      (e) => `${e.area}:${e.key}`,
    );
    expect(new Set(keys).size, "G13 — deux entrées pour la même clé").toBe(
      keys.length,
    );
  });
});

// Audit C-011 : Dependabot avait monté l'image de build d'une version majeure de Node sans le
// flake ; le bundle publié sortait d'un Node que ni le développement ni la CI ne lançaient. Le Node
// qui lance ces tests est celui du flake (`nix develop`, en local comme en CI).
// L'image du front se construit avec `web/` pour seul contexte (docker-compose.yml, web/Dockerfile) et
// `npm run build` vérifie aussi les types des tests : un import qui sort de `web/` y est introuvable. Un fichier
// partagé avec le Go vit donc dans `web/` (le Go lit tout le dépôt) ; `import.meta.glob` n'est pas visé, il n'est
// lu qu'à l'exécution des tests (retour du 2026-11-14 : `docker compose up --build` en échec).
describe("Imports — rien hors de web/", () => {
  /** Chemin d'un import relatif vu depuis `web/`, ou null s'il sort de `web/`. */
  function resolve(from: string, spec: string): string | null {
    const parts = from.split("/").slice(0, -1);
    for (const seg of spec.split("/")) {
      if (seg === "..") {
        if (parts.length === 0) return null;
        parts.pop();
      } else if (seg !== ".") parts.push(seg);
    }
    return parts.join("/");
  }

  it("aucun import relatif de src/ ne sort de web/", () => {
    const all = Object.entries({ ...vueSources, ...tsSources });
    expect(all.length).toBeGreaterThan(200);
    const outside: string[] = [];
    for (const [path, src] of all) {
      for (const m of src.matchAll(
        /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g,
      )) {
        if (resolve(path, m[1]!) === null)
          outside.push(`${path}:${lineAt(src, m.index)} → ${m[1]}`);
      }
    }
    expect(
      outside,
      "import hors de web/ : introuvable dans l'image du front, déplacer le fichier dans web/",
    ).toEqual([]);
  });
});

describe("Node — une seule version majeure", () => {
  const image = dockerfile.match(/^FROM .*\bnode:(\d+)/m)?.[1];
  // Sans les types de Node : ce fichier se compile avec ceux de l'application.
  const running = (globalThis as { process?: { versions: { node: string } } })
    .process?.versions.node;

  it("l'image de build, @types/node et le Node qui lance les tests s'accordent", () => {
    expect(image, "web/Dockerfile : image node:NN introuvable").toBeDefined();
    expect(
      {
        "package.json (@types/node)":
          packageJson.devDependencies["@types/node"].match(/\d+/)?.[0],
        "Node qui lance les tests (flake.nix)": running?.split(".")[0],
      },
      `même version majeure que l'image de build (web/Dockerfile : node:${image})`,
    ).toEqual({
      "package.json (@types/node)": image,
      "Node qui lance les tests (flake.nix)": image,
    });
  });
});

// Décision 3 de l'audit d'ergonomie : Chromium vient de nixpkgs (shell `.#e2e` du flake), jamais de
// `npx playwright install`. @playwright/test cherche la révision du navigateur qui va avec sa version : les deux
// doivent être identiques. Le flake exporte la sienne dans PLAYWRIGHT_DRIVER_VERSION.
describe("Playwright — version de nixpkgs", () => {
  const env = (
    globalThis as { process?: { env: Record<string, string | undefined> } }
  ).process?.env;

  it("@playwright/test est épinglé sur la version de Playwright du flake", () => {
    const flake = env?.PLAYWRIGHT_DRIVER_VERSION;
    expect(
      flake,
      "PLAYWRIGHT_DRIVER_VERSION absente : lancer les tests depuis `nix develop` (flake.nix)",
    ).toBeDefined();
    expect(
      packageJson.devDependencies["@playwright/test"],
      `web/package.json : @playwright/test épinglé (version exacte) sur celle de nixpkgs (${flake})`,
    ).toBe(flake);
  });
});

// Les gardes ne valent que par ce qu'ils détectent : un cas par motif, pour qu'une retouche des
// aides ne les rende pas muets.
describe("détection des gardes", () => {
  it("retire les commentaires sans toucher aux chaînes ni aux numéros de ligne", () => {
    const src = [
      'const a = "https://exemple.org"; // `x-label`',
      "/* v-html",
      "   sur deux lignes */",
      "<!-- v-html -->",
      'const b = "x-order";',
    ].join("\n");
    const code = stripComments(src);
    expect(code).toContain('"https://exemple.org"');
    expect(code).not.toContain("v-html");
    expect(code).not.toContain("x-label");
    expect(lineAt(code, code.indexOf('"x-order"'))).toBe(5);
  });

  it("relève les .vue importés par un test, pas ceux qu'il remplace", () => {
    const src = [
      'import A from "./A.vue";',
      'import B from "@/components/common/B.vue";',
      'const C = () => import("../views/C.vue");',
      'vi.mock("./D.vue");',
      '// import E from "./E.vue";',
    ].join("\n");
    expect(importedVueFiles("src/components/item/X.test.ts", src)).toEqual([
      "src/components/item/A.vue",
      "src/components/common/B.vue",
      "src/components/views/C.vue",
    ]);
  });

  it.each([
    ['import axios from "axios";\nif (axios.isAxiosError(e)) throw e;', []],
    ['import { isAxiosError } from "axios";', []],
    ['import type { AxiosError } from "axios";', []],
    ['import { isAxiosError, type AxiosError } from "axios";', []],
    ['import axios from "axios";\nawait axios.get("/items");', [2]],
    ['import { AxiosError } from "axios";', [1]],
    ['const { default: axios } = await import("axios");', [1, 1]],
  ])("axios : %s", (src, lines) => {
    expect(axiosMisuses(src)).toEqual(lines);
  });

  it.each([
    ['localStorage.getItem("k");', ["localStorage:1"]],
    ["window.sessionStorage.clear();", ["sessionStorage:1"]],
    ["if (typeof indexedDB === 'undefined') return;", ["indexedDB:1"]],
    ["await caches.open(NAME);", ["caches:1"]],
    ['document.cookie = "a=1";', ["document.cookie:1"]],
    ["await cookieStore.get('a');", ["cookieStore:1"]],
    ['const area = "localStorage";', []],
    ["// localStorage.getItem(k)", []],
    ["sw.caches.keys();", []],
    ['const areas = { indexedDB: "Base IndexedDB" };', []],
    [
      "const s = local ? localStorage : sessionStorage;",
      ["localStorage:1", "sessionStorage:1"],
    ],
  ])("stockage du navigateur : %s", (src, found) => {
    expect(storageAccesses(src).map((a) => `${a.api}:${a.line}`)).toEqual(
      found,
    );
  });

  it.each([
    ['indexedDB.open("colec-offline", 1);', [1]],
    ["await caches.open(`covers`);", [1]],
    ['caches.match(url, { cacheName: "covers" });', [1]],
    ["indexedDB.open(DB_NAME, 1);\ncaches.delete(COVERS_CACHE);", []],
  ])("nom de stockage en dur : %s", (src, lines) => {
    expect(literalStorageNames(src)).toEqual(lines);
  });

  it.each([
    ["watch(() => [props.id, props.version], load);", [1]],
    ["watch(\n  () => [a.value] as const,\n  load,\n);", [1]],
    ["watch([() => props.id, page], load);", []],
    ["watch(() => props.ids, load);", []],
  ])("source d'un watch : %s", (src, lines) => {
    expect(arrayGetterWatches(src)).toEqual(lines);
  });

  it.each([
    ["const s = `${label} : ${value}`;", [1]],
    ["const s = `${label}: ${value}`;", [1]],
    ["<dt>{{ label }} :</dt>", [1]],
    ["<p>\n  {{ label }} :\n  {{ value }}\n</p>", [2]],
    ["<b>x</b><span> : {{ value }}</span>", [1]],
    ['<p :class="{ a: b }" :title="t(`x.${k}`)">{{ label }}</p>', []],
    ["const key = `dry:${id}`;", []],
  ])("deux-points à la main : %s", (src, lines) => {
    expect(handmadeColons(src)).toEqual(lines);
  });

  it.each([
    ["api.list({ per_page: 100 });", [1]],
    ["api.list({ per_page: PER_PAGE });", []],
    ["api.list({ per_page: 1000 });", []],
  ])("liste coupée à 100 : %s", (src, lines) => {
    expect(truncatedLists(src)).toEqual(lines);
  });

  it("compte les lignes comme wc -l", () => {
    expect(lineCount("a\nb\n")).toBe(2);
    expect(lineCount("")).toBe(0);
  });

  it("sépare les écarts non listés des entrées inutiles", () => {
    expect(againstExceptions(["a", "b"], { b: "Q-001", c: "Q-002" })).toEqual({
      unlisted: ["a"],
      stale: ["c"],
    });
    expect(withoutReason({ a: "Q-001", b: " ", c: { reason: "" } })).toEqual([
      "b",
      "c",
    ]);
  });

  it.each([
    [
      '<ElTable :data="r" @current-change="pick"><ElTableColumn /></ElTable>',
      [1],
    ],
    [
      '<ElTable\n  :data="r"\n  @row-click="(row: Item) => open(row)"\n>\n  <ElTableColumn />\n</ElTable>',
      [1],
    ],
    [
      '<ElTable :row-class-name="({ row }) => row.x" @row-click="open"><ElTableColumn /></ElTable>',
      [1],
    ],
    [
      '<ElTable @row-click="open"><ElTableColumn><RouterLink to="/x" /></ElTableColumn></ElTable>',
      [],
    ],
    [
      '<ElTable @row-click="open"><ElTableColumn><ItemTitle label="A" :to="x" /></ElTableColumn></ElTable>',
      [],
    ],
    [
      '<ElTable @row-click="open"><ElTableColumn><ItemTitle label="A" /></ElTableColumn></ElTable>',
      [1],
    ],
    ["<ElTable highlight-current-row><ElTableColumn /></ElTable>", []],
    [
      '<ElTable :data="r"><ElTableColumn /></ElTable>\n<ElPagination @current-change="go" />',
      [],
    ],
    ['<!-- <ElTable @current-change="pick"></ElTable> -->', []],
  ])("tableau qui choisit une ligne : %s", (src, lines) => {
    expect(rowSelectingTables(src)).toEqual(lines);
  });

  it.each([
    ['<span class="font-mono text-[10px] uppercase">Neuf</span>', [1]],
    [
      '<p\n  class="text-[11px] uppercase"\n>x</p>\n<b class="text-[9.5px]">y</b>',
      [4],
    ],
    ['<i class="pi pi-times text-[10px]" aria-hidden="true"></i>', []],
    ["<span :class=\"ok ? 'text-[10px]' : ''\">x</span>", [1]],
    ['<button @click="n > 1 && go()" class="text-xs">x</button>', []],
  ])("texte sous 11 px : %s", (src, lines) => {
    expect(tinyText(src)).toEqual(lines);
  });

  it("lit les couleurs d'un bloc de variables et calcule un contraste", () => {
    const css = [
      ":root {",
      "  --c-ink: #17202B;",
      "  --s-card: 0 1px 2px rgb(0 0 0 / 0.1);",
      "  --c-dot: #fff;",
      "}",
      "html.dark {",
      "  --c-ink: #e8ecea;",
      "}",
      "@media (x) {",
      "  :root {",
      "    --c-ink: #000000;",
      "  }",
      "}",
    ].join("\n");
    expect(cssColorTokens(css, ":root")).toEqual({
      "--c-ink": "#17202b",
      "--c-dot": "#fff",
    });
    expect(cssColorTokens(css, "html.dark")).toEqual({ "--c-ink": "#e8ecea" });
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21);
    expect(contrastRatio("#fff", "#fff")).toBe(1);
    expect(contrastRatio("#eef0eb", "#17202b")).toBeCloseTo(14.32, 2);
  });

  it("axe relève un bouton sans nom, et laisse passer un bouton nommé", async () => {
    const root = document.createElement("div");
    root.innerHTML =
      '<button type="button"><i class="pi pi-trash"></i></button>';
    document.body.append(root);
    const error = await expectAccessible(root, "détection").then(
      () => null,
      (e: unknown) => e as { actual?: unknown },
    );
    expect(String(error?.actual)).toMatch(/^button-name /);
    root.querySelector("button")!.setAttribute("aria-label", "Supprimer");
    await expectAccessible(root, "détection");
    root.remove();
  });

  it("compare deux JSON sans tenir compte de l'ordre des clés", () => {
    expect(
      sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }),
    ).toBe(true);
    expect(sameJson({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameJson([1, 2], [2, 1])).toBe(false);
  });
});
