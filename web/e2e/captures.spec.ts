// Captures avant / après d'un changement visuel (décision 5 de l'audit d'ergonomie du 2026-11-14 : bordure des
// champs validée sur images). `CAPTURES=avant npm run e2e:captures`, changer, puis `CAPTURES=apres …` : les images
// vont dans e2e/captures/<étiquette>/ (ignoré par git), une par scène, thème et largeur. Ce projet ne vérifie rien.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, type Page } from "@playwright/test";
import { donnees, session, type Donnees } from "./donnees";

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
  /** Ouvre un dialogue : la capture prend alors l'écran, pas la page entière. */
  ouvrir?: (page: Page) => Promise<void>;
}

const dialogue = (page: Page) =>
  page.getByRole("dialog").filter({ visible: true }).waitFor();

const SCENES: Scene[] = [
  { nom: "catalogue", compte: "shinsaber", chemin: () => "/items" },
  {
    nom: "collection",
    compte: "shinsaber",
    chemin: (d) => `/collections/${d.collectionId}`,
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
