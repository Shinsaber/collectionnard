import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { CollectionType, ItemType, MeStats } from "@/api/types";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import StatsView from "./StatsView.vue";

const api = vi.hoisted(() => ({
  mine: vi.fn(),
  itemTypes: vi.fn(),
  collectionTypes: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  statsApi: { mine: api.mine },
  itemTypeApi: { list: api.itemTypes },
  relationTypeApi: { list: vi.fn() },
  collectionTypeApi: { list: api.collectionTypes },
  reviewTypeApi: { list: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

function metaType(name: string) {
  const f = fixtures.find((x) => x.name === name)!;
  return {
    id: f.id,
    name: f.name,
    attributes_schema: f.schema as Record<string, unknown>,
    item_type_ids: [],
    display_order: 0,
    review_type_id: null,
    created_at: "",
    updated_at: "",
  };
}
const volume = metaType("Volume") as ItemType;
const manga = metaType("Manga") as ItemType;
const ownership = metaType("Ownership") as CollectionType;
const wishlist = metaType("Wishlist") as CollectionType;

const page = <T>(data: T[]) => ({
  data,
  total: data.length,
  page: 1,
  per_page: 100,
  total_pages: 1,
});

function sample(over: Partial<MeStats> = {}): MeStats {
  return {
    total_collections: 2,
    total_entries: 1234,
    distinct_items: 15,
    items_by_type: [
      { type_id: volume.id, type_name: "Volume", count: 12 },
      { type_id: manga.id, type_name: "Manga", count: 3 },
    ],
    collections: [
      {
        id: "c1",
        name: "Mes mangas",
        collection_type_id: ownership.id,
        item_count: 12,
      },
      {
        id: "c2",
        name: "À offrir",
        collection_type_id: wishlist.id,
        item_count: 3,
      },
    ],
    added: [
      { month: "2026-09", count: 5 },
      { month: "2026-10", count: 10 },
    ],
    ...over,
  };
}

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/stats", component: StatsView },
      { path: "/collections/:id", component: { template: "<div />" } },
    ],
  });
  await router.push("/stats");
  const w = mount(StatsView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}

/** Résumé lu par les lecteurs d'écran (`aria-label` du graphique ECharts). */
const charts = () =>
  [...document.body.querySelectorAll('[role="img"]')].map((el) =>
    el.getAttribute("aria-label"),
  );

describe("StatsView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.itemTypes.mockResolvedValue(page([volume, manga]));
    api.collectionTypes.mockResolvedValue(page([ownership, wishlist]));
  });
  afterEach(() => {
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("résume mes collections : chiffres clés, collections par taille, types et ajouts par mois", async () => {
    api.mine.mockResolvedValue(sample());
    const { w } = await mountView();
    expect(api.mine).toHaveBeenCalledOnce();

    const text = w.text();
    expect(text).toContain("Collections2");
    expect(text).toContain(`Exemplaires${(1234).toLocaleString("fr")}`);
    expect(text).toContain("Items différents15");

    const rows = w.findAll('[data-test="stats-collections"] li');
    expect(rows.map((r) => r.find("a").text())).toEqual([
      "Mes mangas",
      "À offrir",
    ]);
    // Nom affiché du type de collection (x-title), jamais son nom technique.
    expect(rows[0]!.text()).toContain("Possession · 12");
    expect(rows[1]!.text()).toContain("Liste d'envies · 3");
    expect(rows[0]!.find("a").attributes("href")).toBe("/collections/c1");

    expect(charts()).toEqual([
      "Par type d'item : Tome 12, Manga 3",
      "Ajouts par mois : sept. 2026 5, oct. 2026 10",
    ]);
    w.unmount();
  });

  it("ouvre une collection depuis la liste", async () => {
    api.mine.mockResolvedValue(sample());
    const { w, router } = await mountView();
    await w.findAll('[data-test="stats-collections"] a')[1]!.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/collections/c2");
    w.unmount();
  });

  it("nomme un type d'item absent du cache par son nom reçu, et omet les graphiques sans données", async () => {
    api.itemTypes.mockResolvedValue(page([]));
    api.mine.mockResolvedValue(
      sample({
        items_by_type: [{ type_id: "inconnu", type_name: "Gadget", count: 4 }],
        added: [],
      }),
    );
    const { w } = await mountView();
    expect(charts()).toEqual(["Par type d'item : Gadget 4"]);
    expect(w.text()).not.toContain("Ajouts par mois");
    w.unmount();
  });

  it("sans collection, le dit au lieu d'afficher des compteurs à zéro", async () => {
    api.mine.mockResolvedValue(
      sample({
        total_collections: 0,
        total_entries: 0,
        distinct_items: 0,
        items_by_type: [],
        collections: [],
        added: [],
      }),
    );
    const { w } = await mountView();
    expect(w.find('[data-test="stats-empty"]').text()).toBe(
      "Aucune collection pour l'instant.",
    );
    expect(w.find('[data-test="stats-collections"]').exists()).toBe(false);
    expect(charts()).toEqual([]);
    w.unmount();
  });

  // Audit U-027 : un échec laissait la page vide, sous un message éphémère.
  it("un échec dit l'échec, sans état vide, et « Réessayer » recharge", async () => {
    api.mine
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValue(sample());
    const { w } = await mountView();
    expect(w.get('[data-test="load-error"]').text()).toContain(
      "Chargement impossible",
    );
    expect(w.find('[data-test="stats-empty"]').exists()).toBe(false);
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.find('[data-test="stats-collections"]').exists()).toBe(true);
    w.unmount();
  });
});
