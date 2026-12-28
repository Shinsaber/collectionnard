import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { AxiosError, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type {
  CollectionGroups,
  CollectionItem,
  ItemType,
  PaginatedResponse,
  PublicCollection,
} from "@/api/types";
import GroupBySelect from "@/components/collection/GroupBySelect.vue";
import PublicCollectionPage from "./PublicCollectionPage.vue";

vi.mock("@/api/client", () => ({ extractApiError: () => ({ message: "" }) }));
// Chargé à la demande : son `import()` survivrait au fichier de test.
vi.mock("@/components/stats/CollectionStatsPanel.vue", () => ({
  __esModule: true,
  default: { template: '<p data-test="stats-panel" />' },
}));

const col: PublicCollection = {
  id: "c1",
  name: "Mes DVD",
  item_count: 1,
  visibility: "public",
  owner: { username: "camille", display_name: "Camille" },
  created_at: "",
  updated_at: "",
  collection_type: {
    id: "t1",
    name: "Ownership",
    item_type_ids: [],
    attributes_schema: {
      type: "object",
      "x-labels": { fr: { condition: "État" } },
      properties: { condition: { type: "string" } },
    },
    created_at: "",
    updated_at: "",
  },
};

const page = {
  data: [
    {
      id: "ci1",
      collection_id: "c1",
      item_id: "i1",
      attributes: { condition: "new" },
      created_at: "",
      updated_at: "",
      item: { id: "i1", item_type_id: "it", attributes: { title: "Amélie" } },
    },
  ],
  total: 1,
  page: 1,
  per_page: 20,
  total_pages: 1,
} as unknown as PaginatedResponse<CollectionItem>;

const edition = {
  id: "edition",
  name: "Edition",
  attributes_schema: { "x-label": "{title}", "x-title": { fr: "Édition" } },
} as unknown as ItemType;
const groups = (over = {}): CollectionGroups => ({
  data: [],
  total: 0,
  page: 1,
  per_page: 20,
  total_pages: 0,
  options: [],
  group_by: null,
  without_parent: 0,
  ...over,
});

async function mountPage(
  loadCollection: () => Promise<PublicCollection>,
  loadGroups = () => Promise.resolve(groups()),
  path = "/c/c1",
  loadItems: (p: object) => Promise<typeof page> = () => Promise.resolve(page),
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push(path);
  const w = mount(PublicCollectionPage, {
    props: {
      loadCollection,
      loadItems,
      loadGroups,
      loadStats: vi.fn(),
    },
    global: { plugins: [ElementPlus, router] },
  });
  await flushPromises();
  return w;
}

describe("PublicCollectionPage", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });

  it("affiche la collection en lecture seule, sans lien vers les fiches pour un anonyme", async () => {
    const w = await mountPage(() => Promise.resolve(col));
    expect(w.text()).toContain("Mes DVD");
    expect(w.text()).toContain("Amélie");
    expect(w.text()).toContain("État");
    expect(w.find('[data-test="public-owner"]').attributes("href")).toBe(
      "/u/camille",
    );
    expect(w.find('a[href="/items/i1"]').exists()).toBe(false);
    expect(w.find('[aria-label="Modifier les attributs"]').exists()).toBe(
      false,
    );
  });

  it("s'ouvre regroupée comme son propriétaire l'a choisi, sans rien proposer de compléter", async () => {
    const w = await mountPage(
      () => Promise.resolve(col),
      () =>
        Promise.resolve(
          groups({
            data: [
              {
                item: {
                  id: "e1",
                  item_type_id: "edition",
                  attributes: { title: "Dragon Ball" },
                },
                owned: 30,
                total: 42,
                lots: 30,
              },
            ],
            total: 1,
            total_pages: 1,
            options: [edition],
            group_by: "edition",
          }),
        ),
    );
    expect(w.find('[data-test="group-toggle"]').text()).toContain("30 sur 42");
    expect(w.text()).not.toContain("Amélie"); // lue à l'ouverture du groupe
    await w.get('[data-test="group-toggle"]').trigger("click");
    await flushPromises();
    expect(w.text()).toContain("Amélie");
    expect(w.find('a[href="/items/e1"]').exists()).toBe(false); // anonyme
    expect(w.find('[data-test="group-missing"]').exists()).toBe(false);
    // Le lecteur préfère la liste simple.
    w.findComponent(GroupBySelect).vm.$emit("update:modelValue", "none");
    await flushPromises();
    expect(w.find('[data-test="collection-groups"]').exists()).toBe(false);
    expect(w.text()).toContain("Amélie");
  });

  // Audit C-035 : onglet, page et regroupement se perdaient au retour d'une fiche.
  it("lit et garde la page et le regroupement dans l'adresse, jeton du partage compris", async () => {
    const loadItems = vi.fn((_: object) =>
      Promise.resolve({ ...page, total: 45, total_pages: 3 }),
    );
    const w = await mountPage(
      () => Promise.resolve(col),
      () => Promise.resolve(groups({ options: [edition], group_by: null })),
      "/share?token=abc&page=2",
      loadItems,
    );
    expect(loadItems).toHaveBeenCalledExactlyOnceWith({
      page: 2,
      per_page: 20,
    });
    w.findComponent({ name: "ElPagination" }).vm.$emit("current-change", 3);
    await flushPromises();
    expect(w.vm.$route.query).toEqual({ token: "abc", page: "3" });
    expect(loadItems).toHaveBeenCalledTimes(2);

    w.findComponent(GroupBySelect).vm.$emit("update:modelValue", "edition");
    await flushPromises();
    expect(w.vm.$route.query).toEqual({ token: "abc", group: "edition" });
    expect(loadItems).toHaveBeenCalledTimes(2); // les groupes se lisent à part
    w.findComponent(GroupBySelect).vm.$emit("update:modelValue", "none");
    await flushPromises();
    expect(w.vm.$route.query).toEqual({ token: "abc" });
    expect(loadItems).toHaveBeenCalledTimes(3);
    expect(loadItems).toHaveBeenLastCalledWith({ page: 1, per_page: 20 });
  });

  it("une page dépassée ramène à la dernière dès l'ouverture", async () => {
    const loadItems = vi.fn((p: object) =>
      Promise.resolve(
        (p as { page: number }).page > 1 ? { ...page, data: [] } : page,
      ),
    );
    const w = await mountPage(
      () => Promise.resolve(col),
      undefined,
      "/c/c1?page=9",
      loadItems,
    );
    expect(w.text()).toContain("Amélie");
    expect(w.vm.$route.query).toEqual({});
    expect(loadItems).toHaveBeenCalledTimes(2);
  });

  it("ouvre l'onglet que nomme l'adresse", async () => {
    const w = await mountPage(
      () => Promise.resolve(col),
      undefined,
      "/c/c1?tab=stats",
    );
    expect(w.get(".el-tabs__item.is-active").text()).toBe("Statistiques");
    expect(w.find('[data-test="stats-panel"]').exists()).toBe(true);
  });

  it("une collection invisible ou inconnue affiche un message, sans erreur", async () => {
    const notFound = new AxiosError("404", "ERR", undefined, null, {
      status: 404,
      data: {},
      statusText: "",
      headers: {},
      config: { headers: {} },
    } as AxiosResponse);
    const w = await mountPage(() => Promise.reject(notFound));
    expect(w.find('[data-test="public-not-found"]').exists()).toBe(true);
  });

  // Audit U-027 : les lots de la page précédente restaient affichés, avec un message éphémère.
  it("une page de lots qui ne se charge pas : l'échec est dit à sa place, « Réessayer » recharge", async () => {
    const w = await mountPage(() => Promise.resolve(col));
    const loadItems = vi
      .fn()
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValue(page);
    await w.setProps({ loadItems });
    w.findComponent({ name: "ElPagination" }).vm.$emit("current-change", 2);
    await flushPromises();
    expect(w.text()).not.toContain("Amélie");
    await expectLoadErrorThenRetry(w.element, "Cette collection est vide.");
    expect(w.text()).toContain("Amélie");
  });
});
