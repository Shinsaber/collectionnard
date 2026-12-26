import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { defineComponent } from "vue";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ItemType, RelationType } from "@/api/types";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  delete: vi.fn(),
  itemTypes: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemTypeApi: { list: api.itemTypes },
  relationTypeApi: { list: api.list, delete: api.delete },
  collectionTypeApi: {},
  reviewTypeApi: {},
  extractApiError: (e: unknown) => ({
    message: e instanceof Error ? e.message : "",
  }),
}));

import RelationTypesView from "./RelationTypesView.vue";

const BASE = "/admin/relation-types";

const fixture = (name: string) => fixtures.find((x) => x.name === name)!;

/** ItemType complet (schéma et x-title), tel que le cache des méta-types le charge. */
function itemType(name: string): ItemType {
  const f = fixture(name);
  return {
    id: f.id,
    name,
    attributes_schema: f.schema as Record<string, unknown>,
    display_order: 100,
    review_type_id: null,
    created_at: "",
    updated_at: "",
  };
}
/** Extrémité telle que la liste des types de relation la joint : sans le x-title du schéma. */
const bare = (name: string): ItemType => ({
  ...itemType(name),
  attributes_schema: { type: "object" },
});

// Extrémités des paquets : published_as (Manga, BD, Roman → Édition), contains_volume (Édition → Tome).
function relationType(
  name: string,
  sources: string[],
  targets: string[],
): RelationType {
  const f = fixture(name);
  return {
    id: f.id,
    name,
    attributes_schema: f.schema as Record<string, unknown>,
    source_item_type_ids: sources.map((s) => fixture(s).id),
    target_item_type_ids: targets.map((s) => fixture(s).id),
    source_item_types: sources.map(bare),
    target_item_types: targets.map(bare),
    created_at: "",
    updated_at: "",
  };
}
const publishedAs = relationType(
  "published_as",
  ["Manga", "Comic", "Novel"],
  ["Edition"],
);
const containsVolume = relationType("contains_volume", ["Edition"], ["Volume"]);

const page = <T>(data: T[]) => ({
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
  const w = mount(RelationTypesView, {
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

describe("RelationTypesView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.itemTypes.mockResolvedValue(
      page(["Manga", "Comic", "Novel", "Edition", "Volume"].map(itemType)),
    );
    ElMessage.closeAll();
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  it("liste les types de relation avec les noms affichés de leurs types source et cible", async () => {
    api.list.mockResolvedValue(page([publishedAs, containsVolume]));
    const { w } = await mountView();
    expect(api.list).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    expect(api.itemTypes).toHaveBeenCalledWith({ page: 1, per_page: 100 });
    expect(w.find("h1").text()).toBe("Types de relations");
    expect(w.text()).toContain("2 types");
    const cards = w.findAll("ul li");
    expect(cards[0]!.text()).toContain("Publiée en");
    expect(cards[0]!.text()).toContain("Manga, BD, Roman → Édition");
    expect(cards[1]!.text()).toContain("Contient le tome");
    expect(cards[1]!.text()).toContain("Édition → Tome");
  });

  it("« Nouveau type » ouvre l'éditeur d'un nouveau type", async () => {
    api.list.mockResolvedValue(page([containsVolume]));
    const { w, router } = await mountView();
    await w
      .findAll("button")
      .find((b) => b.text() === "Nouveau type")!
      .trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`${BASE}/new`);
  });

  it("supprime un type de relation après confirmation, vide le cache et recharge la liste", async () => {
    api.list.mockResolvedValueOnce(page([publishedAs, containsVolume]));
    api.list.mockResolvedValueOnce(page([publishedAs]));
    api.delete.mockResolvedValue(undefined);
    const { w } = await mountView();
    const invalidate = vi.spyOn(useMetaTypes(), "invalidate");
    await w
      .find('button[aria-label="Supprimer : Contient le tome"]')
      .trigger("click");
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      "Supprimer le type de relation « Contient le tome » ?",
    );
    await answer(true);
    expect(api.delete).toHaveBeenCalledWith(containsVolume.id);
    expect(invalidate).toHaveBeenCalled();
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(message("success")).toBe("Type de relation supprimé");
    expect(w.text()).not.toContain("Contient le tome");
  });

  it("ne supprime rien quand la confirmation est annulée", async () => {
    api.list.mockResolvedValue(page([containsVolume]));
    const { w } = await mountView();
    await w
      .find('button[aria-label="Supprimer : Contient le tome"]')
      .trigger("click");
    await answer(false);
    expect(api.delete).not.toHaveBeenCalled();
  });

  it("sans les types d'item, le signale et affiche leurs identifiants techniques", async () => {
    api.itemTypes.mockReset().mockRejectedValue(new Error("réseau coupé"));
    api.list.mockResolvedValue(page([publishedAs]));
    const { w } = await mountView();
    expect(message("error")).toBe("Types d'items indisponibles : réseau coupé");
    expect(w.find("ul li").text()).toContain("Manga, Comic, Novel → Edition");
  });

  // Audit U-027 : un échec laissait une liste vide, sous un message éphémère.
  it("une liste qui ne se charge pas ne passe pas pour vide ; « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau coupé"));
    api.list.mockResolvedValue(page([containsVolume]));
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
    api.list.mockResolvedValue(page([containsVolume]));
    api.delete.mockRejectedValue(new Error("type utilisé par des relations"));
    const { w } = await mountView();
    await w
      .find('button[aria-label="Supprimer : Contient le tome"]')
      .trigger("click");
    await answer(true);
    expect(message("error")).toBe("Erreur : type utilisé par des relations");
    expect(message("success")).toBeUndefined();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(w.text()).toContain("Contient le tome");
  });
});
