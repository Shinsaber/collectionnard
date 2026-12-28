import { expectLoadErrorThenRetry } from "../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElPagination, ElTabs } from "element-plus";
import { useAnnounce } from "@/composables/useAnnounce";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Collection, CollectionItem } from "@/api/types";
import CollectionItemList from "@/components/collection/CollectionItemList.vue";
import CollectionGroups from "@/components/collection/CollectionGroups.vue";
import GroupBySelect from "@/components/collection/GroupBySelect.vue";
import LotSelectionBar from "@/components/collection/LotSelectionBar.vue";
import CollectionMoreMenu from "@/components/collection/CollectionMoreMenu.vue";
import CollectionItemsToolbar from "@/components/collection/CollectionItemsToolbar.vue";
import { i18n } from "@/i18n";
import CollectionDetailView from "./CollectionDetailView.vue";

// Audit Q-005 : la page d'une collection (en-tête, exemplaires, menu « Plus ») n'avait aucun test.
const api = vi.hoisted(() => ({
  get: vi.fn(),
  listItems: vi.fn(),
  groups: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  updateLot: vi.fn(),
  removeLot: vi.fn(),
}));
// Panneau chargé à la demande (ECharts) : remplacé par un faux, le module réel survivrait au fichier.
vi.mock("@/components/stats/CollectionStatsPanel.vue", () => ({
  __esModule: true,
  default: {
    name: "CollectionStatsPanel",
    template: '<div data-test="stats-panel" />',
  },
}));
vi.mock("@/api/client", () => ({
  collectionApi: api,
  importExportApi: { exportCollection: vi.fn() },
  statsApi: { collection: vi.fn() },
  relationTypeApi: {
    list: vi.fn().mockResolvedValue({ data: [], total: 0, total_pages: 1 }),
  },
  itemTypeApi: {
    list: vi.fn().mockResolvedValue({ data: [], total: 0, total_pages: 1 }),
  },
  extractApiError: () => ({ message: "" }),
}));

const schema = {
  type: "object",
  "x-title": { fr: "Possession" },
  "x-labels": { fr: { state: "État" } },
  properties: { state: { type: "string" } },
};
const collection = {
  id: "c1",
  user_id: "u1",
  collection_type_id: "d1",
  collection_type: {
    id: "d1",
    name: "Ownership",
    attributes_schema: schema,
    item_type_ids: [],
    created_at: "2026-10-17T00:00:00Z",
    updated_at: "2026-10-17T00:00:00Z",
  },
  name: "Mes mangas",
  description: "Shōnen surtout",
  item_count: 42,
  copy_count: 42,
  visibility: "private",
  hidden_fields: null,
  item_type_ids: [],
  default_sort: "",
  group_by: null,
  created_at: "2026-10-17T00:00:00Z",
  updated_at: "2026-10-17T00:00:00Z",
} as Collection;

const exemplaire = {
  id: "ci1",
  collection_id: "c1",
  item_id: "e1",
  item: {
    id: "e1",
    item_type_id: "b1",
    attributes: { title: "Tome 1" },
    tags: [],
    item_type: {
      id: "b1",
      name: "Volume",
      attributes_schema: { "x-label": "{title}" },
    },
  },
  attributes: { state: "neuf" },
  created_at: "2026-10-17T00:00:00Z",
  updated_at: "2026-10-17T00:00:00Z",
} as unknown as CollectionItem;

