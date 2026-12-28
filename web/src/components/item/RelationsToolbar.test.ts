import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Item, ItemRelation } from "@/api/types";
import BatchAddDialog from "@/components/collection/BatchAddDialog.vue";
import RelationsToolbar from "./RelationsToolbar.vue";

const relations = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({
  itemApi: { relations },
  extractApiError: () => ({ message: "" }),
}));
vi.mock("@/stores/metaTypes", () => ({
  useMetaTypes: () => ({
    loadItemTypes: () => Promise.resolve(),
    loadRelationTypes: () => Promise.resolve(),
    itemTypes: [
      { id: "volume", attributes_schema: { "x-label": "Tome {number}" } },
    ],
    relationTypes: [
      {
        id: "contains",
        source_item_type_ids: ["edition"],
        attributes_schema: { "x-completeness": true, "x-sort": ["number"] },
      },
    ],
  }),
}));

const edition = { id: "e1", item_type_id: "edition" } as Item;
const tome = (n: number) =>
  ({
    id: `r${n}`,
    relation_type_id: "contains",
    source_item_id: "e1",
    target_item_id: `t${n}`,
    target_item: {
      id: `t${n}`,
      item_type_id: "volume",
      attributes: { number: n },
    },
    relation_type: {
      attributes_schema: { "x-completeness": true, "x-sort": ["number"] },
    },
    attributes: { number: n },
  }) as unknown as ItemRelation;

function mountToolbar(props: Record<string, unknown> = {}) {
  return mount(RelationsToolbar, {
    props: {
      item: edition,
      relations: [tome(1)],
      total: 1,
      canEdit: false,
      ...props,
    },
    global: { plugins: [ElementPlus], stubs: { BatchAddDialog: true } },
  });
}

describe("RelationsToolbar", () => {
  beforeEach(() => {
    relations.mockReset();
  });

  it("propose toutes les parties de l'item, au-delà de la page affichée", async () => {
    relations
      .mockResolvedValueOnce({ data: [tome(1)], total_pages: 2 })
      .mockResolvedValueOnce({ data: [tome(2)], total_pages: 2 });
    const w = mountToolbar();
    expect(w.text()).not.toContain("Créer une relation"); // un membre ne modifie pas le catalogue
    await w.get('[data-test="add-parts"]').trigger("click");
    await flushPromises();
    expect(relations).toHaveBeenLastCalledWith("e1", {
      relation_type_id: "contains",
      page: 2,
      per_page: 100,
    });
    const dialog = w.findComponent(BatchAddDialog);
    expect(dialog.props("visible")).toBe(true);
    expect(dialog.props("candidates")).toEqual([
      expect.objectContaining({ id: "t1", label: "Tome 1", rank: [1] }),
      expect.objectContaining({ id: "t2", label: "Tome 2", rank: [2] }),
    ]);
    dialog.vm.$emit("added");
    expect(w.emitted("added")).toHaveLength(1);
  });

  it("un item sans parties n'a que la création de relation, pour qui peut l'écrire", async () => {
    const w = mountToolbar({ relations: [], total: 0, canEdit: true });
    expect(w.find('[data-test="add-parts"]').exists()).toBe(false);
    await w.get("button").trigger("click");
    expect(w.emitted("create")).toHaveLength(1);
    expect(
      mountToolbar({ relations: [], total: 0 }).find("button").exists(),
    ).toBe(false);
  });

  it("dit un chargement en échec, sans ouvrir le dialogue", async () => {
    relations.mockRejectedValue(new Error("réseau"));
    const w = mountToolbar();
    await w.get('[data-test="add-parts"]').trigger("click");
    await flushPromises();
    expect(document.querySelector(".el-message--error")).not.toBeNull();
    expect(w.findComponent(BatchAddDialog).props("visible")).toBe(false);
  });
});
