import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { defineComponent } from "vue";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ItemType } from "@/api/types";

const api = vi.hoisted(() => ({ list: vi.fn(), delete: vi.fn() }));
vi.mock("@/api/client", () => ({
  itemTypeApi: api,
  relationTypeApi: {},
  collectionTypeApi: {},
  reviewTypeApi: {},
  extractApiError: (e: unknown) => ({
    message: e instanceof Error ? e.message : "",
  }),
}));

import ItemTypesView from "./ItemTypesView.vue";

const BASE = "/admin/item-types";

function itemType(name: string, order: number): ItemType {
  const f = fixtures.find((x) => x.name === name)!;
  return {
    id: f.id,
    name,
    description: `Description de ${name}`,
    attributes_schema: f.schema as Record<string, unknown>,
    display_order: order,
    review_type_id: null,
    created_at: "",
    updated_at: "",
  };
}
const edition = itemType("Edition", 20);
const volume = itemType("Volume", 30);
const page = (data: ItemType[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

async function mountView(path = BASE) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/:any(.*)*",
        component: defineComponent({ template: "<div />" }),
      },
    ],
  });
  await router.push(path);
  const w = mount(ItemTypesView, {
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

describe("ItemTypesView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    ElMessage.closeAll();
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  it("liste les types d'item avec leur ordre, leur nom affiché et les champs du schéma", async () => {
    api.list.mockResolvedValue(page([edition, volume]));
    const { w } = await mountView();
    expect(api.list).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    expect(w.find("h1").text()).toBe("Types d'items");
    expect(w.text()).toContain("2 types");
    const text = w.text();
    expect(text).toContain("Édition");
    expect(text).toContain("Tome");
    // x-description du schéma l'emporte sur la description technique.
    expect(text).toContain("Livre qu'on possède : tome, album");
    expect(text).not.toContain("Description de Volume");
    expect(text).toMatch(/15 champs : Numéro, Titre, Sous-titre/);
    expect(w.find("ul").text()).toContain("#30");
  });

  it("« Nouveau type » ouvre l'éditeur d'un nouveau type", async () => {
    api.list.mockResolvedValue(page([volume]));
    const { w, router } = await mountView();
    await w
      .findAll("button")
      .find((b) => b.text() === "Nouveau type")!
      .trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`${BASE}/new`);
  });

  it("supprime un type après confirmation, vide le cache des méta-types et recharge la liste", async () => {
    api.list.mockResolvedValueOnce(page([edition, volume]));
    api.list.mockResolvedValueOnce(page([edition]));
    api.delete.mockResolvedValue(undefined);
    const { w } = await mountView();
    const invalidate = vi.spyOn(useMetaTypes(), "invalidate");
    await w.find('button[aria-label="Supprimer : Tome"]').trigger("click");
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      "Supprimer le type « Tome » ?",
    );
    await answer(true);
    expect(api.delete).toHaveBeenCalledWith(volume.id);
    expect(invalidate).toHaveBeenCalled();
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(message("success")).toBe("Type supprimé");
    expect(w.text()).not.toContain("Tome");
  });

  it("ne supprime rien quand la confirmation est annulée", async () => {
    api.list.mockResolvedValue(page([volume]));
    const { w } = await mountView();
    await w.find('button[aria-label="Supprimer : Tome"]').trigger("click");
    await answer(false);
    expect(api.delete).not.toHaveBeenCalled();
    expect(api.list).toHaveBeenCalledTimes(1);
  });

  it("charge la page demandée dans la pagination", async () => {
    api.list.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(page(p === 2 ? [volume] : [edition], 21, p)),
    );
    const { w } = await mountView();
    const second = w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!;
    await second.trigger("click");
    await flushPromises();
    expect(api.list).toHaveBeenLastCalledWith({ page: 2, per_page: 20 });
    expect(w.text()).toContain("Tome");
    expect(w.text()).not.toContain("Édition");
  });

  // Audit U-029 : la page de la liste était perdue au retour de l'éditeur.
  it("reprend la page de l'URL et y écrit la page choisie", async () => {
    api.list.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(page(p === 2 ? [volume] : [edition], 41, p)),
    );
    const { w, router } = await mountView(`${BASE}?page=2`);
    expect(api.list).toHaveBeenCalledWith({ page: 2, per_page: 20 });
    expect(w.text()).toContain("Tome");
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "3")!
      .trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe(`${BASE}?page=3`);
  });

  it("revient à la page précédente quand la suppression vide la dernière", async () => {
    const editions = Array.from({ length: 20 }, (_, i) => ({
      ...edition,
      id: `${edition.id}-${i}`,
    }));
    const pages: Record<number, ReturnType<typeof page>> = {
      1: page(editions, 21, 1),
      2: page([volume], 21, 2),
    };
    api.list.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(pages[p]!),
    );
    api.delete.mockResolvedValue(undefined);
    const { w } = await mountView();
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    pages[1] = page(editions, 20, 1);
    pages[2] = page([], 20, 2);
    await w.find('button[aria-label="Supprimer : Tome"]').trigger("click");
    await answer(true);
    expect(api.list).toHaveBeenLastCalledWith({ page: 1, per_page: 20 });
    expect(w.findAll("ul li")).toHaveLength(20);
  });

  // Audit U-027 : un échec laissait une liste vide, sous un message éphémère.
  it("une liste qui ne se charge pas ne passe pas pour vide ; « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau coupé"));
    api.list.mockResolvedValue(page([volume]));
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
    api.list.mockResolvedValue(page([volume]));
    api.delete.mockRejectedValue(new Error("type utilisé par des items"));
    const { w } = await mountView();
    await w.find('button[aria-label="Supprimer : Tome"]').trigger("click");
    await answer(true);
    expect(api.delete).toHaveBeenCalledWith(volume.id);
    expect(message("error")).toBe("Erreur : type utilisé par des items");
    expect(message("success")).toBeUndefined();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(w.text()).toContain("Tome");
  });
});