const edition = {
  id: "edition",
  name: "Edition",
  attributes_schema: { "x-label": "{title}" },
};
const groups = (over = {}) => ({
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

const stubs = {
  AppSpinner: true,
  CollectionItemList: true,
  CollectionShareDialog: true,
  CollectionAddItemDialog: true,
  CollectionMoreMenu: true,
  LotEditDialog: true,
  LotSplitDialog: true,
  LotMergeDialog: true,
  DynamicForm: true,
  PageHeader: {
    props: ["title", "meta"],
    template:
      '<div><h1>{{ title }}</h1><p data-test="meta">{{ meta }}</p><slot name="subtitle" /><slot name="actions" /></div>',
  },
};

async function mountDetail(path = "/collections/c1") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push(path);
  const w = mount(CollectionDetailView, {
    props: { id: "c1" },
    global: { plugins: [ElementPlus, router], stubs },
  });
  await flushPromises();
  lastRouter = router;
  return w;
}
let lastRouter: ReturnType<typeof createRouter>;

const t = i18n.global.t;

describe("CollectionDetailView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.get.mockResolvedValue(collection);
    api.groups.mockResolvedValue(groups());
    api.listItems.mockResolvedValue({
      data: [exemplaire],
      total: 1,
      page: 1,
      per_page: 20,
      total_pages: 1,
    });
  });

  it("affiche l'en-tête (nom, type, description, compteur) et confie les exemplaires à la liste", async () => {
    const w = await mountDetail();
    expect(api.get).toHaveBeenCalledWith("c1");
    expect(api.listItems).toHaveBeenCalledWith("c1", {
      page: 1,
      per_page: 20,
      sort: "-created_at",
    });
    expect(w.find("h1").text()).toBe("Mes mangas");
    expect(w.find('[data-test="meta"]').text()).toBe(
      t("collections.itemCount", 42),
    );
    expect(w.text()).toContain("Possession");
    expect(w.text()).toContain("Shōnen surtout");
    const list = w.findComponent(CollectionItemList);
    expect(list.props("items")).toEqual([exemplaire]);
    expect(list.props("schema")).toEqual(schema);
    // Collection privée : cadenas sur le bouton de partage.
    expect(w.find('[data-test="share-button"] i').classes()).toContain(
      "pi-lock",
    );
  });

  // Audit U-002 : sur mobile, le bouton flottant couvrait la pagination, alignée à droite.
  it("réserve sous la liste la place du bouton flottant et centre la pagination sur mobile", async () => {
    api.listItems.mockResolvedValue({
      data: [exemplaire],
      total: 25,
      page: 1,
      per_page: 20,
      total_pages: 2,
    });
    const w = await mountDetail();
    const fab = w
      .findAll("button")
      .find(
        (b) =>
          b.text() === t("collections.detail.addItem") && b.classes("fixed"),
      )!;
    expect(fab.classes()).toContain("md:hidden");
    expect(w.get('[data-test="collection-page"]').classes()).toContain(
      "max-md:pb-[calc(2.5rem+env(safe-area-inset-bottom))]",
    );
    const pagination = w.getComponent({ name: "ElPagination" });
    expect(pagination.classes()).toEqual(
      expect.arrayContaining(["justify-center", "md:justify-end"]),
    );
  });

  it("modifie nom et description depuis le menu « Plus »", async () => {
    api.update.mockResolvedValue({ ...collection, name: "Mes mangas 2026" });
    const w = await mountDetail();
    w.findComponent(CollectionMoreMenu).vm.$emit("edit");
    await nextTick();
    const name = w.find("#col-name");
    expect((name.element as HTMLInputElement).value).toBe("Mes mangas");
    const save = w.find('[data-test="collection-save"]');
    expect(save.attributes("disabled")).toBeDefined(); // rien de modifié : grisé
    await name.setValue("  Mes mangas 2026 ");
    await nextTick();
    expect(save.attributes("disabled")).toBeUndefined();
    await save.trigger("click");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith("c1", {
      name: "Mes mangas 2026",
      description: "Shōnen surtout",
      item_type_ids: [],
      default_sort: "",
      group_by: null,
    });
    expect(w.find("h1").text()).toBe("Mes mangas 2026");
  });

  it("compte les exemplaires des lots (P7-1) et retire un lot par son identifiant", async () => {
    api.get.mockResolvedValue({ ...collection, copy_count: 45 });
    api.removeLot.mockResolvedValue(undefined);
    const w = await mountDetail();
    expect(w.find('[data-test="meta"]').text()).toBe(
      `${t("collections.itemCount", 42)} · ${t("collections.lots.copies", 45)}`,
    );
    w.findComponent(CollectionItemList).vm.$emit("remove", exemplaire);
    await flushPromises();
    await new Promise((r) => setTimeout(r, 0));
    const confirm = document.querySelector<HTMLButtonElement>(
      ".el-message-box .el-button--danger, .el-message-box .el-button--primary",
    );
    confirm?.click();
    await flushPromises();
    expect(api.removeLot).toHaveBeenCalledWith("c1", "ci1");
  });

  it("filtre et trie les lots depuis la barre d'outils, en repartant de la page 1", async () => {
    const w = await mountDetail();
    const bar = w.findComponent(CollectionItemsToolbar);
    bar.vm.$emit("update:modelValue", {
      search: " sonic ",
      item_type_id: "",
      sort: "-quantity",
      multiple: true,
    });
    bar.vm.$emit("change");
    await flushPromises();
    expect(api.listItems).toHaveBeenLastCalledWith("c1", {
      page: 1,
      per_page: 20,
      search: "sonic",
      sort: "-quantity",
      multiple: "true",
    });
    expect(w.findComponent(CollectionItemList).props("emptyText")).toBe(
      t("collections.toolbar.noMatch"),
    );
    // Audit U-028 : l'en-tête garde le total ; le nombre de lots trouvés est annoncé.
    await flushPromises();
    expect(useAnnounce().message.value).toBe("1 lot trouvé");
  });

  it("« Sélectionner » remplace le bouton flottant par la barre d'actions, gardée d'une page à l'autre", async () => {
    const w = await mountDetail();
    const fab = () => w.findAll("button").some((b) => b.classes("fixed"));
    expect(fab()).toBe(true);
    expect(w.findComponent(LotSelectionBar).exists()).toBe(false);
    await w.get('[data-test="toolbar-select"]').trigger("click");
    expect(fab()).toBe(false);
    const selection = w.findComponent(CollectionItemList).props("selection")!;
    selection.toggle(exemplaire);
    w.findComponent(ElPagination).vm.$emit("current-change", 2);
    await flushPromises();
    const bar = w.findComponent(LotSelectionBar);
    expect(bar.text()).toContain("1 lot sélectionné");
    api.listItems.mockClear();
    bar.vm.$emit("changed");
    await flushPromises();
    expect(api.listItems).toHaveBeenCalled();
    await w.get('[data-test="toolbar-select"]').trigger("click");
    expect(w.findComponent(LotSelectionBar).exists()).toBe(false);
    expect(selection.count).toBe(0);
  });

  it("regroupe par parent, au choix gardé dans l'URL, et revient à la liste (version 1.0, lot 6)", async () => {
    api.groups.mockResolvedValue(groups({ options: [edition] }));
    const w = await mountDetail("/collections/c1?q=ball");
    expect(w.findComponent(CollectionGroups).exists()).toBe(false);
    expect(api.listItems).toHaveBeenCalledTimes(1);
    expect(w.find('[data-test="toolbar-sort"]').exists()).toBe(true);

    api.groups.mockClear();
    w.findComponent(GroupBySelect).vm.$emit("update:modelValue", "edition");
    await flushPromises();
    expect(lastRouter.currentRoute.value.query.group).toBe("edition");
    expect(api.groups).toHaveBeenCalledWith("c1", {
      search: "ball",
      group_by: "edition",
      page: 1,
      per_page: 20,
    });
    expect(api.listItems).toHaveBeenCalledTimes(1);
    // Les lots d'un groupe suivent leur rang : plus de tri à choisir.
    expect(w.find('[data-test="toolbar-sort"]').exists()).toBe(false);

    // Un manquant ajouté : groupes, choix et compteur se relisent.
    api.groups.mockClear();
    api.get.mockClear();
    w.findComponent(CollectionGroups).vm.$emit("added");
    await flushPromises();
    expect(api.groups).toHaveBeenCalledWith("c1", { per_page: 1 });
    expect(api.groups).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenCalledTimes(1);

    w.findComponent(GroupBySelect).vm.$emit("update:modelValue", "none");
    await flushPromises();
    expect(lastRouter.currentRoute.value.query.group).toBeUndefined();
    expect(api.listItems).toHaveBeenCalledTimes(2);
  });

  it("s'ouvre regroupée quand la collection le demande ; une panne laisse la liste simple", async () => {
    api.groups.mockResolvedValue(
      groups({ options: [edition], group_by: "edition" }),
    );
    let w = await mountDetail();
    expect(w.findComponent(CollectionGroups).exists()).toBe(true);
    expect(api.listItems).not.toHaveBeenCalled();
    api.groups.mockRejectedValue(new Error("réseau"));
    w = await mountDetail();
    expect(w.findComponent(CollectionItemList).props("items")).toEqual([
      exemplaire,
    ]);
  });

  // Audit U-027 : un échec laissait une page vide sous un message éphémère.
  it("un échec du chargement se dit, et « Réessayer » recharge la collection", async () => {
    api.get.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountDetail();
    expect(w.find("h1").exists()).toBe(false);
    expect(w.get('[data-test="load-error"]').text()).toContain(
      "Chargement impossible",
    );
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find("h1").text()).toBe("Mes mangas");
    expect(api.listItems).toHaveBeenCalled();
  });

  it("n'affiche rien d'une collection introuvable", async () => {
    api.get.mockRejectedValue(new Error("404"));
    const w = await mountDetail();
    expect(w.find("h1").exists()).toBe(false);
    expect(api.listItems).not.toHaveBeenCalled();
  });
});

