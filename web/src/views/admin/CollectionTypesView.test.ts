import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { defineComponent } from "vue";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { useMetaTypes } from "@/stores/metaTypes";
import type { CollectionType } from "@/api/types";

const api = vi.hoisted(() => ({ list: vi.fn(), delete: vi.fn() }));
vi.mock("@/api/client", () => ({
  itemTypeApi: {},
  relationTypeApi: {},
  collectionTypeApi: api,
  reviewTypeApi: {},
  extractApiError: (e: unknown) => ({
    message: e instanceof Error ? e.message : "",
  }),
}));

import CollectionTypesView from "./CollectionTypesView.vue";

const BASE = "/admin/collection-types";

function collectionType(name: string): CollectionType {
  const f = fixtures.find((x) => x.name === name)!;
  return {
    id: f.id,
    name,
    description: `Description de ${name}`,
    attributes_schema: f.schema as Record<string, unknown>,
    item_type_ids: [],
    created_at: "",
    updated_at: "",
  };
}
const ownership = collectionType("Ownership");
const wishlist = collectionType("Wishlist");
const page = (data: CollectionType[]) => ({
  data,
  total: data.length,
  page: 1,
  per_page: 20,
  total_pages: 1,
});

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/:any(.*)*",
        component: defineComponent({ template: "<div />" }),
      },
    ],
  });
  await router.push(BASE);
  const w = mount(CollectionTypesView, {
    global: { plugins: [ElementPlus, router] },
  });
  await flushPromises();
  return { w, router };
}

/** Répond à la boîte de confirmation (ElMessageBox, montée dans `body`). */
async function answer(confirmed: boolean) {
  await flushPromises();
  const btns = document.querySelector(".el-message-box__btns")!;
  (
    btns.querySelector(
      confirmed ? ".el-button--danger" : "button:first-child",
    ) as HTMLButtonElement
  ).click();
  await flushPromises();
}
const message = (type: "error" | "success") =>
  document.querySelector(`.el-message--${type}`)?.textContent?.trim();
const columns = (w: Awaited<ReturnType<typeof mountView>>["w"]) =>
  w
    .findAllComponents({ name: "ElTableColumn" })
    .map((c) => String(c.props("label") ?? ""));

describe("CollectionTypesView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    ElMessage.closeAll();
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  it("liste les types de collection et leurs champs contextuels, sans colonne d'ordre", async () => {
    api.list.mockResolvedValue(page([ownership, wishlist]));
    const { w } = await mountView();
    expect(api.list).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    expect(w.find("h1").text()).toBe("Types de collections");
    expect(w.text()).toContain("2 types");
    expect(columns(w)).toContain("Champs contextuels");
    expect(columns(w)).not.toContain("Ordre");
    const text = w.text();
    expect(text).toContain("Possession");
    expect(text).toContain("Liste d'envies");
    expect(text).toMatch(/6 champs : État physique, /);
    expect(w.find("ul").text()).not.toContain("#");
  });

  it("« Nouveau type » ouvre l'éditeur d'un nouveau type", async () => {
    api.list.mockResolvedValue(page([ownership]));
    const { w, router } = await mountView();
    await w
      .findAll("button")
      .find((b) => b.text() === "Nouveau type")!
      .trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`${BASE}/new`);
  });

  it("supprime un type après confirmation, vide le cache des méta-types et recharge la liste", async () => {
    api.list.mockResolvedValueOnce(page([ownership, wishlist]));
    api.list.mockResolvedValueOnce(page([ownership]));
    api.delete.mockResolvedValue(undefined);
    const { w } = await mountView();
    const invalidate = vi.spyOn(useMetaTypes(), "invalidate");
    await w
      .find(`button[aria-label="Supprimer : Liste d'envies"]`)
      .trigger("click");
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      "Supprimer le type « Liste d'envies » ?",
    );
    await answer(true);
    expect(api.delete).toHaveBeenCalledWith(wishlist.id);
    expect(invalidate).toHaveBeenCalled();
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(message("success")).toBe("Type supprimé");
    expect(w.text()).not.toContain("Liste d'envies");
  });

  it("ne supprime rien quand la confirmation est annulée", async () => {
    api.list.mockResolvedValue(page([ownership]));
    const { w } = await mountView();
    await w
      .find('button[aria-label="Supprimer : Possession"]')
      .trigger("click");
    await answer(false);
    expect(api.delete).not.toHaveBeenCalled();
  });

  // Audit U-027 : un échec laissait une liste vide, sous un message éphémère.
  it("une liste qui ne se charge pas ne passe pas pour vide ; « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau coupé"));
    api.list.mockResolvedValue(page([ownership]));
    const { w } = await mountView();
    expect(w.get('[data-test="load-error"]').text()).toContain("réseau coupé");
    expect(w.text()).not.toContain("0 type");
    expect(w.findAll("ul li")).toHaveLength(0);
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.findAll("ul li")).toHaveLength(1);
  });

  it("signale un refus de suppression et garde la liste", async () => {
    api.list.mockResolvedValue(page([ownership]));
    api.delete.mockRejectedValue(new Error("type utilisé par des collections"));
    const { w } = await mountView();
    await w
      .find('button[aria-label="Supprimer : Possession"]')
      .trigger("click");
    await answer(true);
    expect(message("error")).toBe("Erreur : type utilisé par des collections");
    expect(message("success")).toBeUndefined();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(w.text()).toContain("Possession");
  });
});
