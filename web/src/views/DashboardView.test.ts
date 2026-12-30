import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import DashboardView from "./DashboardView.vue";

const types = Array.from({ length: 13 }, (_, i) => ({
  type_id: `t${i}`,
  type_name: `Type${i}`,
  count: 13 - i, // l'ordre de l'API (ordre d'affichage) prime sur le nombre d'items
}));
const api = vi.hoisted(() => ({
  stats: vi.fn(),
  items: vi.fn(),
  collections: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  statsApi: { get: api.stats },
  collectionApi: { list: api.collections },
  itemApi: { list: api.items },
  itemTypeApi: { list: () => Promise.resolve({ data: [], total: 0 }) },
  relationTypeApi: { list: vi.fn() },
  collectionTypeApi: { list: vi.fn() },
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(DashboardView, {
    global: { plugins: [ElementPlus, router] },
  });
  await flushPromises();
  return w;
}

beforeEach(() => {
  setActivePinia(createPinia());
  api.stats.mockReset().mockResolvedValue({
    items_by_type: types,
    total_items: 78,
    total_collections: 0,
    total_relations: 0,
  });
  api.items.mockReset().mockResolvedValue({ data: [], total: 0 });
  api.collections.mockReset().mockResolvedValue({ data: [], total: 0 });
});

describe("DashboardView — items par type", () => {
  it("montre les 10 premiers types dans l'ordre d'affichage, puis tout à la demande", async () => {
    const w = await mountView();
    const rows = () => w.findAll('a[href^="/items?item_type_id="]');
    expect(rows()).toHaveLength(10);
    expect(rows().map((r) => r.attributes("href"))).toEqual(
      types.slice(0, 10).map((t) => `/items?item_type_id=${t.type_id}`),
    );
    expect(w.text()).not.toContain("Type10");
    await w.find('[data-test="types-toggle"]').trigger("click");
    expect(rows()).toHaveLength(13);
  });
});

describe("DashboardView — derniers items", () => {
  // Retour du 2026-12-30 : titre, puis type, dans le même ordre que le catalogue.
  it("montre le titre, puis le type dessous", async () => {
    const item = {
      id: "i1",
      item_type: { id: "b1", name: "Novel", attributes_schema: {} },
      attributes: { title: "Métro 2033" },
      created_at: "2026-12-30T00:00:00Z",
    };
    api.items.mockResolvedValue({ data: [item], total: 1 });
    const w = await mountView();
    const row = w.findAll('[data-test="dashboard-recent"] ul')[1]!;
    expect(
      row
        .findAll("a > div:not([aria-hidden]) > span")
        .map((s) => s.text())
        .slice(-2),
    ).toEqual(["Métro 2033", "Novel"]);
  });
});

// Audit U-027 : un échec s'affichait « Aucun item » ou « Aucune collection », sous un message éphémère.
describe("DashboardView — un bloc qui ne se charge pas", () => {
  const failed = () => Promise.reject(new Error("réseau"));

  it.each([
    ["les chiffres", api.stats, "dashboard-stats"],
    ["les derniers items", api.items, "dashboard-recent"],
    ["les collections", api.collections, "dashboard-collections"],
  ])(
    "%s : l'échec est dit dans son bloc, et « Réessayer » ne recharge que lui",
    async (_, call, block) => {
      call.mockImplementationOnce(failed);
      const w = await mountView();
      expect(w.findAll('[data-test="load-error"]')).toHaveLength(1);
      const section = w.get(`[data-test="${block}"]`);
      expect(section.get('[data-test="load-error"]').text()).toContain(
        "réseau",
      );
      await section.get('[data-test="load-retry"]').trigger("click");
      await flushPromises();
      expect(w.find('[data-test="load-error"]').exists()).toBe(false);
      expect(call).toHaveBeenCalledTimes(2);
      const calls = [api.stats, api.items, api.collections];
      expect(calls.map((c) => c.mock.calls.length).sort()).toEqual([1, 1, 2]);
    },
  );

  it("sans échec, les listes vides le disent", async () => {
    const w = await mountView();
    expect(w.text()).toContain("Aucun item");
    expect(w.text()).toContain("Aucune collection");
  });
});