// Audit U-029 : recherche, tri, page et onglet étaient des `ref` locales, perdues au retour depuis une fiche.
describe("CollectionDetailView — état dans l'URL", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.get.mockResolvedValue(collection);
    api.groups.mockResolvedValue(groups());
    api.listItems.mockResolvedValue({
      data: [exemplaire],
      total: 45,
      page: 2,
      per_page: 20,
      total_pages: 3,
    });
  });

  it("reprend recherche, tri, page et onglet de l'URL, et y écrit chaque changement", async () => {
    const w = await mountDetail(
      "/collections/c1?q=sonic&sort=-quantity&multiple=true&page=2&tab=stats",
    );
    expect(api.listItems).toHaveBeenCalledWith("c1", {
      page: 2,
      per_page: 20,
      search: "sonic",
      sort: "-quantity",
      multiple: "true",
    });
    expect(
      w.findComponent(CollectionItemsToolbar).props("modelValue"),
    ).toMatchObject({ search: "sonic", sort: "-quantity", multiple: true });
    expect(w.findComponent(ElTabs).props("modelValue")).toBe("stats");

    w.findComponent(ElPagination).vm.$emit("current-change", 3);
    await flushPromises();
    expect(lastRouter.currentRoute.value.query).toEqual({
      q: "sonic",
      sort: "-quantity",
      multiple: "true",
      page: "3",
      tab: "stats",
    });

    const bar = w.findComponent(CollectionItemsToolbar);
    bar.vm.$emit("update:modelValue", {
      search: "",
      item_type_id: "",
      sort: "-created_at",
      multiple: false,
    });
    bar.vm.$emit("change");
    await flushPromises();
    expect(lastRouter.currentRoute.value.query).toEqual({ tab: "stats" });
    w.findComponent(ElTabs).vm.$emit("update:modelValue", "items");
    await flushPromises();
    expect(lastRouter.currentRoute.value.query).toEqual({});
  });

  it("les premiers lots ne se chargent pas : la collection ne paraît pas vide", async () => {
    api.listItems.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountDetail();
    await expectLoadErrorThenRetry(w.element, "Cette collection est vide.");
    expect(w.findComponent(CollectionItemList).exists()).toBe(true);
  });

  // Audit U-027 : sous de nouveaux critères, les lots des précédents restaient affichés, avec un message éphémère.
  it("une page de lots qui ne se charge pas : l'échec est dit à sa place, « Réessayer » recharge", async () => {
    const w = await mountDetail();
    api.listItems.mockRejectedValueOnce(new Error("réseau"));
    w.findComponent(ElPagination).vm.$emit("current-change", 3);
    await flushPromises();
    expect(w.findComponent(CollectionItemList).exists()).toBe(false);
    await expectLoadErrorThenRetry(w.element, "Cette collection est vide.");
    expect(w.findComponent(CollectionItemList).exists()).toBe(true);
    expect(api.listItems).toHaveBeenLastCalledWith(
      "c1",
      expect.objectContaining({ page: 3 }),
    );
  });
});
