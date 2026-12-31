import { afterEach, describe, expect, it } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createMemoryHistory, createRouter } from "vue-router";
import { defineComponent } from "vue";
import { expectAccessible } from "../../../tests/a11y";
import ItemList from "./ItemList.vue";
import type { Item } from "@/api/types";

const Empty = defineComponent({ template: "<div />" });

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: Empty }],
  });
}

const item: Item = {
  id: "e1",
  item_type_id: "b1",
  item_type: {
    id: "b1",
    name: "Series",
    attributes_schema: { "x-label": "{title}" },
  } as unknown as Item["item_type"],
  attributes: { title: "Breaking Bad" },
  tags: [
    { id: "t1", name: "drama" },
    { id: "t2", name: "thriller" },
  ] as Item["tags"],
  created_at: "2026-10-11T00:00:00Z",
  updated_at: "2026-10-11T00:00:00Z",
};

describe("ItemList", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  // Retour du 2026-12-30 : les cartes du mobile n'avaient aucune des actions du tableau.
  it("donne aux cartes du mobile les actions du tableau, selon les droits", async () => {
    const router = makeRouter();
    await router.push("/items");
    const w = mount(ItemList, {
      props: {
        items: [item],
        loading: false,
        canEdit: true,
        canDelete: true,
        emptyText: "-",
      },
      global: { plugins: [ElementPlus, router] },
      attachTo: document.body,
    });
    const menu = w.get('ul [data-test="item-actions"]');
    expect(menu.attributes("aria-label")).toBe("Actions sur « Breaking Bad »");
    await expectAccessible(w.get("ul"), "Cartes du catalogue");
    const click = async (test: string) => {
      await menu.trigger("click");
      await flushPromises();
      document.body
        .querySelector<HTMLElement>(`[data-test="${test}"]`)!
        .click();
      await flushPromises();
    };
    await click("item-edit");
    expect(w.emitted("edit")).toEqual([[item]]);
    await click("item-delete");
    expect(w.emitted("remove")).toEqual([[item]]);
    expect(router.currentRoute.value.path).toBe("/items");
    await click("item-graph");
    expect(router.currentRoute.value.path).toBe("/items/e1/graph");

    await w.setProps({ canDelete: false });
    expect(document.body.querySelector('[data-test="item-delete"]')).toBeNull();
    await w.setProps({ canEdit: false });
    expect(w.find('[data-test="item-actions"]').exists()).toBe(false);
    w.unmount();
  });

  it("rend chaque item en carte-lien sur mobile, avec libellé et tags", () => {
    const w = mount(ItemList, {
      props: { items: [item], loading: false, canEdit: false, emptyText: "-" },
      global: { plugins: [ElementPlus, makeRouter()] },
    });
    const card = w.find("ul a");
    expect(card.attributes("href")).toBe("/items/e1");
    // Retour du 2026-12-30 : titre, puis type, dans le même ordre que le tableau.
    expect(card.findAll("div > span").map((s) => s.text())).toEqual([
      "BB",
      "Breaking Bad",
      "Series",
      "drama, thriller",
    ]);
    // Pas d'image : initiales décoratives à la place de la jaquette.
    expect(card.find("[aria-hidden='true']").text()).toBe("BB");
  });

  it("affiche le message vide fourni quand il n'y a aucun résultat", () => {
    const w = mount(ItemList, {
      props: {
        items: [],
        loading: false,
        canEdit: false,
        emptyText: "Aucun item ne correspond à ces critères.",
      },
      global: { plugins: [ElementPlus, makeRouter()] },
    });
    expect(w.find("ul li").text()).toBe(
      "Aucun item ne correspond à ces critères.",
    );
  });
});
