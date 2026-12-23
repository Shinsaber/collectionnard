import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElPagination } from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { expectAccessible } from "../../../tests/a11y";
import type { Collection, CollectionItem, ItemType } from "@/api/types";
import CollectionGroupCard from "./CollectionGroupCard.vue";
import CollectionGroups from "./CollectionGroups.vue";
import CollectionItemList from "./CollectionItemList.vue";
import GroupMissing from "./GroupMissing.vue";

vi.mock("@/api/client", () => ({ extractApiError: () => ({ message: "" }) }));

const edition = {
  id: "edition",
  name: "Edition",
  attributes_schema: { "x-label": "{title}" },
} as unknown as ItemType;
const group = (id: string, title: string, owned: number, total: number) => ({
  item: { id, item_type_id: "edition", attributes: { title } },
  owned,
  total,
  lots: owned,
});
const groupsPage = (over = {}) => ({
  data: [group("e1", "Dragon Ball", 30, 42), group("e2", "Akira", 6, 6)],
  total: 2,
  page: 1,
  per_page: 20,
  total_pages: 1,
  options: [edition],
  group_by: "edition",
  without_parent: 3,
  ...over,
});
const lot = {
  id: "l1",
  item_id: "t1",
  quantity: 1,
  attributes: {},
  item: { id: "t1", item_type_id: "volume", attributes: { title: "Tome 1" } },
} as unknown as CollectionItem;

const loadGroups = vi.fn();
const loadLots = vi.fn();

