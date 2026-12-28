import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElOption, ElSelect } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Collection, CollectionType } from "@/api/types";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import CollectionsView from "./CollectionsView.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  collectionTypes: vi.fn(),
  itemTypes: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  collectionApi: { list: api.list, create: api.create },
  collectionTypeApi: { list: api.collectionTypes },
  itemTypeApi: { list: api.itemTypes },
  relationTypeApi: {
    list: vi.fn().mockResolvedValue({ data: [], total: 0, total_pages: 1 }),
  },
  reviewTypeApi: { list: vi.fn() },
  importExportApi: { importCollection: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

function collectionType(name: string): CollectionType {
  const f = fixtures.find((x) => x.name === name)!;
  return {
    id: f.id,
    name: f.name,
    attributes_schema: f.schema as Record<string, unknown>,
    item_type_ids: [],
    created_at: "",
    updated_at: "",
  };
}
const ownership = collectionType("Ownership");
const wishlist = collectionType("Wishlist");

function collection(
  id: string,
  name: string,
  type: CollectionType,
  item_count: number,
  description = "",
): Collection {
  return {
    id,
    user_id: "a0000000-0000-0000-0000-000000000002",
    collection_type_id: type.id,
    collection_type: type,
    name,
    description,
    item_count,
    copy_count: item_count,
    visibility: "private",
    hidden_fields: null,
    item_type_ids: [],
    default_sort: "",
    group_by: null,
    created_at: "",
    updated_at: "",
  };
}
const page = <T>(data: T[]) => ({
  data,
  total: data.length,
  page: 1,
  per_page: 20,
  total_pages: 1,
});

async function mountView(path = "/collections") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/collections", component: CollectionsView },
      { path: "/collections/:id", component: { template: "<div />" } },
    ],
  });
  await router.push(path);
  const w = mount(CollectionsView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}
type W = Awaited<ReturnType<typeof mountView>>["w"];

const body = () => document.body;
const button = (root: ParentNode, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.trim() === text,
  )!;
const message = () => body().querySelector(".el-message")?.textContent ?? "";

/** Choisit une option d'un des sélecteurs de la page (0 : filtre, 1 : type de la création). */
async function pick(w: W, select: number, label: string) {
  const option = w
    .findAllComponents(ElSelect)
    [select]!.findAllComponents(ElOption)
    .find((o) => o.text() === label)!;
  await option.trigger("click");
  await flushPromises();
}

