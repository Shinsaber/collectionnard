import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, h, watch, type Ref } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { readQuery, useQueryState } from "./useQueryState";

/** Page de test : un onglet et une page tenus dans l'URL, gardés ici pour que le test les lise et les change. */
let state: { tab: Ref<string>; page: Ref<number> };
/** Pages demandées : une vue recharge sa liste quand l'état change. */
let loads: number[] = [];
const Page = defineComponent({
  setup() {
    state = {
      tab: useQueryState("tab", "items"),
      page: useQueryState("page", 1),
    };
    watch(state.page, (p) => loads.push(p));
    return () => h("div");
  },
});

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/c/:id", component: Page },
      { path: "/items/:id", component: { render: () => h("div") } },
    ],
  });
  await router.push(path);
  const w = mount({ render: () => h(Page) }, { global: { plugins: [router] } });
  await flushPromises();
  return { w, router };
}

describe("readQuery", () => {
  it.each([
    [{ page: "3" }, "page", 1, 3],
    [{ page: "0" }, "page", 1, 1],
    [{ page: "abc" }, "page", 1, 1],
    [{ page: "2.5" }, "page", 1, 1],
    [{ tab: ["stats", "items"] }, "tab", "items", "stats"],
    [{ tab: "" }, "tab", "items", "items"],
    [{}, "tab", "items", "items"],
  ])("%o %s → %s", (query, key, fallback, value) => {
    expect(readQuery(query, key, fallback as string | number)).toBe(value);
  });
});

// Audit U-029 : recherche, tri, page et onglet étaient des `ref` locales, perdues au retour depuis une fiche.
describe("useQueryState", () => {
  it("lit l'état dans la requête à la création", async () => {
    await mountAt("/c/1?tab=stats&page=3");
    expect(state.tab.value).toBe("stats");
    expect(state.page.value).toBe(3);
  });

  it("écrit chaque changement par `replace`, et retire une valeur égale au défaut", async () => {
    const { router } = await mountAt("/c/1?q=tintin");
    const before = router.options.history.state.position;
    state.page.value = 4;
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/c/1?q=tintin&page=4");
    expect(router.options.history.state.position).toBe(before);
    state.page.value = 1;
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/c/1?q=tintin");
  });

  it("garde deux changements du même tour", async () => {
    const { router } = await mountAt("/c/1?page=3");
    state.tab.value = "stats";
    state.page.value = 1;
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ tab: "stats" });
  });

  // Une vue qui recharge quand sa page change (audit C-035) ne doit pas le faire en partant.
  it("ne bouge plus quand on quitte la page, mais suit une autre fiche de la même page", async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: "/c/:id", component: Page },
        { path: "/items/:id", component: { render: () => h("div") } },
      ],
    });
    await router.push("/c/1?page=3");
    mount(RouterView, { global: { plugins: [router] } });
    await flushPromises();
    loads = [];
    await router.push("/c/2?page=2");
    await flushPromises();
    expect(loads).toEqual([2]);
    await router.push("/items/9");
    await flushPromises();
    expect(loads).toEqual([2]);
  });

  it("suit l'URL quand elle change sans la page (retour arrière)", async () => {
    const { router } = await mountAt("/c/1");
    await router.push("/c/1?tab=stats&page=2");
    await flushPromises();
    expect(state.tab.value).toBe("stats");
    expect(state.page.value).toBe(2);
  });
});
