import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { expectAccessible } from "../../../tests/a11y";
import type { Item } from "@/api/types";
import ItemBreadcrumb from "./ItemBreadcrumb.vue";

const item = {
  id: "e1",
  item_type_id: "t1",
  item_type: {
    id: "t1",
    name: "Series",
    attributes_schema: { "x-title": { fr: "Série" } },
  },
  attributes: {},
  tags: [],
} as unknown as Item;

describe("ItemBreadcrumb", () => {
  it("mène au catalogue, puis au catalogue filtré sur le type ; la fiche est la page courante", async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
    });
    const w = mount(ItemBreadcrumb, {
      props: { item, title: "Breaking Bad" },
      global: { plugins: [router] },
      attachTo: document.body,
    });
    const links = w.findAll("a");
    expect(links.map((a) => [a.text(), a.attributes("href")])).toEqual([
      ["Catalogue", "/items"],
      ["Série", "/items?item_type_id=t1"],
    ]);
    expect(w.get('[aria-current="page"]').text()).toBe("Breaking Bad");
    expect(w.get("nav").attributes("aria-label")).toBeTruthy();
    await expectAccessible(w, "ItemBreadcrumb");
    w.unmount();
  });
});
