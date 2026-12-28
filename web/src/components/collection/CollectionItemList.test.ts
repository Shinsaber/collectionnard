import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { expectAccessible } from "../../../tests/a11y";
import type { CollectionItem } from "@/api/types";
import { useLotSelection } from "@/composables/useLotSelection";
import CollectionItemList from "./CollectionItemList.vue";

function lot(quantity: number): CollectionItem {
  return {
    id: `l${quantity}`,
    collection_id: "c1",
    item_id: "e1",
    quantity,
    attributes: {},
    created_at: "",
    updated_at: "",
  };
}

/** Libellés des colonnes déclarées (jsdom ne dessine pas l'en-tête d'ElTable). */
function columns(w: ReturnType<typeof mountList>): string[] {
  return w
    .findAllComponents({ name: "ElTableColumn" })
    .map((c) => String(c.props("label") ?? ""));
}

function mountList(items: CollectionItem[]) {
  return mount(CollectionItemList, {
    props: { items, schema: { type: "object" }, loading: false },
    global: { plugins: [ElementPlus], stubs: { RouterLink: true } },
  });
}

describe("CollectionItemList (P7-1)", () => {
  it("masque la colonne « Qté » quand chaque lot compte un exemplaire", () => {
    const w = mountList([lot(1)]);
    expect(columns(w)).not.toContain("Qté");
    expect(w.find('[data-test="lot-quantity-cell"]').exists()).toBe(false);
  });

  it("montre la quantité dès qu'un lot en compte plusieurs", () => {
    const w = mountList([lot(1), lot(3)]);
    expect(columns(w)).toContain("Qté");
    expect(w.text()).toContain("3 exemplaires"); // pastille des cartes mobiles
  });

  // Retour du mainteneur du 2026-12-23 : dans un groupe, des lignes à toute largeur, sans tableau.
  it("dans un groupe, des lignes au lieu du tableau, avec les mêmes actions", async () => {
    const w = mountList([lot(1), lot(3)]);
    await w.setProps({ nested: true });
    expect(w.findComponent({ name: "ElTable" }).exists()).toBe(false);
    expect(w.findAll('[data-test="lot-card"]')).toHaveLength(2);
    await w.findAll('[data-test="lot-edit"]')[1]!.trigger("click");
    expect(w.emitted("edit")).toEqual([[lot(3)]]);
    document.body.appendChild(w.element); // axe ne lit que ce qui est dans la page
    await expectAccessible(w, "CollectionItemList");
    w.unmount();
  });

  it("en sélection, une case par lot à la place des actions, et une pour la page", async () => {
    const selection = useLotSelection();
    const w = mountList([lot(1), lot(3)]);
    expect(w.find('[data-test="select-card"]').exists()).toBe(false);
    await w.setProps({ selection });
    selection.setActive(true);
    await nextTick();
    expect(w.find('[data-test="lot-actions"]').exists()).toBe(false);
    await w.find('[data-test="select-card"]').setValue(true);
    expect([...selection.lots.keys()]).toEqual(["l1"]);
    await w.find('label input[type="checkbox"]').trigger("change"); // toute la page (cartes)
    expect(selection.count).toBe(2);
    await w.findAll('[data-test="select-row"]')[0]!.trigger("change");
    expect([...selection.lots.keys()]).toEqual(["l3"]);
  });
});
