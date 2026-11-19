// Contrôle d'accessibilité automatique des tests de montage (axe-core ; décision 2 de l'audit d'ergonomie du
// 2026-11-14, docs/tests.md § 4). jsdom ne calcule ni mise en page ni couleur rendue : les règles qui en dépendent
// sont coupées ; le garde des contrastes (G10) et les contrôles de Playwright (web/e2e) les remplacent.
import axe from "axe-core";
import { expect } from "vitest";
import knownJson from "./a11y-known.json";

/** Violations connues par sujet (`nom du test` → `règle axe` → constat) : la liste ne fait que fondre. */
const known = knownJson as Record<string, Record<string, string>>;

/** Règles qui mesurent ce que jsdom ne calcule pas (contraste, taille, défilement), ou qui jugent la page entière. */
const OFF = [
  "color-contrast",
  "color-contrast-enhanced",
  "target-size",
  "scrollable-region-focusable",
  "region",
] as const;

/**
 * Lance axe sur un élément monté (ou sur `document.body` pour un contenu téléporté : dialogue, popover) et compare
 * ses violations à celles que `tests/a11y-known.json` connaît pour `subject`. Une violation inconnue fait échouer le
 * test ; une violation connue disparue aussi (retirer l'entrée).
 */
export async function expectAccessible(
  root: Element | { element: Element },
  subject: string,
): Promise<void> {
  const el = "element" in root ? root.element : root;
  const results = await axe.run(el, {
    resultTypes: ["violations"],
    rules: Object.fromEntries(OFF.map((id) => [id, { enabled: false }])),
  });
  const listed = known[subject] ?? {};
  const found = new Map(results.violations.map((v) => [v.id, v]));
  const unlisted = [...found.values()]
    .filter((v) => !(v.id in listed))
    .map(
      (v) =>
        `${v.id} (${v.help}) : ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(" "))
          .join(" | ")}`,
    );
  expect(unlisted, `axe — ${subject} : violation d'accessibilité`).toEqual([]);
  expect(
    Object.keys(listed).filter((id) => !found.has(id)),
    `axe — entrée inutile de tests/a11y-known.json (« ${subject} ») : la violation a disparu, retirer l'entrée`,
  ).toEqual([]);
  expect(
    Object.entries(listed)
      .filter(([, why]) => !why.trim())
      .map(([id]) => id),
    `axe — entrée de tests/a11y-known.json (« ${subject} ») sans constat`,
  ).toEqual([]);
}
