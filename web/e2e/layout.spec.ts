// Mise en page de quelques pages, dans chaque projet (375 px tactile, 768 px tactile, 1 280 px souris) : règles de
// `mesures.ts`. Les écarts connus sont listés par projet dans `connus.json`, chacun avec son constat ; la liste ne
// fait que fondre (docs/tests.md § 4) : un écart inconnu fait échouer, une entrée devenue inutile aussi.
import { readFileSync } from "node:fs";
import { expect, test, type Page as Onglet } from "@playwright/test";
import { donnees, session, type Donnees } from "./donnees";
import { mesurer } from "./mesures";

const connus = JSON.parse(
  readFileSync(new URL("connus.json", import.meta.url), "utf8"),
) as Record<string, Record<string, string>>;

/** Image PNG d'un pixel, choisie dans la galerie pour ouvrir le recadrage. */
const AFFICHE =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

interface Page {
  nom: string;
  chemin: (d: Donnees) => string;
  compte: "admin" | "shinsaber" | null;
  /** Textes à lire en entier (règle « tronqué »). */
  entiers?: string[];
  /** Ouvre un dialogue avant la mesure ; seul ce que `racine` contient est alors mesuré. */
  ouvrir?: (onglet: Onglet) => Promise<void>;
  racine?: string;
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
    // Étape « Trouver » de l'ajout d'un item, résultats affichés : cartes radio (U-003).
    nom: "ajout d'un item",
    chemin: (d) => `/collections/${d.collectionId}`,
    compte: "shinsaber",
    ouvrir: async (onglet) => {
      await onglet
        .getByRole("button", { name: "Ajouter un item" })
        .filter({ visible: true })
        .first()
        .click();
      const recherche = onglet.getByPlaceholder("Rechercher…");
      await recherche.fill("le");
      await recherche.press("Enter");
      await expect(
        onglet.locator('[data-test="search-result"]').first(),
      ).toBeVisible();
    },
    racine: ".el-dialog",
  },
  {
    nom: "cadeau reçu",
    chemin: (d) => `/collections/${d.wishlistId}`,
    compte: "shinsaber",
    ouvrir: async (onglet) => {
      await onglet.locator('[data-test="gift-receive"]:visible').click();
      await expect(
        onglet.locator('[data-test="receive-target"]'),
      ).toBeVisible();
    },
    racine: ".el-dialog",
  },
  {
    // Recadrage d'une image choisie dans la fiche : boutons du cadre (U-024), 44 px au toucher.
    nom: "recadrage",
    chemin: (d) => `/items/${d.itemId}`,
    compte: "admin",
    ouvrir: async (onglet) => {
      await onglet.locator('[data-test="item-more"]').click();
      await onglet.locator('[data-test="more-edit"]').click();
      const dialogue = onglet.locator(".el-dialog").filter({ visible: true });
      await dialogue.locator('[data-test="gallery-crop-toggle"]').click();
      await dialogue
        .locator('input[type="file"]:not([capture])')
        .first()
        .setInputFiles({
          name: "affiche.png",
          mimeType: "image/png",
          buffer: Buffer.from(AFFICHE, "base64"),
        });
      await expect(
        onglet.locator('[data-test="crop-frame"] button').first(),
      ).toBeEnabled();
    },
    racine: ".image-crop-dialog",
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

      if (p.ouvrir) {
        await p.ouvrir(page);
        // Fin de l'animation d'ouverture : les boîtes sont à leur place.
        await page.waitForTimeout(400);
      }
      const ecarts = await page.evaluate(mesurer, {
        entiers: p.entiers ?? [],
        racine: p.racine,
      });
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
