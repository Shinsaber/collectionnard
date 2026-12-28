import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExternalWorkHit } from "@/api/types";
import { useAnnounce } from "@/composables/useAnnounce";
import { expectAccessible } from "../../../tests/a11y";
import { useMetaTypes } from "@/stores/metaTypes";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { MANGA } from "../../../tests/fixtures/external-plan";

const api = vi.hoisted(() => ({ searchWorks: vi.fn() }));
vi.mock("@/api/client", () => ({
  externalApi: api,
  extractApiError: () => ({ message: "" }),
  itemTypeApi: {
    list: async () => {
      const data = fixtures
        .filter((f) => f.id.startsWith("b"))
        .map((f) => ({ id: f.id, name: f.name, attributes_schema: f.schema }));
      return { data, total: data.length, page: 1, per_page: 100 };
    },
  },
}));

import ExternalWorkSearch from "./ExternalWorkSearch.vue";

const dragonBall: ExternalWorkHit = {
  id: "Q15051307",
  wikidata_id: "Q15051307",
  label: "Dragon Ball",
  description: "série de manga d'Akira Toriyama",
  item_type_id: MANGA,
  start_year: 1984,
  existing_item_id: "e0000000-0000-0000-0000-000000000101",
  source_url: "https://www.wikidata.org/wiki/Q15051307",
};
const dragonBallSuper: ExternalWorkHit = {
  id: "Q20540839",
  label: "Dragon Ball Super",
  item_type_id: MANGA,
  start_year: 2015,
  source_url: "https://www.wikidata.org/wiki/Q20540839",
};

async function mountSearch(modelValue: ExternalWorkHit | null = null) {
  await useMetaTypes().loadItemTypes();
  const w = mount(ExternalWorkSearch, {
    props: { modelValue, connector: "bd-manga" },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
type Search = Awaited<ReturnType<typeof mountSearch>>;

async function search(w: Search, q: string) {
  await w.find("input").setValue(q);
  await w.find("form").trigger("submit");
  await flushPromises();
}
const submit = (w: Search) => w.find('button[type="submit"]');
const rows = (w: Search) => w.findAll('[data-test="work-hits"] tbody tr');

describe("ExternalWorkSearch", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.searchWorks.mockReset();
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("titre et invite propres au connecteur, recherche grisée sous deux caractères", async () => {
    const w = await mountSearch();
    expect(w.find("h3").text()).toBe("Œuvre (Wikidata)");
    expect(submit(w).attributes("disabled")).toBeDefined();
    await search(w, " d ");
    expect(api.searchWorks).not.toHaveBeenCalled();
    expect(w.find('[data-test="work-hits"]').exists()).toBe(false);
  });

  // Retour du mainteneur du 2026-12-26 : même défaut que les éditions, le tableau dépassait du téléphone.
  it("sur téléphone, montre année, type et description sous le nom, sans leurs colonnes", async () => {
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query.includes("767.98"),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    api.searchWorks.mockResolvedValue([dragonBall, dragonBallSuper]);
    const w = await mountSearch();
    await search(w, "dragon ball");
    expect(rows(w)[0]!.findAll("td")).toHaveLength(2);
    expect(rows(w)[0]!.text()).toContain(
      "1984 · Manga · série de manga d'Akira Toriyama",
    );
    expect(rows(w)[1]!.text()).toContain("2015 · Manga");
    media.mockRestore();
  });

  it("liste les œuvres trouvées avec le titre de leur type et l'étiquette « Déjà en base »", async () => {
    api.searchWorks.mockResolvedValue([dragonBall, dragonBallSuper]);
    const w = await mountSearch();
    await search(w, "  dragon ball ");
    expect(api.searchWorks).toHaveBeenCalledWith("bd-manga", "dragon ball");
    expect(rows(w)).toHaveLength(2);
    const [first, second] = rows(w);
    expect(first!.text()).toContain("Dragon Ball");
    expect(first!.text()).toContain("Manga"); // x-title du type, pas son nom technique
    expect(first!.text()).toContain("1984");
    expect(first!.text()).toContain("Déjà en base");
    expect(second!.text()).not.toContain("Déjà en base");
    expect(first!.find("a").attributes("href")).toBe(dragonBall.source_url);
  });

  // Audits U-007 et U-061 : l'œuvre ne se choisissait qu'au clic sur une ligne, que le clavier n'atteint pas, et le
  // nombre de résultats n'était pas annoncé.
  it("l'œuvre se choisit par une radio nommée, et le nombre de résultats est annoncé", async () => {
    api.searchWorks.mockResolvedValue([dragonBall, dragonBallSuper]);
    const w = await mountSearch();
    await search(w, "dragon ball");
    expect(useAnnounce().message.value).toBe("2 œuvres trouvées");
    await expectAccessible(w, "ExternalWorkSearch");
    const radios = w.findAll<HTMLInputElement>('input[type="radio"]');
    expect(new Set(radios.map((x) => x.element.name)).size).toBe(1);
    expect(radios[1]!.element.closest("label")!.textContent).toContain(
      "Dragon Ball Super",
    );
    await radios[1]!.setValue();
    expect(w.emitted("update:modelValue")).toEqual([[dragonBallSuper]]);
  });

  it("affiche l'œuvre choisie et permet de la retirer", async () => {
    const w = await mountSearch(dragonBall);
    expect(w.find('[data-test="chosen-work"]').text()).toContain(
      "Œuvre choisie : Dragon Ball",
    );
    await w.find('button[aria-label="Retirer l\'œuvre"]').trigger("click");
    expect(w.emitted("update:modelValue")).toEqual([[null]]);
  });

  it("dit qu'aucune œuvre n'a été trouvée", async () => {
    api.searchWorks.mockResolvedValue([]);
    const w = await mountSearch();
    await search(w, "zzz introuvable");
    expect(w.find('[data-test="work-hits"]').text()).toContain(
      "Aucune œuvre trouvée",
    );
    expect(w.find('[data-test="chosen-work"]').exists()).toBe(false);
  });

  it("signale une recherche en échec sans afficher de résultats", async () => {
    api.searchWorks.mockRejectedValue(new Error("502"));
    const w = await mountSearch();
    await search(w, "dragon ball");
    expect(document.body.querySelector(".el-message")?.textContent).toContain(
      "Recherche impossible",
    );
    expect(w.find('[data-test="work-hits"]').exists()).toBe(false);
    expect(submit(w).classes()).not.toContain("is-loading");
  });
});
