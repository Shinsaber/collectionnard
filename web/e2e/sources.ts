// Import externe sans réseau (version 1.0, lot 8d) : les réponses des sources sont servies par le navigateur du test,
// l'aperçu est celui des tests de montage (« Rouge », série dérivée de Freaks' Squeele).
import type { Page } from "@playwright/test";
import { COMIC, FREAKS, freaksPlan } from "../tests/fixtures/freaks-plan";
import { prequelError, prequelPlan } from "../tests/fixtures/prequel-plan";

/** Une œuvre trouvée et choisie. */
export async function ouvrirOeuvres(page: Page): Promise<void> {
  await page.route("**/api/v1/external/bd-manga/works?*", (r) =>
    r.fulfill({
      json: [
        {
          id: "Q3086751",
          wikidata_id: "Q3086751",
          label: "Freaks' Squeele",
          description: "série de bande dessinée de Florent Maudoux",
          item_type_id: COMIC,
          start_year: 2008,
          source_url: "https://www.wikidata.org/wiki/Q3086751",
        },
      ],
    }),
  );
  await page.route("**/api/v1/external/bd-manga/editions?*", (r) =>
    r.fulfill({ json: [] }),
  );
  await page
    .getByPlaceholder("Titre de la série, ex. Dragon Ball")
    .fill("freaks squeele");
  await page.keyboard.press("Enter");
  await page.locator('[data-test="work-hits"] input[type="radio"]').check();
}

/** De la page « Sources externes » à l'aperçu à cocher. */
export async function ouvrirApercu(page: Page): Promise<void> {
  await page.route("**/api/v1/external/bd-manga/preview", (r) =>
    r.fulfill({ json: freaksPlan }),
  );
  await ouvrirOeuvres(page);
  await page.getByRole("button", { name: "Aperçu de l'import" }).click();
  await page.locator('[data-test="external-plan"]').waitFor();
}

/** Une simulation refusée : la relation d'un préquel à son cycle, montrée dans le graphe. */
export async function ouvrirErreurs(page: Page): Promise<void> {
  await page.route("**/api/v1/external/bd-manga/preview", (r) =>
    r.fulfill({ json: prequelPlan }),
  );
  await page.route("**/api/v1/external/bd-manga/import?*", (r) =>
    r.fulfill({
      status: 422,
      json: {
        dry_run: true,
        applied: false,
        counts: {
          items: { created: 5, updated: 0, unchanged: 0 },
          relations: { created: 3, updated: 0, unchanged: 0 },
        },
        errors: [prequelError],
        item_ids: Object.fromEntries(
          prequelPlan.nodes.map((n) => [n.key, n.key]),
        ),
      },
    }),
  );
  await ouvrirOeuvres(page);
  await page.getByRole("button", { name: "Aperçu de l'import" }).click();
  await page.getByRole("button", { name: "Simuler" }).click();
  await page.locator('[data-test="external-issues"]').waitFor();
}

/** Une simulation réussie : ce qui sera importé, dans le graphe. */
export async function ouvrirSimulation(page: Page): Promise<void> {
  const nodes = freaksPlan.nodes.map((n) =>
    n.key === FREAKS
      ? { ...n, status: "unchanged", existing_item_id: n.key }
      : n,
  );
  await page.route("**/api/v1/external/bd-manga/preview", (r) =>
    r.fulfill({ json: { ...freaksPlan, nodes } }),
  );
  await page.route("**/api/v1/external/bd-manga/import?*", (r) =>
    r.fulfill({
      json: {
        dry_run: true,
        applied: false,
        counts: {
          items: { created: 4, updated: 0, unchanged: 1 },
          relations: { created: 4, updated: 0, unchanged: 0 },
        },
        errors: [],
        item_ids: Object.fromEntries(nodes.map((n) => [n.key, n.key])),
      },
    }),
  );
  await ouvrirOeuvres(page);
  await page.getByRole("button", { name: "Aperçu de l'import" }).click();
  await page.getByRole("button", { name: "Simuler" }).click();
  await page.locator('[data-test="external-overview"]').waitFor();
}

/** Puis l'œuvre de « Rouge », sur le choix d'une nouvelle œuvre. */
export async function ouvrirOeuvre(page: Page): Promise<void> {
  await ouvrirApercu(page);
  await page.getByRole("button", { name: "Changer… l'œuvre de Rouge" }).click();
  await page.getByRole("radio", { name: "Une nouvelle œuvre" }).check();
  await page.locator('.el-dialog input[id$="-title"]').waitFor();
}

/** Quatorze éditions trouvées, dix cochées : la limite est atteinte (retour du mainteneur du 2026-12-26). */
export async function ouvrirLimite(page: Page): Promise<void> {
  await page.route("**/api/v1/external/bd-manga/editions?*", (r) =>
    r.fulfill({
      json: Array.from({ length: 14 }, (_, i) => ({
        id: `ark:/12148/cb${i}`,
        title: `Dragon Ball, édition ${i + 1}`,
        publishers: ["Glénat"],
        start_year: 1993 + i,
        source_url: `https://catalogue.bnf.fr/ark:/12148/cb${i}`,
      })),
    }),
  );
  await page.locator("section input[type=text]").last().fill("dragon ball");
  await page.keyboard.press("Enter");
  const cases = page.locator('[data-test="edition-hits"] tbody .el-checkbox');
  for (let i = 0; i < 10; i++) await cases.nth(i).click();
  await page.getByText("Limite atteinte").waitFor();
}
