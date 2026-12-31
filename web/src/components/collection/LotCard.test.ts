import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import type { CollectionItem } from "@/api/types";
import LotCard from "./LotCard.vue";

const lot = {
  id: "l1",
  collection_id: "c1",
  item_id: "t1",
  quantity: 2,
  attributes: { condition: "Neuf" },
  item: {
    id: "t1",
    item_type_id: "volume",
    item_type: {
      id: "volume",
      name: "Volume",
      attributes_schema: { "x-label": "{title}", "x-title": { fr: "Tome" } },
    },
    attributes: { title: "Tome 1" },
  },
} as unknown as CollectionItem;
const schema = {
  type: "object",
  properties: { condition: { type: "string" }, price: { type: "number" } },
  "x-labels": { fr: { condition: "État", price: "Prix" } },
};

const mountCard = (props: Record<string, unknown> = {}) =>
  mount(LotCard, {
    props: { lot, schema, commands: ["remove"], linkItems: true, ...props },
    global: {
      plugins: [ElementPlus],
      stubs: { RouterLink: { template: "<a href='#'><slot /></a>" } },
    },
  });

describe("LotCard", () => {
  it("montre l'item, ses exemplaires et les seuls attributs renseignés", () => {
    const w = mountCard();
    expect(w.text()).toContain("Tome 1");
    // Retour du 2026-12-30 : le type aussi hors d'un groupe, dans le lien du titre, en haut de la carte.
    expect(w.findAll("a > span").map((s) => s.text())).toEqual([
      "Tome 1",
      "Tome",
    ]);
    expect(w.text()).toContain("2 exemplaires");
    expect(w.text()).toContain("État :");
    expect(w.text()).not.toContain("Prix");
    expect(w.find('[data-test="lot-edit"]').exists()).toBe(false);
  });

  it("en ligne dans un groupe : type de l'item et bouton « Modifier » qui nomme le lot", async () => {
    const w = mountCard({ nested: true });
    expect(w.findAll("a > span").map((s) => s.text())).toEqual([
      "Tome 1",
      "Tome",
    ]);
    const edit = w.get('[data-test="lot-edit"]');
    expect(edit.attributes("aria-label")).toContain("Tome 1");
    await edit.trigger("click");
    expect(w.emitted("command")).toEqual([["edit"]]);
  });

  it("en lecture seule : aucune action, ni lien si la fiche n'est pas ouverte au lecteur", () => {
    const w = mountCard({ nested: true, readonly: true, linkItems: false });
    expect(w.find('[data-test="lot-edit"]').exists()).toBe(false);
    expect(w.find('[data-test="lot-actions"]').exists()).toBe(false);
    expect(w.find("a").exists()).toBe(false);
  });
});
