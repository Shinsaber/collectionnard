import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createRouter, createWebHistory, type Router } from "vue-router";
import { testRouter } from "../../tests/router";
import { useStepHistory } from "./useStepHistory";

const NAMES = ["search", "selection", "simulation"];

async function page(router: Router, url: string, max = 2) {
  const reachable = ref(max);
  let api!: ReturnType<typeof useStepHistory>;
  await router.push("/items");
  await router.push(url);
  const w = mount(
    defineComponent({
      setup() {
        api = useStepHistory(NAMES, () => reachable.value);
        return () => null;
      },
    }),
    { global: { plugins: [router] } },
  );
  await flushPromises();
  return { w, api, reachable };
}

describe("useStepHistory", () => {
  let router: Router;
  beforeEach(() => {
    router = testRouter();
  });
  const url = () => router.currentRoute.value.fullPath;

  it("une entrée par étape, et la requête de la page gardée", async () => {
    const { api } = await page(router, "/import?connector=novels");
    await api.next(1);
    await api.next(2);
    expect(url()).toBe("/import?connector=novels&step=simulation");
    expect(api.step.value).toBe(2);
    router.back();
    await flushPromises();
    expect(api.step.value).toBe(1);
    router.back();
    await flushPromises();
    expect(api.step.value).toBe(0);
    expect(url()).toBe("/import?connector=novels");
  });

  it("une étape hors d'atteinte (page rechargée) ramène à la dernière possible, adresse comprise", async () => {
    const { api, reachable } = await page(router, "/import?step=simulation", 0);
    expect(api.step.value).toBe(0);
    expect(url()).toBe("/import");
    reachable.value = 2;
    await api.next(2);
    reachable.value = 1; // la simulation n'est plus à jour
    await flushPromises();
    expect(api.step.value).toBe(1);
    expect(url()).toBe("/import?step=selection");
  });

  it("une étape inconnue vaut la première ; quitter la page ne change pas d'étape", async () => {
    const { api } = await page(router, "/import?step=nimporte");
    expect(api.step.value).toBe(0);
    await api.next(1);
    await router.push("/items");
    await flushPromises();
    expect(api.step.value).toBe(1);
    expect(url()).toBe("/items");
  });

  it("« Retour » de la page suit l'historique du navigateur quand l'entrée d'avant est la bonne", async () => {
    router = createRouter({
      history: createWebHistory(),
      routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
    });
    const { api } = await page(router, "/import");
    const goBack = vi.spyOn(router, "back");
    await api.next(1);
    api.back();
    await vi.waitFor(() => expect(api.step.value).toBe(0));
    expect(goBack).toHaveBeenCalledOnce();

    // Étape sautée : pas d'entrée pour la précédente, elle remplace la courante.
    await api.next(2);
    api.back();
    await vi.waitFor(() => expect(api.step.value).toBe(1));
    expect(goBack).toHaveBeenCalledOnce();
  });
});
