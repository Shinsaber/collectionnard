import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { defineComponent } from "vue";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ReviewType } from "@/api/types";

const api = vi.hoisted(() => ({ list: vi.fn(), delete: vi.fn() }));
vi.mock("@/api/client", () => ({
  itemTypeApi: {},
  relationTypeApi: {},
  collectionTypeApi: {},
  reviewTypeApi: api,
  extractApiError: (e: unknown) => ({
    message: e instanceof Error ? e.message : "",
  }),
}));

import ReviewTypesView from "./ReviewTypesView.vue";

const BASE = "/admin/review-types";

// La fixture seed-schemas.json ne porte pas les types d'avis : schémas recopiés des paquets
// `books` (ComicReview) et `music` (TrackReview), server/internal/domains/packages/.
const comicReview: ReviewType = {
  id: "f1000000-0000-0000-0000-000000000001",
  name: "ComicReview",
  description: "Critères d'une BD ou d'un manga",
  attributes_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      art: { type: "integer", minimum: 0, maximum: 10 },
      story: { type: "integer", minimum: 0, maximum: 10 },
    },
    "x-description": {
      en: "Criteria of a comic or a manga",
      fr: "Critères d'une BD ou d'un manga",
    },
    "x-labels": {
      en: { art: "Art", story: "Story" },
      fr: { art: "Dessin", story: "Scénario" },
    },
    "x-order": ["story", "art"],
    "x-title": { en: "Comic review", fr: "Avis de BD ou manga" },
  },
  context_relation_type_ids: ["c0000000-0000-0000-0000-000000000013"],
  context_label: { en: "Read in", fr: "Lu dans" },
  created_at: "",
  updated_at: "",
};
const trackReview: ReviewType = {
  id: "f1000000-0000-0000-0000-000000000006",
  name: "TrackReview",
  description: "Note globale d'une piste, sans critère",
  attributes_schema: {
    type: "object",
    additionalProperties: false,
    properties: {},
    "x-description": {
      en: "Overall rating of a track, without criteria",
      fr: "Note globale d'une piste, sans critère",
    },
    "x-labels": { en: {}, fr: {} },
    "x-order": [],
    "x-title": { en: "Track review", fr: "Avis de piste" },
  },
  context_relation_type_ids: [],
  created_at: "",
  updated_at: "",
};
const page = (data: ReviewType[]) => ({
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
  const w = mount(ReviewTypesView, {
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

describe("ReviewTypesView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    ElMessage.closeAll();
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  it("liste les types d'avis et leurs critères dans l'ordre du schéma", async () => {
    api.list.mockResolvedValue(page([comicReview, trackReview]));
    const { w } = await mountView();
    expect(api.list).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    expect(w.find("h1").text()).toBe("Types d'avis");
    expect(w.text()).toContain("2 types");
    const cards = w.findAll("ul li");
    expect(cards).toHaveLength(2);
    expect(cards[0]!.text()).toContain("Avis de BD ou manga");
    expect(cards[0]!.text()).toContain("2 champs : Scénario, Dessin");
    // Une note globale sans critère : pas de liste après le compte.
    expect(cards[1]!.text()).toContain("Avis de piste");
    expect(cards[1]!.text()).toContain("aucun champ");
    expect(cards[1]!.text()).not.toContain(":");
  });

  it("« Nouveau type » ouvre l'éditeur d'un nouveau type", async () => {
    api.list.mockResolvedValue(page([comicReview]));
    const { w, router } = await mountView();
    await w
      .findAll("button")
      .find((b) => b.text() === "Nouveau type")!
      .trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`${BASE}/new`);
  });

  it("supprime un type après confirmation, vide le cache des méta-types et recharge la liste", async () => {
    api.list.mockResolvedValueOnce(page([comicReview, trackReview]));
    api.list.mockResolvedValueOnce(page([comicReview]));
    api.delete.mockResolvedValue(undefined);
    const { w } = await mountView();
    const invalidate = vi.spyOn(useMetaTypes(), "invalidate");
    await w
      .find('button[aria-label="Supprimer : Avis de piste"]')
      .trigger("click");
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      "Supprimer le type « Avis de piste » ?",
    );
    await answer(true);
    expect(api.delete).toHaveBeenCalledWith(trackReview.id);
    expect(invalidate).toHaveBeenCalled();
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(message("success")).toBe("Type supprimé");
    expect(w.text()).not.toContain("Avis de piste");
  });

  it("ne supprime rien quand la confirmation est annulée", async () => {
    api.list.mockResolvedValue(page([comicReview]));
    const { w } = await mountView();
    await w
      .find('button[aria-label="Supprimer : Avis de BD ou manga"]')
      .trigger("click");
    await answer(false);
    expect(api.delete).not.toHaveBeenCalled();
  });

  it("signale un échec du chargement", async () => {
    api.list.mockRejectedValue(new Error("réseau coupé"));
    const { w } = await mountView();
    expect(message("error")).toBe("Chargement impossible : réseau coupé");
    expect(w.findAll("ul li")).toHaveLength(0);
  });

  it("signale un refus de suppression et garde la liste", async () => {
    api.list.mockResolvedValue(page([comicReview]));
    api.delete.mockRejectedValue(new Error("type utilisé par des items"));
    const { w } = await mountView();
    await w
      .find('button[aria-label="Supprimer : Avis de BD ou manga"]')
      .trigger("click");
    await answer(true);
    expect(message("error")).toBe("Erreur : type utilisé par des items");
    expect(message("success")).toBeUndefined();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(w.text()).toContain("Avis de BD ou manga");
  });
});