describe("CollectionsView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.collectionTypes.mockResolvedValue(page([ownership, wishlist]));
    api.itemTypes.mockResolvedValue(page([]));
  });
  afterEach(() => {
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("liste mes collections avec leur type, leur nombre d'items et leur description", async () => {
    api.list.mockResolvedValue(
      page([
        collection("c1", "Mes mangas", ownership, 12, "Tous mes tomes"),
        collection("c2", "À offrir", wishlist, 1),
      ]),
    );
    const { w } = await mountView();
    expect(api.list).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    expect(w.text()).toContain("2 collections");

    const cards = w.findAll("ul > li");
    expect(cards).toHaveLength(2);
    const link = cards[0]!.find("a");
    expect(link.text()).toBe("Mes mangas");
    expect(link.attributes("href")).toBe("/collections/c1");
    expect(cards[0]!.text()).toContain("Possession");
    expect(cards[0]!.find('[data-test="collection-count"]').text()).toBe(
      "12items",
    );
    expect(cards[0]!.text()).toContain("Tous mes tomes");
    expect(cards[1]!.text()).toContain("Liste d'envies");
    expect(cards[1]!.find('[data-test="collection-count"]').text()).toBe(
      "1item",
    );
    // Sans description, pas de paragraphe vide.
    expect(cards[1]!.find("p").exists()).toBe(false);
  });

  it("filtre par type de collection en repartant de la première page", async () => {
    api.list.mockResolvedValue(page([]));
    const { w } = await mountView();
    await pick(w, 0, "Liste d'envies");
    expect(api.list).toHaveBeenLastCalledWith({
      page: 1,
      per_page: 20,
      collection_type_id: wishlist.id,
    });
  });

  // Audit U-001 : au-delà de 20 collections, les suivantes étaient introuvables.
  it("pagine mes collections, en gardant le filtre d'une page à l'autre", async () => {
    const all = Array.from({ length: 25 }, (_, i) =>
      collection(`c${i + 1}`, `Collection ${i + 1}`, ownership, 1),
    );
    api.list.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve({
        data: all.slice((p - 1) * 20, p * 20),
        total: 25,
        page: p,
        per_page: 20,
        total_pages: 2,
      }),
    );
    const { w } = await mountView();
    expect(w.findAll("ul.grid > li")).toHaveLength(20);
    await pick(w, 0, "Possession");

    const next = [...body().querySelectorAll(".el-pager li")].find(
      (li) => li.textContent?.trim() === "2",
    ) as HTMLElement;
    next.click();
    await flushPromises();
    expect(api.list).toHaveBeenLastCalledWith({
      page: 2,
      per_page: 20,
      collection_type_id: ownership.id,
    });
    const cards = w.findAll("ul.grid > li");
    expect(cards.map((c) => c.find("a").text())).toEqual([
      "Collection 21",
      "Collection 22",
      "Collection 23",
      "Collection 24",
      "Collection 25",
    ]);
  });

  // Audit C-035 : page et filtre étaient perdus au retour d'une collection.
  it("lit et garde le type et la page dans l'adresse", async () => {
    api.list.mockResolvedValue({
      ...page([collection("c1", "Mes DVD", ownership, 1)]),
      total: 45,
      total_pages: 3,
    });
    const { w, router } = await mountView(
      `/collections?type=${ownership.id}&page=2`,
    );
    expect(api.list).toHaveBeenCalledExactlyOnceWith({
      page: 2,
      per_page: 20,
      collection_type_id: ownership.id,
    });
    await pick(w, 0, "Liste d'envies");
    expect(router.currentRoute.value.query).toEqual({ type: wishlist.id });
    expect(api.list).toHaveBeenCalledTimes(2);
    w.findComponent({ name: "ElPagination" }).vm.$emit("current-change", 3);
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({
      type: wishlist.id,
      page: "3",
    });
    w.findAllComponents(ElSelect)[0]!.vm.$emit("update:modelValue", undefined);
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({});
    expect(api.list).toHaveBeenLastCalledWith({ page: 1, per_page: 20 });
  });

  it("sans collection, invite à en créer une", async () => {
    api.list.mockResolvedValue(page([]));
    const { w } = await mountView();
    expect(w.text()).toContain(
      "Aucune collection. Créez-en une pour commencer !",
    );
    expect(w.find("ul").exists()).toBe(false);
    expect(w.text()).toContain("aucune collection");
  });

  it("crée une collection avec le type, le nom et la description saisis, puis recharge la liste", async () => {
    api.list.mockResolvedValue(page([]));
    api.create.mockResolvedValue(collection("c9", "Mes BD", ownership, 0));
    const { w } = await mountView();
    button(w.element, "Nouvelle collection").click();
    await flushPromises();

    await pick(w, 1, "Possession");
    await w.find("#col-name").setValue("Mes BD");
    await w.find("#col-desc").setValue("Albums franco-belges");
    // Le type choisi ouvre ses réglages (types d'item acceptés, tri).
    expect(w.find('[data-test="collection-settings"]').exists()).toBe(true);

    const dialog = body().querySelector(".el-dialog")!;
    button(dialog, "Créer").click();
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith({
      collection_type_id: ownership.id,
      name: "Mes BD",
      description: "Albums franco-belges",
      item_type_ids: [],
      default_sort: "",
      group_by: null,
    });
    expect(message()).toContain("Collection créée");
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(w.findComponent({ name: "ElDialog" }).props("modelValue")).toBe(
      false,
    );
  });

  it("garde le dialogue ouvert et signale l'erreur quand la création échoue", async () => {
    api.list.mockResolvedValue(page([]));
    api.create.mockRejectedValue(new Error("refusé"));
    const { w } = await mountView();
    button(w.element, "Nouvelle collection").click();
    await flushPromises();
    await w.find("#col-name").setValue("Sans type");
    button(body().querySelector(".el-dialog")!, "Créer").click();
    await flushPromises();

    expect(message()).toContain("Erreur");
    expect(w.findComponent({ name: "ElDialog" }).props("modelValue")).toBe(
      true,
    );
    expect(api.list).toHaveBeenCalledOnce();
  });

  it("ouvre l'import, et mène à la collection importée", async () => {
    api.list.mockResolvedValue(page([]));
    const { w, router } = await mountView();
    const dialog = w.findComponent({ name: "CollectionImportDialog" });
    expect(dialog.props("visible")).toBe(false);
    button(w.element, "Importer").click();
    await flushPromises();
    expect(dialog.props("visible")).toBe(true);

    dialog.vm.$emit("imported", "c7");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/collections/c7");
  });

  // Audit U-027 : un échec s'affichait « Aucune collection », avec l'invitation à en créer une.
  it("une liste qui ne se charge pas ne passe pas pour vide ; « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    api.list.mockResolvedValue(
      page([collection("c1", "Mes mangas", ownership, 3)]),
    );
    const { w } = await mountView();
    expect(w.get('[data-test="load-error"]').text()).toContain(
      "Chargement impossible",
    );
    expect(w.text()).not.toContain("Aucune collection");
    expect(w.text()).not.toContain("0 collection");
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.findAll("ul > li")).toHaveLength(1);
  });

  it("charge quand même la liste si les types de collection manquent", async () => {
    api.collectionTypes.mockRejectedValue(new Error("réseau"));
    api.list.mockResolvedValue(
      page([collection("c1", "Mes mangas", ownership, 3)]),
    );
    const { w } = await mountView();
    expect(message()).toContain("Types de collection indisponibles");
    expect(w.findAll("ul > li")).toHaveLength(1);
  });
});
