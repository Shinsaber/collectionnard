// Mise en page de quelques pages, dans chaque projet (375 px tactile, 768 px tactile, 1 280 px souris) : règles de
// `mesures.ts`. Les écarts connus sont listés par projet dans `connus.json`, chacun avec son constat ; la liste ne
// fait que fondre (docs/tests.md § 4) : un écart inconnu fait échouer, une entrée devenue inutile aussi.
import { readFileSync } from "node:fs";
import { expect, test, type Page as Onglet } from "@playwright/test";
import { connecter, donnees, session, type Donnees } from "./donnees";
import { mesurer } from "./mesures";
import { axe } from "./axe";
import {
  ouvrirApercu,
  ouvrirErreurs,
  ouvrirSimulation,
  ouvrirLimite,
  ouvrirOeuvre,
  ouvrirOeuvres,
} from "./sources";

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

/** Regroupe la collection par le premier type proposé et ouvre le premier groupe à qui il manque des items. */
async function ouvrirGroupe(onglet: Onglet) {
  await onglet.locator('[data-test="group-by"]').click();
  await onglet
    .getByRole("option", { name: /^Par / })
    .filter({ visible: true })
    .first()
    .click();
  await onglet.locator('[data-test="group-toggle"]').first().click();
  await expect(
    onglet.locator('[data-test="group-missing"]').first(),
  ).toBeVisible();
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
  // Cartes du mobile avec leur menu « ⋮ » : seuls un admin et un contributeur l'ont.
  { nom: "catalogue (admin)", chemin: () => "/items", compte: "admin" },
  { nom: "fiche", chemin: (d) => `/items/${d.itemId}`, compte: "shinsaber" },
  {
    // Un tome possédé du seed, avec son état, son prix et sa date.
    nom: "fiche, dans vos collections",
    chemin: () => "/items/e0000000-0000-0000-0000-000000000109",
    compte: "shinsaber",
    ouvrir: async (onglet) => {
      await onglet.getByRole("tab", { name: /^Dans vos collections/ }).click();
      await expect(
        onglet.getByRole("link", { name: "Mes mangas" }),
      ).toBeVisible();
    },
  },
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
    // Ajout groupé depuis la fiche d'une série (version 1.0, lot 5) : ses saisons, à cocher une à une ou par numéros.
    nom: "ajout groupé",
    chemin: (d) => `/items/${d.itemId}`,
    compte: "shinsaber",
    ouvrir: async (onglet) => {
      await onglet.locator('[data-test="add-parts"]').click();
      const dialogue = onglet.locator(".el-dialog").filter({ visible: true });
      await dialogue
        .getByRole("radio", { name: /Bibliothèque de contrôle/ })
        .check();
      await dialogue.locator('[data-test="batch-next"]').click();
      await expect(
        dialogue.locator('[data-test="batch-item"]').first(),
      ).toBeVisible();
    },
    racine: ".el-dialog",
    rangees: ['.el-dialog [data-test="batch-ranks"] > div'],
  },
  {
    // Fusion d'un doublon : la fiche gardée, les champs en désaccord et ce qui est déplacé (version 1.0, lot 7).
    nom: "fusion d'un doublon",
    chemin: (d) => `/items/${d.itemId}`,
    compte: "admin",
    ouvrir: async (onglet) => {
      await onglet.getByRole("button", { name: /Plus d'actions/ }).click();
      await onglet
        .getByRole("menuitem", { name: "Fusionner un doublon" })
        .click();
      await onglet
        .locator('[data-test="search-result"]')
        .filter({ hasText: "intégrale" })
        .click();
      await onglet.locator('[data-test="merge-next"]').click();
      await onglet.locator('[data-test="merge-effects"]').waitFor();
    },
    racine: ".el-dialog",
  },
  {
    // Sélection de plusieurs lots : cases, et barre d'actions collée au bas de l'écran (version 1.0, lot 5).
    nom: "sélection de lots",
    chemin: (d) => `/collections/${d.collectionId}`,
    compte: "shinsaber",
    ouvrir: async (onglet) => {
      await onglet.locator('[data-test="toolbar-select"]').click();
      await onglet
        .locator(
          '[data-test="select-row"]:visible, [data-test="select-card"]:visible',
        )
        .first()
        .check();
      await expect(
        onglet.locator('[data-test="selection-remove"]'),
      ).toBeEnabled();
    },
    rangees: ['[data-test="collection-toolbar"]', "[data-selection-bar]"],
  },
  {
    // Collection regroupée par parent, un groupe ouvert et ce qui lui manque (version 1.0, lot 6).
    nom: "collection regroupée",
    chemin: (d) => `/collections/${d.groupedCollectionId}`,
    compte: "shinsaber",
    ouvrir: ouvrirGroupe,
    rangees: ['[data-test="collection-toolbar"]'],
  },
  {
    // « Compléter » un groupe : le dialogue part de la collection, à l'étape des items (version 1.0, lot 6).
    nom: "compléter un groupe",
    chemin: (d) => `/collections/${d.groupedCollectionId}`,
    compte: "shinsaber",
    ouvrir: async (onglet) => {
      await ouvrirGroupe(onglet);
      await onglet.locator('[data-test="group-complete"]').first().click();
      await expect(
        onglet
          .locator('.el-dialog [data-test="batch-item"]')
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
    },
    racine: ".el-dialog",
  },
  {
    // Dialogue ouvert depuis la barre collante : enfermé dans son plan, il passait sous la barre d'onglets.
    nom: "déplacement de lots",
    chemin: (d) => `/collections/${d.collectionId}`,
    compte: "shinsaber",
    ouvrir: async (onglet) => {
      await onglet.locator('[data-test="toolbar-select"]').click();
      await onglet
        .locator(
          '[data-test="select-row"]:visible, [data-test="select-card"]:visible',
        )
        .first()
        .check();
      await onglet.locator('[data-test="selection-move"]').click();
      await expect(
        onglet.locator(".el-dialog").filter({ visible: true }),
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
    // Lecture d'un texte (lot M6) : une vraie lecture, dans le navigateur, du bundle servi avec la CSP de production
    // (cœur wasm dans un worker, modèle français), puis le résultat mesuré à chaque largeur.
    nom: "lecture de texte",
    chemin: (d) => `/items/${d.itemId}`,
    compte: "admin",
    ouvrir: async (onglet) => {
      await onglet.locator('[data-test="item-more"]').click();
      await onglet.locator('[data-test="more-edit"]').click();
      await onglet
        .locator('.el-dialog [data-test="text-scan-button"]')
        .filter({ visible: true })
        .first()
        .click();
      const lecture = onglet.locator(".text-scan-dialog");
      await expect(
        lecture.locator('[data-test="text-scan-file"]'),
      ).toBeVisible();
      // Texte imprimé dessiné dans la page, dans la police de l'application (le Chromium de nixpkgs n'en a pas d'autre).
      const png = await onglet.evaluate(async () => {
        const police = "34px 'Schibsted Grotesk Variable'";
        await document.fonts.load(police);
        const toile = document.createElement("canvas");
        toile.width = 900;
        toile.height = 260;
        const g = toile.getContext("2d")!;
        g.fillStyle = "#fbf8f1";
        g.fillRect(0, 0, toile.width, toile.height);
        g.fillStyle = "#222222";
        g.font = police;
        g.fillText("Un professeur de chimie apprend", 60, 110);
        g.fillText("qu'il est atteint d'un cancer.", 60, 165);
        return toile.toDataURL("image/png").replace(/^data:[^,]*,/, "");
      });
      await lecture.locator('[data-test="text-scan-input"]').setInputFiles({
        name: "quatrieme.png",
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      });
      const recadrer = onglet.locator(
        ".image-crop-dialog .el-dialog__footer .el-button--primary",
      );
      await expect(recadrer).toBeEnabled();
      await recadrer.click();
      await expect(lecture.locator('[data-test="text-scan-text"]')).toHaveValue(
        /professeur de chimie apprend qu.il est atteint d.un cancer/,
        { timeout: 40_000 },
      );
    },
    racine: ".text-scan-dialog",
  },
  {
    // Un tome et ses ISBN en étiquettes, l'une refusée (version 1.0, lot 8b).
    nom: "liste de valeurs",
    chemin: () => "/items/e0000000-0000-0000-0000-000000000109",
    compte: "admin",
    ouvrir: async (onglet) => {
      await onglet.locator('[data-test="item-more"]').click();
      await onglet.locator('[data-test="more-edit"]').click();
      const isbn = onglet.locator('.el-dialog [data-field="isbn"]');
      for (const valeur of ["9782723433358", "978"]) {
        await isbn.locator("input").fill(valeur);
        await isbn.locator("input").press("Enter");
      }
      await isbn.locator("input").blur();
      await expect(isbn.locator("li")).toHaveCount(3);
      await expect(isbn.getByRole("alert")).toContainText("3 :");
    },
    racine: ".el-dialog",
  },
  {
    // Réglages d'une liste de valeurs dans l'éditeur de type (version 1.0, lot 8b).
    nom: "champ liste d'un type",
    chemin: () => "/admin/item-types/b0000000-0000-0000-0000-000000000015",
    compte: "admin",
    ouvrir: async (onglet) => {
      await onglet.getByRole("button", { name: /^isbn/ }).click();
      await expect(onglet.locator('[data-test="unique-items"]')).toBeVisible();
    },
  },
  {
    // Édition d'un livre dans deux langues, choisies par leur nom (version 1.0, lot 8c).
    nom: "langues d'une édition",
    chemin: () => "/items/e0000000-0000-0000-0000-000000000203",
    compte: "admin",
    ouvrir: async (onglet) => {
      await onglet.locator('[data-test="item-more"]').click();
      await onglet.locator('[data-test="more-edit"]').click();
      const champ = onglet.locator('.el-dialog [data-field="languages"]');
      await champ.locator(".el-select__wrapper").click();
      await champ.locator("input").fill("angl");
      await onglet
        .getByRole("option", { name: "Anglais", exact: true })
        .click();
      await champ.locator("input").press("Escape");
      await expect(champ).toContainText("Français");
      await expect(champ).toContainText("Anglais");
    },
    racine: ".el-dialog",
  },
  {
    // L'œuvre de chaque édition d'un import, et son univers (version 1.0, lot 8d).
    nom: "aperçu d'un import",
    chemin: () => "/admin/external-import",
    compte: "admin",
    ouvrir: ouvrirApercu,
  },
  {
    // Ce qui bloque l'import, dans la liste et dans le graphe (version 1.1).
    nom: "erreurs d'une simulation",
    chemin: () => "/admin/external-import",
    compte: "admin",
    ouvrir: ouvrirErreurs,
  },
  {
    nom: "simulation réussie",
    chemin: () => "/admin/external-import",
    compte: "admin",
    ouvrir: ouvrirSimulation,
  },
  {
    nom: "œuvres trouvées",
    chemin: () => "/admin/external-import",
    compte: "admin",
    ouvrir: ouvrirOeuvres,
  },
  {
    nom: "éditions, limite atteinte",
    chemin: () => "/admin/external-import",
    compte: "admin",
    ouvrir: ouvrirLimite,
  },
  {
    nom: "œuvre d'une édition importée",
    chemin: () => "/admin/external-import",
    compte: "admin",
    ouvrir: ouvrirOeuvre,
    racine: ".el-dialog",
  },
  {
    nom: "page publique",
    chemin: (d) => `/c/${d.collectionId}`,
    compte: null,
  },
  // Toutes les autres pages (version 1.0, lot 8) : mise en page et règles d'axe-core, sans rien ouvrir.
  ...(
    [
      ["tableau de bord", "/", "shinsaber"],
      ["collections", "/collections", "shinsaber"],
      ["graphe", (d) => `/items/${d.itemId}/graph`, "shinsaber"],
      ["scanner", "/scan", "shinsaber"],
      ["hors ligne", "/offline", "shinsaber"],
      ["prêts et cadeaux", "/loans", "shinsaber"],
      ["cadeaux reçus", "/loans?tab=received", "shinsaber"],
      ["recommandations", "/recommendations", "shinsaber"],
      ["propositions", "/proposals", "shinsaber"],
      ["proposition à relire", (d) => `/proposals/${d.proposalId}`, "admin"],
      ["statistiques", "/stats", "shinsaber"],
      ["profil", "/profile", "shinsaber"],
      ["profil, mes avis", "/profile?tab=reviews", "shinsaber"],
      ["profil, sécurité", "/profile?tab=security", "shinsaber"],
      ["profil, mes données", "/profile?tab=data", "shinsaber"],
      ["profil, invitations", "/profile?tab=invitations", "admin"],
      ["profil public", "/u/shinsaber", null],
      ["connexion", "/login", null],
      ["textes légaux", "/legal/privacy", null],
      ["sources et licences", "/legal/sources", null],
      ["modération", "/moderation", "admin"],
      ["modération, journal", "/moderation?tab=log", "admin"],
      ["fiche, historique", (d) => `/items/${d.itemId}?tab=history`, "admin"],
      ["types", "/admin/item-types", "admin"],
      [
        "éditeur d'un type",
        "/admin/item-types/b0000000-0000-0000-0000-000000000001",
        "admin",
      ],
      ["comptes", "/admin/users", "admin"],
      ["domaines", "/admin/domains", "admin"],
      ["textes à publier", "/admin/legal", "admin"],
      ["images", "/admin/images", "admin"],
      ["import et export", "/admin/import-export", "admin"],
      ["sources externes", "/admin/external-import", "admin"],
    ] as [string, string | ((d: Donnees) => string), Page["compte"]][]
  ).map(([nom, chemin, compte]): Page => ({
    nom,
    chemin: typeof chemin === "string" ? () => chemin : chemin,
    compte,
  })),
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

// Demande du mainteneur du 2026-12-23 : l'en-tête d'un groupe déplié suit le défilement de ses lots.
test.describe("en-tête d'un groupe déplié", () => {
  test.use({ storageState: session("shinsaber") });

  test("reste en haut de l'écran ; le replier ramène au groupe", async ({
    page,
  }) => {
    await connecter(page, "shinsaber");
    await page.goto(`/collections/${donnees().groupedCollectionId}`);
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
    await ouvrirGroupe(page);
    // Écran bas : le groupe de contrôle, court, a de quoi défiler.
    await page.setViewportSize({
      width: page.viewportSize()!.width,
      height: 420,
    });
    const groupe = page.locator('[data-test="group"]').first();
    const bouton = groupe.locator('[data-test="group-toggle"]');
    const mesure = () =>
      groupe.evaluate((g) => {
        const barre = document.querySelector("[data-top-bar]");
        return {
          groupe: g.getBoundingClientRect().top,
          bouton: g
            .querySelector('[data-test="group-toggle"]')!
            .getBoundingClientRect().top,
          libre: barre?.getBoundingClientRect().bottom ?? 0,
        };
      });
    await groupe.evaluate((g) =>
      window.scrollBy({
        top: g.getBoundingClientRect().top + 60,
        behavior: "instant",
      }),
    );
    const colle = await mesure();
    expect(colle.groupe).toBeLessThan(colle.libre - 20);
    expect(Math.abs(colle.bouton - colle.libre)).toBeLessThanOrEqual(1);

    await bouton.click();
    await expect(bouton).toHaveAttribute("aria-expanded", "false");
    const replie = await mesure();
    expect(replie.bouton).toBeGreaterThanOrEqual(replie.libre - 1);
    await expect(bouton).toBeInViewport();
  });
});

// Demande du mainteneur du 2026-12-23 : le bouton « retour » quittait la page et la saisie partait avec elle.
test.describe("retour du navigateur", () => {
  test.use({ storageState: session("admin") });

  test("ferme le dialogue ouvert, après confirmation d'une saisie", async ({
    page,
  }) => {
    const { itemId } = donnees();
    await connecter(page, "admin");
    await page.goto("/items");
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
    await page.locator(`a[href="/items/${itemId}"]:visible`).first().click();
    const fiche = new RegExp(`/items/${itemId}$`);
    await expect(page).toHaveURL(fiche);
    const dialogue = page.locator(".el-dialog").filter({ visible: true });
    const question = page.locator(".el-message-box").filter({ visible: true });
    const modifier = async () => {
      await page.locator('[data-test="item-more"]').click();
      await page.locator('[data-test="more-edit"]').click();
      await expect(dialogue).toBeVisible();
    };

    // Rien de saisi : le retour ferme, et la page reste.
    await modifier();
    await page.evaluate(() => history.back());
    await expect(dialogue).toBeHidden();
    await expect(page).toHaveURL(fiche);

    // Une saisie : la question d'abord ; la refuser garde le texte.
    await modifier();
    const champ = dialogue
      .locator(
        'textarea, input[type="text"]:not([readonly]):not([role="combobox"])',
      )
      .first();
    await champ.fill("Saisie à garder");
    await page.evaluate(() => history.back());
    await expect(question).toBeVisible();
    await expect(page).toHaveURL(fiche);
    await page.evaluate(() => history.back());
    await expect(question).toBeHidden();
    await expect(champ).toHaveValue("Saisie à garder");
    await page.evaluate(() => history.back());
    await question.locator(".el-button--danger").click();
    await expect(dialogue).toBeHidden();
    await expect(page).toHaveURL(fiche);

    // Plus de fenêtre : le retour redevient un retour.
    await page.evaluate(() => history.back());
    await expect(page).toHaveURL(/\/items$/);
  });

  test("première page de l'onglet : le dialogue se ferme sans quitter l'application", async ({
    page,
  }) => {
    const { itemId } = donnees();
    await connecter(page, "admin");
    await page.goto(`/items/${itemId}`);
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
    await page.locator('[data-test="item-more"]').click();
    await page.locator('[data-test="more-edit"]').click();
    const dialogue = page.locator(".el-dialog").filter({ visible: true });
    await expect(dialogue).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => history.state?.back))
      .not.toBeNull();
    await page.evaluate(() => history.back());
    await expect(dialogue).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/items/${itemId}$`));
  });
});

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
      const mesures = await page.evaluate(mesurer, {
        entiers: p.entiers ?? [],
        racine: p.racine,
      });
      // Les règles d'axe-core ne changent pas entre le téléphone et la tablette : une fois au toucher, une à la souris.
      const regles =
        info.project.name === "tablette" ? [] : await axe(page, p.racine);
      const ecarts = [...mesures, ...regles];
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

// Retour du mainteneur, 2026-12-30 : la marge d'Element Plus entre deux boutons décalait les lignes repliées.
test.describe("boutons du relecteur", () => {
  test.use({ storageState: session("admin") });

  test("boutons du relecteur : chaque ligne repliée part du bord, « Refuser » à l'écart", async ({
    page,
  }, info) => {
    await connecter(page, "admin");
    await page.goto(`/proposals/${donnees().proposalId}`);
    const accepter = page.locator('[data-test="proposal-accept"]');
    await expect(accepter).toBeVisible({ timeout: 15_000 });
    const departs = await accepter.evaluate((el) => {
      const rangee = el.parentElement!;
      const bord = rangee.getBoundingClientRect().left;
      const lignes = new Map<number, number>();
      for (const bouton of rangee.querySelectorAll(".el-button")) {
        const { top, left } = bouton.getBoundingClientRect();
        const ligne = Math.round(top);
        const ecart = Math.round(left - bord);
        lignes.set(ligne, Math.min(lignes.get(ligne) ?? ecart, ecart));
      }
      return [...lignes.values()];
    });
    expect(departs).toEqual(departs.map(() => 0));
    // Écran large : « Refuser » se tient à l'écart, au bord droit.
    const reste = await page
      .locator('[data-test="proposal-reject"]')
      .evaluate((el) =>
        Math.round(
          el.parentElement!.getBoundingClientRect().right -
            el.getBoundingClientRect().right,
        ),
      );
    if (info.project.name === "mobile") expect(reste).toBeGreaterThan(0);
    else expect(reste).toBe(0);
  });
});
