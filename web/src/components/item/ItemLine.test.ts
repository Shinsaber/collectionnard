import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import { testRouter } from "../../../tests/router";
import type { Item } from "@/api/types";
import ItemLine from "./ItemLine.vue";

const item = {
  id: "i1",
  item_type_id: "novel",
  item_type: {
    id: "novel",
    name: "Novel",
    attributes_schema: { "x-label": "{title}", "x-title": { fr: "Roman" } },
  },
  attributes: { title: "Métro 2033" },
} as unknown as Item;

const mountLine = (props: Record<string, unknown>) =>
  mount(ItemLine, {
    props,
    slots: { default: "<p>Prêté à Camille</p>" },
    global: { plugins: [testRouter()] },
    attachTo: document.body,
  });

describe("ItemLine", () => {
  it("montre la vignette, le titre et son type en un lien, puis les détails", async () => {
    const w = mountLine({ item, to: "/items/i1" });
    expect(w.get("[aria-hidden='true']").text()).toBe("M");
    expect(w.findAll("a")).toHaveLength(1);
    expect(w.findAll("a > span").map((s) => s.text())).toEqual([
      "Métro 2033",
      "Roman",
    ]);
    expect(w.get("p").text()).toBe("Prêté à Camille");
    await expectAccessible(w, "ItemLine");
    w.unmount();
  });

  it("sans adresse ni type : le titre seul, donné par la page", () => {
    const w = mountLine({ item, label: "Le doublon", untyped: true });
    expect(w.find("a").exists()).toBe(false);
    expect(w.text()).toContain("Le doublon");
    expect(w.text()).not.toContain("Roman");
    w.unmount();
  });

  it("sans item (fiche supprimée) : ni vignette, ni type inventé", () => {
    const w = mountLine({ label: "Item retiré" });
    expect(w.find("[aria-hidden='true']").exists()).toBe(false);
    expect(w.text()).toContain("Item retiré");
    expect(w.text()).toContain("?");
    w.unmount();
  });
});
