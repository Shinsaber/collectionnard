// Captures avant / après d'un changement visuel (décision 5 de l'audit d'ergonomie du 2026-11-14 : bordure des
// champs validée sur images). `CAPTURES=avant npm run e2e:captures`, changer, puis `CAPTURES=apres …` : les images
// vont dans e2e/captures/<étiquette>/ (ignoré par git), une par scène, thème et largeur. Ce projet ne vérifie rien.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, type Page } from "@playwright/test";
import { connecter, donnees, session, type Donnees } from "./donnees";
import {
  ouvrirApercu,
  ouvrirErreurs,
  ouvrirSimulation,
  ouvrirLimite,
  ouvrirOeuvre,
  ouvrirOeuvres,
} from "./sources";

const etiquette = (process.env.CAPTURES ?? "courant").replace(
  /[^\p{L}\p{N}_-]/gu,
  "-",
);
const dossier = fileURLToPath(
  new URL(`captures/${etiquette}/`, import.meta.url),
);

interface Scene {
  nom: string;
  compte: "admin" | "shinsaber";
  chemin: (d: Donnees) => string;
  /** Avant d'ouvrir la page : réponses de l'API à compléter. */
  preparer?: (page: Page) => Promise<void>;
  /** Ouvre un dialogue : la capture prend alors l'écran, pas la page entière. */
  ouvrir?: (page: Page) => Promise<void>;
}

const dialogue = (page: Page) =>
  page.getByRole("dialog").filter({ visible: true }).waitFor();