async function mountGroups(
  props: Record<string, unknown> = {},
  path = "/collections/c1",
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push(path);
  const w = mount(CollectionGroups, {
    props: { type: edition, loadGroups, loadLots, ...props },
    global: {
      plugins: [ElementPlus, router],
      stubs: { CollectionItemList: true, GroupMissing: true },
    },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}

describe("CollectionGroups", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    setActivePinia(createPinia());
    loadGroups.mockReset().mockResolvedValue(groupsPage());
    loadLots
      .mockReset()
      .mockResolvedValue({ data: [lot], total: 1, total_pages: 1 });
  });

  it("montre chaque parent et sa complétude, puis les lots sans parent ; rien n'est chargé avant l'ouverture", async () => {
    const { w } = await mountGroups({ query: { search: "x" } });
    expect(loadGroups).toHaveBeenCalledWith({
      search: "x",
      group_by: "edition",
      page: 1,
      per_page: 20,
    });
    const cards = w.findAll('[data-test="group-toggle"]').map((c) => c.text());
    expect(cards).toHaveLength(3);
    expect(cards[0]).toContain("Dragon Ball");
    expect(cards[0]).toContain("30 sur 42");
    expect(cards[1]).toContain("Complet · 6 sur 6");
    expect(cards[2]).toContain("Sans parent de ce type");
    expect(cards[2]).toContain("3 lots");
    expect(loadLots).not.toHaveBeenCalled();
    await expectAccessible(w, "CollectionGroups");
  });

  it("ouvre un groupe, gardé dans l'URL ; la liste reçoit les réglages et rend ses actions", async () => {
    const onEdit = vi.fn();
    const { w, router } = await mountGroups({
      query: { search: "x" },
      collection: { id: "c1" } as Collection,
      lendable: true,
      onEdit,
    });
    const toggle = w.findAll('[data-test="group-toggle"]')[0]!;
    expect(toggle.attributes("aria-expanded")).toBe("false");
    await toggle.trigger("click");
    await flushPromises();
    expect(toggle.attributes("aria-expanded")).toBe("true");
    expect(router.currentRoute.value.query.open).toBe("e1");
    expect(loadLots).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      search: "x",
      parent: "e1",
    });
    const list = w.findComponent(CollectionItemList);
    expect(list.props("items")).toEqual([lot]);
    expect(list.props("lendable")).toBe(true);
    list.vm.$emit("edit", lot);
    expect(onEdit).toHaveBeenCalledWith(lot);

    w.findComponent(GroupMissing).vm.$emit("added");
    expect(w.emitted("added")).toHaveLength(1);

    // Après une écriture, groupes et lots ouverts se relisent.
    await w.setProps({ version: 1 });
    await flushPromises();
    expect(loadGroups).toHaveBeenCalledTimes(2);
    expect(loadLots).toHaveBeenCalledTimes(2);

    // Un nouveau rendu du parent, aux mêmes valeurs, ne relit rien.
    await w.setProps({ query: { search: "x" } });
    await flushPromises();
    expect(loadGroups).toHaveBeenCalledTimes(2);
    expect(loadLots).toHaveBeenCalledTimes(2);
  });

  it("replié depuis son en-tête collé en haut de l'écran, le groupe revient à l'écran", async () => {
    const { w } = await mountGroups({}, "/collections/c1?open=e1");
    const groupe = w.get('[data-test="group"]').element as HTMLElement;
    const bouton = w.get('[data-test="group-toggle"]');
    const scroll = (groupe.scrollIntoView = vi.fn());
    groupe.getBoundingClientRect = () => ({ top: -400 }) as DOMRect;
    bouton.element.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    await bouton.trigger("click");
    await flushPromises();
    expect(scroll).toHaveBeenCalledTimes(1);
    // L'ouvrir ne déplace rien.
    await bouton.trigger("click");
    await flushPromises();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("rouvre ce que dit l'URL ; ni manquants ni achèvement hors de ma collection", async () => {
    const { w } = await mountGroups({}, "/collections/c1?open=none,e1");
    expect(loadLots).toHaveBeenCalledWith(
      expect.objectContaining({ parent: "none", group_by: "edition" }),
    );
    expect(w.findAllComponents(CollectionItemList)).toHaveLength(2);
    expect(w.findComponent(GroupMissing).exists()).toBe(false);
  });

  it("pagine les groupes ; les lots sans parent viennent à la dernière page", async () => {
    loadGroups.mockResolvedValue(groupsPage({ total: 25, total_pages: 2 }));
    const { w } = await mountGroups();
    expect(w.findAllComponents(CollectionGroupCard)).toHaveLength(2);
    w.findAllComponents(ElPagination)
      .slice(-1)[0]!
      .vm.$emit("current-change", 2);
    await flushPromises();
    expect(loadGroups).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2 }),
    );
    expect(w.findAllComponents(CollectionGroupCard)).toHaveLength(3);
    // La dernière page se vide : retour à la précédente.
    loadGroups
      .mockResolvedValueOnce(groupsPage({ data: [], total: 20 }))
      .mockResolvedValue(groupsPage({ total: 20 }));
    await w.setProps({ version: 1 });
    await flushPromises();
    expect(loadGroups).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1 }),
    );
  });

  it("aucun groupe ne correspond, ou le chargement échoue", async () => {
    loadGroups.mockResolvedValue(
      groupsPage({ data: [], total: 0, total_pages: 0, without_parent: 0 }),
    );
    expect(
      (await mountGroups()).w.find('[data-test="groups-empty"]').exists(),
    ).toBe(true);
    loadGroups.mockRejectedValueOnce(new Error("réseau"));
    const { w } = await mountGroups();
    expect(w.find('[role="alert"]').exists()).toBe(true);
    await w.get("button").trigger("click");
    await flushPromises();
    expect(w.find('[role="alert"]').exists()).toBe(false);
  });
});

describe("CollectionGroupCard", () => {
  it("un échec du chargement des lots se dit dans le groupe", async () => {
    loadGroups.mockReset().mockResolvedValue(groupsPage());
    loadLots.mockReset().mockRejectedValue(new Error("réseau"));
    const { w } = await mountGroups({}, "/collections/c1?open=e1");
    const body = w.get('[data-test="group-body"]');
    expect(body.find('[role="alert"]').exists()).toBe(true);
    expect(body.findComponent(CollectionItemList).exists()).toBe(false);
  });
});
