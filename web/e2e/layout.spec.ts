// Mise en page de quelques pages, dans chaque projet (375 px tactile, 768 px tactile, 1 280 px souris) : règles de
// `mesures.ts`. Les écarts connus sont listés par projet dans `connus.json`, chacun avec son constat ; la liste ne
// fait que fondre (docs/tests.md § 4) : un écart inconnu fait échouer, une entrée devenue inutile aussi.
import { readFileSync } from "node:fs";
import { expect, test, type Page as Onglet } from "@playwright/test";
import { connecter, donnees, session, type Donnees } from "./donnees";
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
  /** Rangées où champs, sélecteurs et boutons voisins ont la même hauteur (retour du mainteneur, 2026-11-18). */
  rangees?: string[];
}

const PAGES: Page[] = [
  {
    nom: "collection",
    chemin: (d) => `/collections/${d.collectionId}`,
    compte: "shinsaber",
    rangees: ['[data-test="collection-toolbar"]'],
  },
  {
    // Recherche, scanner et tri en grande taille : une seule hauteur (retour du mainteneur, 2026-11-18).
    nom: "catalogue",
    chemin: () => "/items",
    compte: "shinsaber",
    rangees: ['[data-test="items-search-bar"]'],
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
    rangees: ['.el-dialog [data-test="search-row"]'],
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
  // Accueil des visiteurs (Phase 8, lot 6).
  { nom: "accueil", chemin: () => "/welcome", compte: null },
  // Formulaire ouvert à tout visiteur (Phase 8, lot 4).
  {
    nom: "signalement",
    chemin: (d) => `/report?url=/c/${d.collectionId}`,
    compte: null,
  },
  // Exposé des motifs d'un masquage et sa contestation (Phase 8, lot 4b).
  {
    nom: "décision",
    chemin: (d) => `/decision/review/${d.hiddenReviewId}`,
    compte: "shinsaber",
  },
];

for (const p of PAGES) {
  test.describe(p.nom, () => {
    if (p.compte) test.use({ storageState: session(p.compte) });

    test(`${p.nom} : défilement, taille des cibles, rien sous une barre fixe ni coupé`, async ({
      page,
    }, info) => {
      if (p.compte) await connecter(page, p.compte);
      await page.goto(p.chemin(donnees()));
      // Deux navigateurs se partagent la pile : la première page d'un projet peut attendre ses données plus de 5 s.
      await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
      // Une session refusée mènerait à /login, qui a aussi son h1 : la scène mesurerait la mauvaise page.
      if (p.compte) await expect(page).not.toHaveURL(/\/login/);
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
      // Champs, sélecteurs et boutons d'une même rangée : une seule hauteur (Element Plus fixe celle du sélecteur).
      for (const rangee of p.rangees ?? []) {
        const hauteurs = await page
          .locator(rangee)
          .first()
          .evaluate((el) =>
            [
              ...el.querySelectorAll(
                ".el-input__wrapper, .el-select__wrapper, .el-button",
              ),
            ]
              .filter((e) => (e as HTMLElement).offsetParent !== null)
              .map((e) => Math.round(e.getBoundingClientRect().height)),
          );
        expect(hauteurs.length, `${rangee} : rien à mesurer`).toBeGreaterThan(
          1,
        );
        expect(
          new Set(hauteurs).size,
          `${rangee} : hauteurs ${hauteurs.join(", ")} px (${info.project.name})`,
        ).toBe(1);
      }
    });
  });
}
