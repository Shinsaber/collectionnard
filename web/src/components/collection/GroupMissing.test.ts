import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import type { Collection } from "@/api/types";
import BatchAddDialog from "./BatchAddDialog.vue";
import GroupMissing from "./GroupMissing.vue";

const api = vi.hoisted(() => ({
  relations: vi.fn(),
  ownedAmong: vi.fn(),
  itemTypes: vi.fn(),
  relationTypes: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemApi: { relations: api.relations, ownedAmong: api.ownedAmong },
  itemTypeApi: { list: api.itemTypes },
  relationTypeApi: { list: api.relationTypes },
  extractApiError: () => ({ message: "" }),
}));

const page = (data: unknown[]) => ({
  data,
  total: data.length,
  total_pages: 1,
});
const collection = (over: Record<string, unknown> = {}) =>
  ({
    id: "c1",
    name: "Mes mangas",
    item_type_ids: [],
    collection_type: { attributes_schema: { type: "object" } },
    ...over,
  }) as unknown as Collection;

async function mountMissing(c = collection()) {
  const w = mount(GroupMissing, {
    props: {
      parent: { id: "e1", item_type_id: "edition", attributes: {} },
      collection: c,
      version: 0,
    },
    global: {
      plugins: [ElementPlus],
      stubs: { BatchAddDialog: true, RouterLink: RouterLinkStub },
    },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
const links = (w: Awaited<ReturnType<typeof mountMissing>>) =>
  w.findAllComponents(RouterLinkStub).map((l) => l.text());

describe("GroupMissing", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.itemTypes.mockResolvedValue(
      page([
        { id: "volume", attributes_schema: { "x-label": "Tome {number}" } },
      ]),
    );
    api.relationTypes.mockResolvedValue(
      page([
        {
          id: "contains",
          source_item_type_ids: ["edition"],
          attributes_schema: { "x-completeness": true, "x-sort": ["number"] },
        },
      ]),
    );
    api.relations.mockResolvedValue(
      page(
        [1, 2, 3].map((n) => ({
          id: `r${n}`,
          relation_type_id: "contains",
          source_item_id: "e1",
          target_item_id: `t${n}`,
          target_item: {
            id: `t${n}`,
            item_type_id: "volume",
            attributes: { number: n },
          },
          attributes: { number: n },
        })),
      ),
    );
    // Le tome 1 est ici ; le 2, seulement dans une autre collection : il manque.
    api.ownedAmong.mockResolvedValue([
      { item_id: "t1", collections: [{ id: "c1", name: "x", quantity: 1 }] },
      { item_id: "t2", collections: [{ id: "c9", name: "y", quantity: 1 }] },
    ]);
  });

  it("nomme les manquants, et propose de les ajouter ici", async () => {
    const w = await mountMissing();
    expect(w.text()).toContain("Il manque 2 items");
    expect(links(w)).toEqual(["Tome 2", "Tome 3"]);
    await expectAccessible(w, "GroupMissing");

    await w.get('[data-test="group-complete"]').trigger("click");
    const dialog = w.findComponent(BatchAddDialog);
    expect(dialog.props("visible")).toBe(true);
    expect(dialog.props("into")).toEqual(collection());
    expect(dialog.props("candidates").map((c) => c.id)).toEqual(["t2", "t3"]);
    dialog.vm.$emit("added");
    expect(w.emitted("added")).toHaveLength(1);
  });

  it("les met en liste de souhaits, sans faire relire la collection", async () => {
    const w = await mountMissing();
    await w.get('[data-test="group-wish"]').trigger("click");
    const dialog = w.findComponent(BatchAddDialog);
    expect(dialog.props("wishlists")).toBe(true);
    expect(dialog.props("into")).toBeUndefined();
    dialog.vm.$emit("added");
    expect(w.emitted("added")).toBeUndefined();
  });

  it("n'offre que ce que la collection permet", async () => {
    const refusing = await mountMissing(
      collection({ item_type_ids: ["film"] }),
    );
    expect(refusing.find('[data-test="group-complete"]').exists()).toBe(false);
    expect(refusing.find('[data-test="group-wish"]').exists()).toBe(true);
    const wishlist = await mountMissing(
      collection({
        collection_type: { attributes_schema: { "x-reservable": true } },
      }),
    );
    expect(wishlist.find('[data-test="group-wish"]').exists()).toBe(false);
  });

  it("un échec se dit et se réessaie", async () => {
    api.relations.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountMissing();
    expect(w.find('[role="alert"]').exists()).toBe(true);
    await w.get("button").trigger("click");
    await flushPromises();
    expect(links(w)).toHaveLength(2);
  });
});
