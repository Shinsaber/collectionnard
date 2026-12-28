// axe-core dans le navigateur (version 1.0, lot 8) : les tests de montage coupent, faute de mise en page, les règles
// de contraste et de taille ; ici, la page est celle que voit le lecteur, avec ses vraies couleurs.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";

const source = readFileSync(
  createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
  "utf8",
);

interface AxeResult {
  violations: {
    id: string;
    nodes: { target: string[]; html: string; failureSummary?: string }[];
  }[];
}

/** Une violation par règle et par élément, dans la forme des écarts de `mesures.ts`. */
export async function axe(
  page: Page,
  racine?: string,
): Promise<{ cle: string; detail: string }[]> {
  await page.evaluate(source);
  const violations = await page.evaluate(async (sel) => {
    const run = (
      window as unknown as {
        axe: { run: (c: unknown, o: unknown) => Promise<AxeResult> };
      }
    ).axe.run;
    /** Contrôle désactivé d'Element Plus : son contraste est exempté (WCAG 1.4.3), axe ne le voit que sur un `disabled`. */
    const inactif = (n: { target: string[] }) =>
      !!document.querySelector(n.target[0]!)?.closest(".is-disabled");
    // Un dialogue déjà fermé reste dans la page : seul le visible se contrôle.
    const cible = sel
      ? [...document.querySelectorAll<HTMLElement>(sel)].filter(
          (e) => e.getClientRects().length > 0,
        )
      : document;
    const { violations } = await run(cible, {
      resultTypes: ["violations"],
      // Contrôlé seul, l'en-tête d'un dialogue passe pour celui de la page.
      rules: sel ? { "landmark-no-duplicate-banner": { enabled: false } } : {},
    });
    return violations.map((v) => ({
      ...v,
      nodes: v.nodes.filter((n) => v.id !== "color-contrast" || !inactif(n)),
    }));
  }, racine);
  return violations.flatMap((v) =>
    v.nodes.map((n) => ({
      cle: `axe ${v.id} · ${n.target.join(" ")}`,
      detail: `${n.html.slice(0, 160)} ${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 300)}`,
    })),
  );
}