/** Le seed n'a aucune image (droits) : des couvertures dessinées, données à deux nœuds sur trois d'un graphe. */
async function couvertures(page: Page, tomes = 0) {
  await page.route("**/api/v1/uploads/controle-*", (route) => {
    const n = Number(/controle-(\d+)/.exec(route.request().url())![1]);
    const teinte = (n * 67) % 360;
    return route.fulfill({
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="360"><rect width="240" height="360" fill="hsl(${teinte} 45% 42%)"/><circle cx="${60 + ((n * 37) % 120)}" cy="140" r="70" fill="hsl(${teinte + 40} 60% 68%)"/><rect y="270" width="240" height="90" fill="hsl(${teinte} 45% 24%)"/></svg>`,
    });
  });
  await page.route("**/api/v1/items/*/graph*", async (route) => {
    const response = await route.fetch();
    const graph = await response.json();
    // Une longue série : des copies d'un tome, rattachées à la même édition.
    const lien = graph.edges.find(
      (e: { relation_type: string }) => e.relation_type === "contains_volume",
    );
    const tome = graph.nodes.find(
      (n: { id: string }) => n.id === lien?.target_id,
    );
    for (let n = 3; tome && n <= tomes; n++) {
      const id = `tome-${n}`;
      graph.nodes.push({
        ...tome,
        id,
        attributes: { number: n, title: { fr: `Titre du tome ${n}` } },
      });
      graph.edges.push({ ...lien, target_id: id, attributes: { order: n } });
    }
    [graph.root, ...graph.nodes].forEach((node, n) => {
      if (n % 3 < 2)
        node.attributes.images = {
          default_image: `/api/v1/uploads/controle-${n}`,
        };
    });
    await route.fulfill({ response, json: graph });
  });
}

const SCENES: Scene[] = [
  {
    // Cartes du catalogue et leur menu « ⋮ » sur téléphone, tableau au-delà.
    nom: "catalogue-actions",
    compte: "admin",
    chemin: () => "/items",
    ouvrir: async (page) => {
      const menu = page.locator('[data-test="item-actions"]').first();
      if (await menu.isVisible()) {
        await menu.click();
        await page.getByRole("menuitem").first().waitFor();
      }
    },
  },
  {
    // Relations d'une fiche : titre et type d'un item lié restent groupés au toucher.
    nom: "fiche-relations",
    compte: "admin",
    chemin: (d) => `/items/${d.itemId}`,
    ouvrir: async (page) => {
      await page
        .locator('[data-test="relation-group"]')
        .first()
        .evaluate((groupe) => groupe.scrollIntoView({ block: "center" }));
    },
  },
  {
    nom: "fiche-actions",
    compte: "admin",
    chemin: (d) => `/items/${d.itemId}`,
    ouvrir: async (page) => {
      await page.locator('[data-test="item-more"]').click();
      await page.locator('[data-test="more-delete"]').waitFor();
    },
  },
  {
    // Carte du compte : menu latéral, ou feuille « Plus » sur téléphone.
    nom: "menu-compte",
    compte: "admin",
    chemin: () => "/",
    ouvrir: async (page) => {
      const compte = page.locator('header [aria-haspopup="dialog"]').last();
      if (await compte.isVisible()) {
        await compte.click();
        await dialogue(page);
      }
    },
  },
  {
    // La même feuille, défilée : son titre reste entier.
    nom: "menu-compte-bas",
    compte: "admin",
    chemin: () => "/",
    ouvrir: async (page) => {
      const compte = page.locator('header [aria-haspopup="dialog"]').last();
      if (!(await compte.isVisible())) return;
      await compte.click();
      await dialogue(page);
      await page
        .locator(".app-sheet .el-drawer__body")
        .evaluate((corps) => corps.scrollTo(0, 210));
    },
  },
  {
    // Une édition de 42 tomes, dépliée : le panneau en montre huit, puis tout.
    nom: "graphe-dense",
    compte: "shinsaber",
    chemin: () => "/items/e0000000-0000-0000-0000-000000000103/graph",
    preparer: (page) => couvertures(page, 42),
    ouvrir: async (page) => {
      await page.locator('[data-test="graph-more"]').click();
    },
  },
  {
    // Une série : saisons, épisodes atteints aussi par un coffret.
    nom: "graphe-serie",
    compte: "shinsaber",
    chemin: (d) => `/items/${d.itemId}/graph`,
    preparer: (page) => couvertures(page),
  },
  {
    // Une œuvre au milieu de son univers : des parents à gauche, des éditions et des tomes à droite.
    nom: "graphe-manga",
    compte: "shinsaber",
    chemin: () => "/items/e0000000-0000-0000-0000-000000000103/graph",
    preparer: (page) => couvertures(page),
  },
  { nom: "catalogue", compte: "shinsaber", chemin: () => "/items" },
  { nom: "comptes", compte: "admin", chemin: () => "/admin/users" },
  { nom: "types", compte: "admin", chemin: () => "/admin/item-types" },
  { nom: "moderation", compte: "admin", chemin: () => "/moderation" },
  {
    nom: "sources-externes",
    compte: "admin",
    chemin: () => "/admin/external-import",
  },
  { nom: "accueil", compte: "shinsaber", chemin: () => "/" },
  { nom: "prets", compte: "shinsaber", chemin: () => "/loans" },
  {
    nom: "cadeaux-recus",
    compte: "shinsaber",
    chemin: () => "/loans?tab=received",
  },
  {
    nom: "recommandations",
    compte: "shinsaber",
    chemin: () => "/recommendations",
  },
  {
    nom: "collection",
    compte: "shinsaber",
    chemin: (d) => `/collections/${d.collectionId}`,
  },
  {
    nom: "selection-de-lots",
    compte: "shinsaber",
    chemin: (d) => `/collections/${d.collectionId}`,
    ouvrir: async (page) => {
      await page.locator('[data-test="toolbar-select"]').click();
    },
  },
  {
    nom: "oeuvres-trouvees",
    compte: "admin",
    chemin: () => "/admin/external-import",
    ouvrir: ouvrirOeuvres,
  },
  {
    nom: "proposition-a-relire",
    compte: "admin",
    chemin: (d) => `/proposals/${d.proposalId}`,
  },
  {
    nom: "simulation-reussie",
    compte: "admin",
    chemin: () => "/admin/external-import",
    ouvrir: async (page) => {
      await ouvrirSimulation(page);
      await page
        .locator('[data-test="external-overview"]')
        .evaluate((el) => el.scrollIntoView({ block: "end" }));
    },
  },
  {
    nom: "erreurs-de-simulation",
    compte: "admin",
    chemin: () => "/admin/external-import",
    ouvrir: async (page) => {
      await ouvrirErreurs(page);
      await page.locator('[data-test="issue-show"]').click();
    },
  },
  {
    nom: "editions-limite",
    compte: "admin",
    chemin: () => "/admin/external-import",
    ouvrir: ouvrirLimite,
  },
  {
    // Regroupement par parent, un groupe ouvert (version 1.0, lot 6).
    nom: "collection-regroupee",
    compte: "shinsaber",
    chemin: (d) => `/collections/${d.groupedCollectionId}`,
    ouvrir: async (page) => {
      await page.locator('[data-test="group-by"]').click();
      await page.getByRole("option", { name: /^Par / }).first().click();
      await page.locator('[data-test="group-toggle"]').first().click();
      await page.locator('[data-test="group-missing"]').waitFor();
    },
  },
  {
    nom: "ajouter-un-item",
    compte: "shinsaber",
    chemin: (d) => `/collections/${d.collectionId}`,
    ouvrir: async (page) => {
      await page
        .getByRole("button", { name: "Ajouter un item" })
        .filter({ visible: true })
        .first()
        .click();
      await dialogue(page);
    },
  },
  {
    nom: "ajouter-a-une-collection",
    compte: "shinsaber",
    chemin: (d) => `/items/${d.itemId}`,
    ouvrir: async (page) => {
      await page
        .getByRole("button", { name: /Ajouter à une collection/ })
        .filter({ visible: true })
        .first()
        .click();
      await dialogue(page);
    },
  },
  {
    nom: "modifier-la-fiche",
    compte: "admin",
    chemin: (d) => `/items/${d.itemId}`,
    ouvrir: async (page) => {
      await page.getByRole("button", { name: /Plus d'actions/ }).click();
      await page.getByRole("menuitem", { name: "Modifier la fiche" }).click();
      await dialogue(page);
    },
  },
  {
    // Fusion d'un doublon, étape « Vérifier » (version 1.0, lot 7).
    nom: "fusion-doublon",
    compte: "admin",
    chemin: (d) => `/items/${d.itemId}`,
    ouvrir: async (page) => {
      await page.getByRole("button", { name: /Plus d'actions/ }).click();
      await page
        .getByRole("menuitem", { name: "Fusionner un doublon" })
        .click();
      await page
        .locator('[data-test="search-result"]')
        .filter({ hasText: "intégrale" })
        .click();
      await page.locator('[data-test="merge-next"]').click();
      await page.locator('[data-test="merge-effects"]').waitFor();
    },
  },
  {
    // Recadrage d'une image choisie dans la fiche (boutons du cadre, audit U-024).
    nom: "recadrage",
    compte: "admin",
    chemin: (d) => `/items/${d.itemId}`,
    ouvrir: async (page) => {
      await page.getByRole("button", { name: /Plus d'actions/ }).click();
      await page.getByRole("menuitem", { name: "Modifier la fiche" }).click();
      await dialogue(page);
      const fiche = page.locator(".el-dialog").filter({ visible: true });
      await fiche.locator('[data-test="gallery-crop-toggle"]').click();
      await fiche
        .locator('input[type="file"]:not([capture])')
        .first()
        .setInputFiles({
          name: "affiche.png",
          mimeType: "image/png",
          // Un pixel : le cadre et ses boutons comptent, pas l'image.
          buffer: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            "base64",
          ),
        });
      await page
        .locator('[data-test="crop-frame"] button:not([disabled])')
        .first()
        .waitFor();
      await page.waitForTimeout(400);
    },
  },
  {
    // Un tome et ses ISBN en étiquettes, dont une refusée (version 1.0, lot 8b).
    nom: "liste-de-valeurs",
    compte: "admin",
    chemin: () => "/items/e0000000-0000-0000-0000-000000000109",
    ouvrir: async (page) => {
      await page.locator('[data-test="item-more"]').click();
      await page.locator('[data-test="more-edit"]').click();
      const isbn = page.locator('.el-dialog [data-field="isbn"]');
      for (const valeur of ["9782723433358", "978"]) {
        await isbn.locator("input").fill(valeur);
        await isbn.locator("input").press("Enter");
      }
      await isbn.locator("input").blur();
      await isbn.scrollIntoViewIfNeeded();
    },
  },
  {
    // Édition d'un livre dans deux langues, choisies par leur nom (version 1.0, lot 8c).
    nom: "langues-d-une-edition",
    chemin: () => "/items/e0000000-0000-0000-0000-000000000203",
    compte: "admin",
    ouvrir: async (page) => {
      await page.locator('[data-test="item-more"]').click();
      await page.locator('[data-test="more-edit"]').click();
      const champ = page.locator('.el-dialog [data-field="languages"]');
      await champ.locator(".el-select__wrapper").click();
      await champ.locator("input").fill("angl");
      await page.getByRole("option", { name: "Anglais", exact: true }).click();
      await champ.locator("input").press("Escape");
      await page.waitForTimeout(400);
    },
  },
  {
    // L'œuvre de chaque édition d'un import, et son univers (version 1.0, lot 8d).
    nom: "apercu-d-un-import",
    compte: "admin",
    chemin: () => "/admin/external-import",
    ouvrir: ouvrirApercu,
  },
  {
    nom: "oeuvre-d-une-edition",
    compte: "admin",
    chemin: () => "/admin/external-import",
    ouvrir: ouvrirOeuvre,
  },
  {
    // Réglages d'une liste de valeurs dans l'éditeur de type (version 1.0, lot 8b).
    nom: "champ-liste-d-un-type",
    compte: "admin",
    chemin: () => "/admin/item-types/b0000000-0000-0000-0000-000000000015",
    ouvrir: async (page) => {
      await page.getByRole("button", { name: /^isbn/ }).click();
      await page.locator('[data-test="unique-items"]').scrollIntoViewIfNeeded();
    },
  },
];

const THEMES = { clair: "light", sombre: "dark" } as const;
const LARGEURS = [375, 1280];

test.beforeAll(() => mkdirSync(dossier, { recursive: true }));

for (const scene of SCENES)
  for (const [theme, valeur] of Object.entries(THEMES))
    for (const largeur of LARGEURS)
      test(`${scene.nom} · ${theme} · ${largeur} px`, async ({
        browser,
        baseURL,
      }) => {
        const mobile = largeur < 768;
        const context = await browser.newContext({
          baseURL,
          storageState: session(scene.compte),
          viewport: { width: largeur, height: mobile ? 812 : 900 },
          deviceScaleFactor: 2,
          isMobile: mobile,
          hasTouch: mobile,
          colorScheme: valeur,
          locale: "fr-FR",
          serviceWorkers: "block",
        });
        await context.addInitScript(
          (t) => localStorage.setItem("colec-theme", t),
          valeur,
        );
        const page = await context.newPage();
        await connecter(page, scene.compte);
        await scene.preparer?.(page);
        await page.goto(scene.chemin(donnees()));
        await page.locator("h1").first().waitFor();
        await page.waitForLoadState("networkidle");
        await page.evaluate(() => document.fonts.ready);
        if (scene.ouvrir) await scene.ouvrir(page);
        await page.screenshot({
          path: `${dossier}${scene.nom}-${theme}-${largeur}.png`,
          fullPage: !scene.ouvrir,
          animations: "disabled",
        });
        await context.close();
      });
