import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { useAuthStore } from "@/stores/auth";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import type { Router } from "vue-router";
import { useLang } from "@/composables/useLang";
import type {
  ExternalEditionHit,
  ExternalImportReport,
  ExternalWorkHit,
} from "@/api/types";
import { testRouter } from "../../../tests/router";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { dragonBallPlan, MANGA } from "../../../tests/fixtures/external-plan";
import {
  freaksPlan,
  ROUGE,
  ROUGE_EDITION,
} from "../../../tests/fixtures/freaks-plan";
import {
  prequelError,
  prequelPlan,
  SAGA,
} from "../../../tests/fixtures/prequel-plan";
import ExternalConnectorPicker from "@/components/external/ExternalConnectorPicker.vue";
import ExternalIssues from "@/components/external/ExternalIssues.vue";
import ExternalPlanView from "@/components/external/ExternalPlanView.vue";
import BatchAddDialog from "@/components/collection/BatchAddDialog.vue";
import ExternalImportView from "./ExternalImportView.vue";

const api = vi.hoisted(() => ({
  connectors: vi.fn(async () => [
    {
      id: "bd-manga",
      domain: "books",
      editions_by_work: false,
      edition_code: "isbn",
    },
  ]),
  searchWorks: vi.fn(),
  searchEditions: vi.fn(),
  preview: vi.fn(),
  importSelection: vi.fn(),
}));
const page = <T>(data: T[]) => ({
  data,
  total: data.length,
  page: 1,
  per_page: 100,
  total_pages: 1,
});
/** Routeur en mémoire : les étapes sont dans son historique. La page y arrive depuis le catalogue. */
let router: Router;
async function openPage() {
  router = testRouter();
  await router.push("/items");
  await router.push("/admin/external-import");
}
vi.mock("@/api/client", () => ({
  externalApi: api,
  extractApiError: () => ({ message: "" }),
  itemTypeApi: {
    list: async () =>
      page(
        fixtures
          .filter((f) => f.id.startsWith("b"))
          .map((f) => ({
            id: f.id,
            name: f.name,
            attributes_schema: f.schema,
          })),
      ),
  },
  relationTypeApi: {
    list: async () =>
      page(
        fixtures
          .filter((f) => f.id.startsWith("c"))
          .map((f) => ({
            id: f.id,
            name: f.name,
            attributes_schema: f.schema,
          })),
      ),
  },
  collectionTypeApi: { list: async () => page([]) },
}));
const confirm = vi.hoisted(() => vi.fn(async (_: object) => true));
vi.mock("@/composables/useConfirmDialog", () => ({
  useConfirmDialog: () => ({ confirm }),
}));

const work: ExternalWorkHit = {
  id: "Q15051307",
  wikidata_id: "Q15051307",
  label: "Dragon Ball",
  description: "série de manga",
  item_type_id: MANGA,
  start_year: 1984,
  source_url: "https://www.wikidata.org/wiki/Q15051307",
};
const edition: ExternalEditionHit = {
  id: "ark:/12148/cb343384394",
  bnf_ark: "ark:/12148/cb343384394",
  title: "Dragon Ball",
  publishers: ["Glénat"],
  start_year: 1993,
  source_url: "https://catalogue.bnf.fr/ark:/12148/cb343384394",
};

function report(dryRun: boolean): ExternalImportReport {
  return {
    dry_run: dryRun,
    applied: !dryRun,
    counts: {
      items: { created: 4, updated: 1, unchanged: 1 },
      relations: { created: 2, updated: 0, unchanged: 0 },
    },
    errors: [],
    item_ids: { "wikidata:Q15051307": "e0000000-0000-0000-0000-000000000900" },
  };
}

function button(w: ReturnType<typeof mount>, text: string) {
  const b = w.findAll("button").find((x) => x.text().includes(text));
  if (!b) throw new Error(`no button « ${text} »`);
  return b;
}

