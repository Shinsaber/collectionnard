// Mise en page de quatre pages, dans chaque projet (375 px tactile, 768 px tactile, 1 280 px souris) : règles de
// `mesures.ts`. Les écarts connus sont listés par projet dans `connus.json`, chacun avec son constat ; la liste ne
// fait que fondre (docs/tests.md § 4) : un écart inconnu fait échouer, une entrée devenue inutile aussi.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { donnees, session, type Donnees } from "./donnees";
import { mesurer } from "./mesures";

const connus = JSON.parse(
  readFileSync(new URL("connus.json", import.meta.url), "utf8"),
) as Record<string, Record<string, string>>;

interface Page {
  nom: string;
  chemin: (d: Donnees) => string;
  compte: "admin" | "shinsaber" | null;
  /** Textes à lire en entier (règle « tronqué »). */
  entiers?: string[];
}

const PAGES: Page[] = [
  {
    nom: "collection",
    chemin: (d) => `/collections/${d.collectionId}`,
    compte: "shinsaber",
  },
  { nom: "fiche", chemin: (d) => `/items/${d.itemId}`, compte: "shinsaber" },
  {
    nom: "membres",
    chemin: () => "/members",
    compte: "shinsaber",
    entiers: ['[data-test="friend-request-name"]'],
  },
  {
    nom: "page publique",
    chemin: (d) => `/c/${d.collectionId}`,
    compte: null,
  },
];

for (const p of PAGES) {
  test.describe(p.nom, () => {
    if (p.compte) test.use({ storageState: session(p.compte) });

    test(`${p.nom} : défilement, taille des cibles, rien sous une barre fixe ni coupé`, async ({
      page,
    }, info) => {
      await page.goto(p.chemin(donnees()));
      await expect(page.locator("h1").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      // L'émulation tactile doit donner `pointer: coarse` : c'est elle qui fixe le seuil de 44 px.
      expect(
        await page.evaluate(() => matchMedia("(pointer: coarse)").matches),
        "pointer: coarse",
      ).toBe(info.project.name !== "bureau");

      const ecarts = await page.evaluate(mesurer, p.entiers ?? []);
      const prefixe = `${p.nom} · `;
      const attendus = Object.fromEntries(
        Object.entries(connus[info.project.name] ?? {}).filter(([cle]) =>
          cle.startsWith(prefixe),
        ),
      );
      const trouves = new Map(ecarts.map((e) => [prefixe + e.cle, e]));
      expect(
        [...trouves.entries()]
          .filter(([cle]) => !(cle in attendus))
          .map(([cle, e]) => `${cle} (${e.detail})`),
        `écart de mise en page (${info.project.name}) : corriger, ou l'inscrire dans e2e/connus.json avec son constat sur décision du mainteneur`,
      ).toEqual([]);
      expect(
        Object.keys(attendus).filter((cle) => !trouves.has(cle)),
        `entrée inutile de e2e/connus.json (« ${info.project.name} ») : l'écart a disparu, retirer l'entrée`,
      ).toEqual([]);
    });
  });
}