describe("ExternalImportView", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    useAuthStore().user = {
      id: "a1",
      username: "admin",
      email: "",
      role: "admin",
      created_at: "",
      updated_at: "",
    };
    Object.values(api).forEach((m) => m.mockReset());
    await openPage();
    await useLang().setLang("fr");
    await nextTick();
  });

  // Une sélection se perdait sans prévenir en quittant la page (lot « saisies gardées », version 1.0).
  it("une sélection en cours demande avant de quitter, plus après l'import", async () => {
    api.searchWorks.mockResolvedValue([work]);
    api.searchEditions.mockResolvedValue([edition]);
    api.preview.mockResolvedValue(dragonBallPlan);
    api.importSelection.mockImplementation(
      async (_connector: string, _req: unknown, dryRun: boolean) =>
        report(dryRun),
    );
    const w = mount(ExternalImportView, {
      global: {
        plugins: [ElementPlus, router],
        stubs: { RouterLink: true, BatchAddDialog: true },
      },
    });
    await flushPromises();
    /** Quitte la page ; `true` si rien ne l'a retenue. */
    const go = async () => {
      await router.push("/items");
      return router.currentRoute.value.path === "/items";
    };
    expect(await go()).toBe(true); // rien de choisi : rien à perdre
    await router.push("/admin/external-import");

    await w.findAll("input")[0]!.setValue("dragon ball");
    await w.findAll("form")[0]!.trigger("submit");
    await flushPromises();
    await w
      .get('[data-test="work-hits"] tbody tr input[type="radio"]')
      .setValue();
    await flushPromises();
    confirm.mockClear();
    confirm.mockResolvedValueOnce(false);
    expect(await go()).toBe(false);
    expect(confirm).toHaveBeenCalledOnce();

    await w
      .find('[data-test="edition-hits"] input[type="checkbox"]')
      .setValue(true);
    for (const name of ["Aperçu", "Simuler", "Importer"]) {
      await button(w, name).trigger("click");
      await flushPromises();
    }
    confirm.mockClear();
    expect(await go()).toBe(true); // importé : plus rien à perdre
    expect(confirm).not.toHaveBeenCalled();
    w.unmount();
  });

  // Audit Q-055 : la source changée pendant l'aperçu, celui-ci s'affichait sous les textes de l'autre.
  it("la source ne change pas pendant qu'un aperçu se calcule", async () => {
    const source = { domain: "books", editions_by_work: false };
    api.connectors.mockResolvedValue([
      { ...source, id: "bd-manga", edition_code: "isbn" },
      { ...source, id: "novels", edition_code: "isbn" },
    ]);
    api.searchWorks.mockResolvedValue([work]);
    api.searchEditions.mockResolvedValue([edition]);
    let answer = (_: object) => {};
    api.preview.mockReturnValue(new Promise((r) => (answer = r)));
    const w = mount(ExternalImportView, {
      global: { plugins: [ElementPlus, router], stubs: { RouterLink: true } },
    });
    await flushPromises();
    const picker = w.getComponent(ExternalConnectorPicker);
    await w.get("form input").setValue("dragon ball");
    await w.findAll("form")[0]!.trigger("submit");
    await flushPromises();
    await w.get('[data-test="work-hits"] input[type="radio"]').setValue();
    await flushPromises();
    expect(picker.get("fieldset").attributes("disabled")).toBeUndefined();
    await button(w, "Aperçu").trigger("click");
    expect(picker.get("fieldset").attributes("disabled")).toBeDefined();
    answer(dragonBallPlan);
    await flushPromises();
    expect(picker.get("fieldset").attributes("disabled")).toBeUndefined();
    w.unmount();
  });

  it("recherche, aperçu, simulation puis import de la sélection", async () => {
    api.searchWorks.mockResolvedValue([work]);
    api.searchEditions.mockResolvedValue([edition]);
    api.preview.mockResolvedValue(dragonBallPlan);
    api.importSelection.mockImplementation(
      async (_connector: string, _req: unknown, dryRun: boolean) =>
        report(dryRun),
    );
    const w = mount(ExternalImportView, {
      global: {
        plugins: [ElementPlus, router],
        stubs: { RouterLink: true, BatchAddDialog: true },
      },
    });
    await flushPromises();
    expect(button(w, "Aperçu").attributes("disabled")).toBeDefined();

    // 1. Œuvre : recherche puis choix de la ligne ; la recherche d'éditions suit.
    await w.findAll("input")[0]!.setValue("dragon ball");
    await w.findAll("form")[0]!.trigger("submit");
    await flushPromises();
    expect(api.searchWorks).toHaveBeenCalledWith("bd-manga", "dragon ball");
    const workRow = w.find('[data-test="work-hits"] tbody tr');
    expect(workRow.text()).toContain("Manga"); // titre du type (x-title)
    await workRow.get('input[type="radio"]').setValue();
    await flushPromises();
    expect(w.find('[data-test="chosen-work"]').text()).toContain("Dragon Ball");
    expect(api.searchEditions).toHaveBeenCalledWith("bd-manga", {
      q: "Dragon Ball",
    });

    // Édition cochée, puis aperçu.
    await w
      .find('[data-test="edition-hits"] input[type="checkbox"]')
      .setValue(true);
    expect(w.find('[data-test="chosen-editions"]').text()).toContain("Glénat");
    await button(w, "Aperçu").trigger("click");
    await flushPromises();
    expect(api.preview).toHaveBeenCalledWith("bd-manga", {
      work: "Q15051307",
      editions: ["ark:/12148/cb343384394"],
    });

    // 2. Sélection : libellés x-label, rôles traduits, états, notice au même numéro décochée.
    const plan = w.find('[data-test="external-plan"]').text();
    expect(plan).toContain("Akira Toriyama");
    expect(plan).toContain("Auteur, Dessin");
    expect(plan).toContain("Édition : Dragon Ball");
    expect(plan).toContain("1. Sangoku");
    expect(plan).toContain("Même numéro");
    expect(plan).toContain("À compléter");
    expect(plan).toContain("Licence Ouverte");
    expect(w.find('[data-test="plan-count"]').text()).toContain(
      "Sélection : 6 / 7 (dont 5 à écrire)",
    );

    // Décocher tous les tomes, puis simuler.
    await button(w, "Tout décocher").trigger("click");
    await button(w, "Simuler").trigger("click");
    await flushPromises();
    const [connector, req, dryRun] = api.importSelection.mock.calls[0]!;
    expect(connector).toBe("bd-manga");
    expect(dryRun).toBe(true);
    expect([...req.selected].sort()).toEqual([
      "bnf:cb343384394",
      "publisher:glénat",
      "wikidata:Q15051307",
      "wikidata:Q208582",
    ]);
    expect(w.find('[data-test="import-report"]').text()).toContain(
      "Résultat de la simulation",
    );
    // Rien ne bloque : le graphe dit ce qui sera importé, jusqu'à l'import.
    expect(w.find('[data-test="external-overview"]').exists()).toBe(true);

    // 3. Import (confirmation acceptée) puis lien vers l'œuvre.
    await button(w, "Importer").trigger("click");
    await flushPromises();
    expect(api.importSelection.mock.calls[1]![2]).toBe(false);
    expect(w.find('[data-test="import-report"]').text()).toContain(
      "Résultat de l'import",
    );
    expect(w.find('[data-test="external-overview"]').exists()).toBe(false);
    expect(w.html()).toContain("/items/e0000000-0000-0000-0000-000000000900");
    // Les items écrits s'ajoutent d'un coup à une collection (version 1.0, lot 5).
    await w.get('[data-test="external-collect"]').trigger("click");
    const batch = w.findComponent(BatchAddDialog);
    expect(batch.props("visible")).toBe(true);
    expect(batch.props("preselect")).toBe(false);
    expect(batch.props("candidates")).toEqual([
      {
        id: "e0000000-0000-0000-0000-000000000900",
        typeId: MANGA,
        label: "Dragon Ball",
        rank: [],
        place: "e0000000-0000-0000-0000-000000000900",
      },
    ]);
    // Les 4 étapes passent au vert.
    expect(
      w.findAll('[data-test="steps"] .el-step__head.is-success'),
    ).toHaveLength(4);
  });

  it("« Retour » depuis la sélection retrouve les résultats, sans relancer la recherche", async () => {
    api.searchWorks.mockResolvedValue([work]);
    api.searchEditions.mockResolvedValue([edition]);
    api.preview.mockResolvedValue(dragonBallPlan);
    const w = mount(ExternalImportView, {
      global: { plugins: [ElementPlus, router], stubs: { RouterLink: true } },
      attachTo: document.body,
    });
    await flushPromises();
    await w.findAll("input")[0]!.setValue("dragon ball");
    await w.findAll("form")[0]!.trigger("submit");
    await flushPromises();
    await w.get('[data-test="work-hits"] input[type="radio"]').setValue();
    await flushPromises();
    await button(w, "Aperçu").trigger("click");
    await flushPromises();
    expect(w.find('[data-test="external-plan"]').exists()).toBe(true);
    // Audit U-061 : le bouton grisé puis masqué perdait le focus ; le titre de la nouvelle étape le reçoit.
    expect(document.activeElement?.textContent).toContain(
      "Étape 2 / 4 · Sélection",
    );
    expect(document.activeElement?.tagName).toBe("H2");

    await button(w, "Retour").trigger("click");
    await flushPromises();
    expect(w.find('[data-test="external-plan"]').exists()).toBe(false);
    expect(w.findAll('[data-test="work-hits"] tbody tr')).toHaveLength(1);
    expect(w.findAll('[data-test="edition-hits"] tbody tr')).toHaveLength(1);
    expect((w.findAll("input")[0]!.element as HTMLInputElement).value).toBe(
      "dragon ball",
    );
    expect(api.searchWorks).toHaveBeenCalledTimes(1);
    expect(api.searchEditions).toHaveBeenCalledTimes(1);
    w.unmount();
  });

  // Retour du mainteneur du 2026-12-30 : « retour » du navigateur quittait la page au lieu de revenir d'une étape.
  it("« retour » du navigateur revient à l'étape précédente, sélection gardée", async () => {
    api.searchWorks.mockResolvedValue([work]);
    api.searchEditions.mockResolvedValue([edition]);
    api.preview.mockResolvedValue(dragonBallPlan);
    api.importSelection.mockImplementation(
      async (_connector: string, _req: unknown, dryRun: boolean) =>
        report(dryRun),
    );
    confirm.mockClear();
    const w = mount(ExternalImportView, {
      global: {
        plugins: [ElementPlus, router],
        stubs: { RouterLink: true, BatchAddDialog: true },
      },
    });
    await flushPromises();
    const step = () =>
      /Étape \d/.exec(w.get('[data-test="step-title"]').text());
    const back = async () => {
      router.back();
      await flushPromises();
      return router.currentRoute.value.path;
    };
    await w.findAll("input")[0]!.setValue("dragon ball");
    await w.findAll("form")[0]!.trigger("submit");
    await flushPromises();
    await w.get('[data-test="work-hits"] input[type="radio"]').setValue();
    await flushPromises();
    await button(w, "Aperçu").trigger("click");
    await flushPromises();
    await button(w, "Tout décocher").trigger("click");
    await button(w, "Simuler").trigger("click");
    await flushPromises();
    expect(step()?.[0]).toBe("Étape 3");

    expect(await back()).toBe("/admin/external-import");
    expect(step()?.[0]).toBe("Étape 2");
    expect(w.get('[data-test="plan-count"]').text()).toContain("4 / 7");
    expect(await back()).toBe("/admin/external-import");
    expect(step()?.[0]).toBe("Étape 1");
    expect(w.findAll('[data-test="work-hits"] tbody tr')).toHaveLength(1);
    expect(confirm).not.toHaveBeenCalled(); // rien n'est perdu : rien à demander

    // « Suivant » du navigateur retrouve l'aperçu ; un choix changé depuis rend la simulation caduque.
    router.forward();
    await flushPromises();
    expect(step()?.[0]).toBe("Étape 2");
    await button(w, "Tout cocher").trigger("click");
    router.forward();
    await flushPromises();
    expect(step()?.[0]).toBe("Étape 2");
    w.unmount();
  });

  it("« retour » après l'import repart d'une recherche neuve", async () => {
    api.searchWorks.mockResolvedValue([work]);
    api.searchEditions.mockResolvedValue([]);
    api.preview.mockResolvedValue(dragonBallPlan);
    api.importSelection.mockImplementation(
      async (_connector: string, _req: unknown, dryRun: boolean) =>
        report(dryRun),
    );
    const w = mount(ExternalImportView, {
      global: {
        plugins: [ElementPlus, router],
        stubs: { RouterLink: true, BatchAddDialog: true },
      },
    });
    await flushPromises();
    await w.findAll("input")[0]!.setValue("dragon ball");
    await w.findAll("form")[0]!.trigger("submit");
    await flushPromises();
    await w.get('[data-test="work-hits"] input[type="radio"]').setValue();
    await flushPromises();
    for (const name of ["Aperçu", "Simuler", "Importer"]) {
      await button(w, name).trigger("click");
      await flushPromises();
    }
    expect(w.get('[data-test="step-title"]').text()).toContain("Étape 4");
    router.back();
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/admin/external-import");
    expect(w.get('[data-test="step-title"]').text()).toContain("Étape 1");
    expect(w.find('[data-test="work-hits"]').exists()).toBe(false);
    w.unmount();
  });

  it("par ISBN : affiche le tome trouvé dans son édition", async () => {
    api.searchEditions.mockResolvedValue([
      {
        ...edition,
        existing_item_id: "e0000000-0000-0000-0000-000000000108",
        matched_volume: {
          bnf_ark: "ark:/12148/cb356004006",
          number: 1,
          title: "Sangoku",
        },
      },
    ]);
    const w = mount(ExternalImportView, {
      global: { plugins: [ElementPlus, router], stubs: { RouterLink: true } },
    });
    await flushPromises();
    const form = w.findAll("form")[1]!;
    await form.findAll('input[type="radio"]')[1]!.setValue(true);
    await form.find('input[type="text"]').setValue("978-2-87695-205-8");
    await form.trigger("submit");
    await flushPromises();
    expect(api.searchEditions).toHaveBeenCalledWith("bd-manga", {
      isbn: "978-2-87695-205-8",
    });
    const hits = w.find('[data-test="edition-hits"]').text();
    expect(hits).toContain("Tome 1 : Sangoku");
    expect(hits).toContain("Déjà en base");
  });

  it("musique : textes du connecteur et recherche par code-barres", async () => {
    api.connectors.mockResolvedValue([
      {
        id: "bd-manga",
        domain: "books",
        editions_by_work: false,
        edition_code: "isbn",
      },
      {
        id: "music",
        domain: "music",
        editions_by_work: true,
        edition_code: "barcode",
      },
    ]);
    api.searchEditions.mockResolvedValue([
      {
        id: "541a0976-ca45-3c0f-89e5-26bc376f58d1",
        title: "OK Computer",
        publishers: ["Parlophone"],
        artist: "Radiohead",
        format: '2×12" Vinyl',
        country: "GB",
        catalog_number: "NODATA 02",
        barcode: "724385522918",
        start_year: 1997,
        source_url:
          "https://musicbrainz.org/release/541a0976-ca45-3c0f-89e5-26bc376f58d1",
      },
    ]);
    const w = mount(ExternalImportView, {
      global: { plugins: [ElementPlus, router], stubs: { RouterLink: true } },
    });
    await flushPromises();
    await w.get('input[type="radio"][value="music"]').setValue();
    await flushPromises();
    expect(w.text()).toContain("Album (MusicBrainz)");
    const form = w.findAll("form")[1]!;
    expect(form.text()).toContain("Par code-barres");
    await form.findAll('input[type="radio"]')[1]!.setValue(true);
    await form.find('input[type="text"]').setValue("724385522918");
    await form.trigger("submit");
    await flushPromises();
    expect(api.searchEditions).toHaveBeenCalledWith("music", {
      barcode: "724385522918",
    });
    const hits = w.find('[data-test="edition-hits"]').text();
    expect(hits).toContain(
      'Radiohead · 2×12" Vinyl · GB · NODATA 02 · 724385522918',
    );
    expect(hits).toContain("Parlophone");
  });

  // Audit U-027 : sans la liste des connecteurs, la page n'offrait plus que les BD et mangas, sans le dire.
  it("des sources qui ne se chargent pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.connectors.mockRejectedValueOnce(new Error("réseau"));
    const w = mount(ExternalImportView, {
      global: { plugins: [ElementPlus, router] },
      attachTo: document.body,
    });
    await flushPromises();
    expect(w.findComponent({ name: "ExternalWorkSearch" }).isVisible()).toBe(
      false,
    );
    await expectLoadErrorThenRetry(w.element, "Aucune source");
    expect(w.findComponent({ name: "ExternalWorkSearch" }).isVisible()).toBe(
      true,
    );
    w.unmount();
  });
});

describe("ExternalImportView — corrections avant la simulation", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    useAuthStore().user = {
      id: "a1",
      username: "admin",
      email: "",
      role: "admin",
      created_at: "",
      updated_at: "",
    };
    Object.values(api).forEach((m) => m.mockReset());
    await openPage();
    await useLang().setLang("fr");
    await nextTick();
  });

  it("corrige un tome, le coche et envoie la correction", async () => {
    api.searchWorks.mockResolvedValue([work]);
    api.searchEditions.mockResolvedValue([]);
    api.preview.mockResolvedValue(dragonBallPlan);
    api.importSelection.mockResolvedValue(report(true));
    const w = mount(ExternalImportView, {
      global: {
        plugins: [ElementPlus, router],
        stubs: {
          RouterLink: true,
          // ElDialog se téléporte dans <body> : rendu en place pour le test.
          ElDialog: { template: '<div><slot /><slot name="footer" /></div>' },
        },
      },
    });
    await flushPromises();
    await w.findAll("input")[0]!.setValue("dragon ball");
    await w.findAll("form")[0]!.trigger("submit");
    await flushPromises();
    await w.get('[data-test="work-hits"] input[type="radio"]').setValue();
    await flushPromises();
    await button(w, "Aperçu").trigger("click");
    await flushPromises();

    // Le dernier tome (même numéro, décoché) : numéro corrigé de 2 à 3.
    const edits = w.findAll('[data-test="edit-node"]');
    expect(edits).toHaveLength(7);
    await edits[6]!.trigger("click");
    await flushPromises();
    const numberLabel = w
      .findAll("label")
      .find((l) => l.text().startsWith("Numéro"))!;
    const input = w.find(`#${numberLabel.attributes("for")}`);
    await input.setValue("3");
    await input.trigger("change");
    await button(w, "Appliquer").trigger("click");
    await flushPromises();

    expect(w.find('[data-test="external-plan"]').text()).toContain("Corrigé");
    expect(w.find('[data-test="external-plan"]').text()).toContain(
      "3. Dragon Ball",
    );
    expect(w.find('[data-test="plan-count"]').text()).toContain(
      "Sélection : 7 / 7 (dont 6 à écrire)",
    );

    await button(w, "Simuler").trigger("click");
    await flushPromises();
    const [, req] = api.importSelection.mock.calls[0]!;
    expect(req.selected).toContain("bnf:cb43462118n");
    expect(req.overrides).toEqual({
      "bnf:cb43462118n": { number: 3, title: { fr: "Dragon Ball" } },
    });
  });

  // Version 1.0, lot 8d : une série dérivée n'est pas une édition de la série choisie.
  it("refait l'aperçu quand l'œuvre d'une édition change, et garde la sélection", async () => {
    api.searchWorks.mockResolvedValue([work]);
    api.searchEditions.mockResolvedValue([
      { ...edition, id: "ark:/12148/cb43537633p", title: "Rouge" },
    ]);
    const without = {
      ...freaksPlan,
      nodes: freaksPlan.nodes.filter((n) => n.key !== ROUGE),
    };
    api.preview.mockResolvedValue(without);
    const w = mount(ExternalImportView, {
      global: {
        plugins: [ElementPlus, router],
        stubs: { RouterLink: true, BatchAddDialog: true },
      },
    });
    await flushPromises();
    await w.findAll("input")[0]!.setValue("freaks squeele");
    await w.findAll("form")[0]!.trigger("submit");
    await flushPromises();
    await w.get('[data-test="work-hits"] input[type="radio"]').setValue();
    await flushPromises();
    await w
      .get('[data-test="edition-hits"] input[type="checkbox"]')
      .setValue(true);
    await button(w, "Aperçu").trigger("click");
    await flushPromises();

    const view = w.findComponent(ExternalPlanView);
    const kept = view.props("modelValue").filter((k) => k !== ROUGE_EDITION);
    view.vm.$emit("update:modelValue", kept); // édition décochée : elle le reste
    const choice = { title: "Rouge", item_type_id: "t" };
    api.preview.mockResolvedValue(freaksPlan);
    view.vm.$emit("place", ROUGE_EDITION, choice);
    await flushPromises();
    const placed = {
      work: "Q15051307",
      editions: ["ark:/12148/cb43537633p"],
      placements: { [ROUGE_EDITION]: choice },
    };
    expect(api.preview).toHaveBeenLastCalledWith("bd-manga", placed);
    expect([...view.props("modelValue")].sort()).toEqual(
      [...kept, ROUGE].sort(),
    );

    // Un aperçu en échec annule le choix : l'import part avec le précédent.
    api.preview.mockRejectedValueOnce(new Error("down"));
    view.vm.$emit("place", null, { title: "Label 619" });
    await flushPromises();
    api.importSelection.mockResolvedValue(report(true));
    await button(w, "Simuler").trigger("click");
    await flushPromises();
    expect(api.importSelection.mock.calls[0]![1]).toMatchObject(placed);
    expect(api.importSelection.mock.calls[0]![1]).not.toHaveProperty(
      "universe",
    );
  });

  // Retour du mainteneur du 2026-12-30 : une relation refusée se lève sans repartir de la recherche.
  it("une simulation refusée se corrige sur place, et se refait", async () => {
    api.searchWorks.mockResolvedValue([work]);
    api.searchEditions.mockResolvedValue([]);
    api.preview.mockResolvedValue(prequelPlan);
    const ids = Object.fromEntries(
      prequelPlan.nodes.map((n) => [n.key, n.key]),
    );
    const failed = {
      ...report(true),
      errors: [prequelError],
      item_ids: ids,
    };
    api.importSelection.mockResolvedValue(failed);
    const w = mount(ExternalImportView, {
      global: { plugins: [ElementPlus, router], stubs: { RouterLink: true } },
      attachTo: document.body,
    });
    await flushPromises();
    await w.findAll("input")[0]!.setValue("préquel");
    await w.findAll("form")[0]!.trigger("submit");
    await flushPromises();
    await w.get('[data-test="work-hits"] input[type="radio"]').setValue();
    await flushPromises();
    for (const name of ["Aperçu", "Simuler"]) {
      await button(w, name).trigger("click");
      await flushPromises();
    }
    const step = () => w.get('[data-test="step-title"]').text();
    const sent = () => api.importSelection.mock.calls.slice(-1)[0]![1];
    expect(w.findAll("button").some((b) => b.text() === "Importer")).toBe(
      false,
    );
    expect(w.find('[data-test="import-errors"]').exists()).toBe(false);

    // Corrigé : la simulation repart avec la correction, sans quitter l'étape.
    const issues = () => w.getComponent(ExternalIssues);
    issues().vm.$emit("save", SAGA, { title: { fr: "Cycle" } });
    await flushPromises();
    expect(sent().overrides).toEqual({ [SAGA]: { title: { fr: "Cycle" } } });
    issues().vm.$emit("restore", SAGA);
    await flushPromises();
    expect(sent().overrides).toEqual({});
    expect(step()).toContain("Étape 3");

    // Saga laissée de côté : plus d'erreur, l'import s'ouvre.
    api.importSelection.mockResolvedValue({ ...report(true), item_ids: ids });
    await w.findAll('[data-test="issue-exclude"]')[0]!.trigger("click");
    await flushPromises();
    expect(sent().selected).not.toContain(SAGA);
    expect(step()).toContain("Étape 3");
    expect(document.activeElement?.tagName).toBe("H2");
    expect(w.findComponent(ExternalIssues).exists()).toBe(false);
    expect(button(w, "Importer").exists()).toBe(true);

    // Le bouton « Retour » et celui du navigateur mènent au même endroit, choix compris.
    await button(w, "Retour").trigger("click");
    await flushPromises();
    expect(step()).toContain("Étape 2");
    expect(w.get('[data-test="plan-count"]').text()).toContain("4 / 5");
    w.unmount();
  });
});
