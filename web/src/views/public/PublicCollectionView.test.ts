import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import type {
  CollectionItem,
  CollectionType,
  Item,
  ItemType,
  PublicCollection,
} from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import PublicCollectionView from "./PublicCollectionView.vue";

const api = vi.hoisted(() => ({
  collection: vi.fn(),
  items: vi.fn(),
  groups: vi.fn(),
  stats: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  publicApi: api,
  extractApiError: () => ({ message: "" }),
}));
// ECharts (≈ 2 s de chargement) : jamais dessiné ici, les statistiques servies sont vides.
vi.mock("@/components/stats/StatsChart.vue", () => ({
  default: { name: "StatsChart", render: () => null },
}));

type Schema = Record<string, unknown>;
const schemaOf = (name: string) =>
  structuredClone(fixtures.find((f) => f.name === name)!.schema) as Schema;

/**
 * Schéma d'un type de collection tel que le serveur le sert à un autre que le propriétaire : propriétés cachées
 * retirées, avec leurs mentions dans `x-order` et `x-labels` (server/internal/privacy, StripSchema).
 */
function served(schema: Schema, hidden: string[]): Schema {
  const s = structuredClone(schema) as {
    properties: Record<string, unknown>;
    "x-order": string[];
    "x-labels": Record<string, Record<string, string>>;
  };
  for (const k of hidden) delete s.properties[k];
  s["x-order"] = s["x-order"].filter((k) => !hidden.includes(k));
  for (const labels of Object.values(s["x-labels"]))
    for (const k of hidden) delete labels[k];
  return s;
}

const ownership = schemaOf("Ownership");
/** Ce que reçoit un autre lecteur quand le propriétaire garde le réglage du type (prix et valeur cachés). */
const servedToOthers = served(ownership, ["purchase_price", "estimated_value"]);
const filmType = {
  id: "b-film",
  name: "Film",
  attributes_schema: schemaOf("Film"),
  display_order: 100,
  review_type_id: null,
  created_at: "",
  updated_at: "",
} satisfies ItemType;

function collection(schema: Schema, id = "c1"): PublicCollection {
  return {
    id,
    name: id === "c1" ? "Mes Blu-ray" : "Mes vinyles",
    description: "Ce que j'ai sur l'étagère du salon",
    item_count: 1,
    visibility: "public",
    owner: { username: "camille", display_name: "Camille" },
    created_at: "",
    updated_at: "",
    collection_type: {
      id: "d-ownership",
      name: "Ownership",
      attributes_schema: schema,
      item_type_ids: [],
      created_at: "",
      updated_at: "",
    } satisfies CollectionType,
  };
}

function lot(title: string, attributes: Record<string, unknown>, i = 1) {
  const item: Item = {
    id: `i${i}`,
    item_type_id: filmType.id,
    item_type: filmType,
    attributes: { title },
    created_at: "",
    updated_at: "",
  };
  return {
    id: `l${i}`,
    collection_id: "c1",
    item_id: item.id,
    item,
    quantity: 1,
    attributes,
    created_at: "",
    updated_at: "",
  } as CollectionItem;
}

const page = (data: CollectionItem[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

const Profile = defineComponent({
  render: () => h("p", { "data-test": "profile-page" }),
});

async function open(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/c/:id", component: PublicCollectionView, props: true },
      { path: "/u/:username", component: Profile },
    ],
  });
  await router.push(path);
  const w = mount(RouterView, { global: { plugins: [ElementPlus, router] } });
  await flushPromises();
  return { w, router };
}

/** Aucun regroupement possible : la liste simple. */
const noGroups = {
  data: [],
  total: 0,
  page: 1,
  per_page: 1,
  total_pages: 0,
  options: [],
  group_by: null,
  without_parent: 0,
};

const httpError = (status: number) =>
  Object.assign(new Error(String(status)), { response: { status } });
const errorToast = () => document.body.querySelector(".el-message--error");

enableAutoUnmount(afterEach);

describe("PublicCollectionView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    // Aucune session ouverte sur l'appareil (Phase 8, lot 5b : la session elle-même est un cookie).
    localStorage.removeItem("colec-session");
    Object.values(api).forEach((m) => m.mockReset());
    document.body.innerHTML = "";
    api.groups.mockResolvedValue(noGroups);
  });
  afterEach(() => ElMessage.closeAll());

  it("charge la collection de l'URL et la montre en lecture seule", async () => {
    api.collection.mockResolvedValue(collection(servedToOthers));
    api.items.mockResolvedValue(
      page([lot("Amélie", { condition: "very_good" })]),
    );
    const { w } = await open("/c/c1");
    expect(api.collection).toHaveBeenCalledWith("c1");
    expect(api.items).toHaveBeenCalledWith("c1", { page: 1, per_page: 20 });
    expect(w.find("h1").text()).toBe("Mes Blu-ray");
    expect(w.text()).toContain("Possession");
    expect(w.text()).toContain("Ce que j'ai sur l'étagère du salon");
    expect(w.text()).toContain("Amélie");
    expect(w.text()).toContain("Très bon");
    // Ni bandeau de lien de partage, ni action d'écriture, ni lien vers la fiche pour un anonyme.
    expect(w.text()).not.toContain("Collection partagée par lien");
    expect(w.find('[aria-label="Modifier les attributs"]').exists()).toBe(
      false,
    );
    expect(w.find('a[href="/items/i1"]').exists()).toBe(false);
    expect(errorToast()).toBeNull();
  });

  // Les champs `x-private` sont retirés par le serveur (schéma et attributs) : la page ne les réinvente pas.
  it("n'affiche pas les champs cachés que le serveur a retirés", async () => {
    api.collection.mockResolvedValue(collection(servedToOthers));
    api.items.mockResolvedValue(
      page([
        lot("Amélie", { condition: "new", acquisition_date: "2024-05-02" }),
      ]),
    );
    const { w } = await open("/c/c1");
    expect(w.text()).toContain("État physique");
    expect(w.text()).toContain("Neuf");
    expect(w.text()).not.toContain("Prix d'achat");
    expect(w.text()).not.toContain("Valeur estimée");
  });

  it("montre un champ x-private que le propriétaire a choisi de ne pas cacher : le front ne filtre rien", async () => {
    api.collection.mockResolvedValue(collection(ownership));
    api.items.mockResolvedValue(
      page([lot("Amélie", { condition: "good", purchase_price: 17 })]),
    );
    const { w } = await open("/c/c1");
    expect(w.text()).toContain("Prix d'achat (unitaire)");
    expect(w.text()).toContain("17");
  });

  it("passe à la page suivante des items de la même collection", async () => {
    api.collection.mockResolvedValue(collection(servedToOthers));
    api.items.mockImplementation((_id: string, { page: p }: { page: number }) =>
      Promise.resolve(
        p === 2
          ? page([lot("Le Fabuleux Destin", {}, 21)], 21, 2)
          : page([lot("Amélie", {})], 21, 1),
      ),
    );
    const { w } = await open("/c/c1");
    const second = w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!;
    await second.trigger("click");
    await flushPromises();
    expect(api.items).toHaveBeenLastCalledWith("c1", { page: 2, per_page: 20 });
    expect(w.text()).toContain("Le Fabuleux Destin");
    expect(w.text()).not.toContain("Amélie");
  });

  // Version 1.0, lot 6 : le regroupement choisi par le propriétaire s'applique à la page publique.
  it("montre les groupes de la collection quand elle est regroupée", async () => {
    api.collection.mockResolvedValue(collection(servedToOthers));
    api.groups.mockResolvedValue({
      ...noGroups,
      data: [
        {
          item: {
            id: "p1",
            item_type_id: filmType.id,
            attributes: { title: "Trilogie" },
          },
          owned: 2,
          total: 3,
          lots: 2,
        },
      ],
      total: 1,
      total_pages: 1,
      options: [filmType],
      group_by: filmType.id,
    });
    const { w } = await open("/c/c1");
    expect(api.groups).toHaveBeenLastCalledWith("c1", {
      group_by: filmType.id,
      page: 1,
      per_page: 20,
    });
    expect(api.items).not.toHaveBeenCalled();
    expect(w.get('[data-test="group-toggle"]').text()).toContain("Trilogie");
    expect(w.get('[data-test="group-toggle"]').text()).toContain("2 sur 3");
    expect(w.find('[data-test="group-missing"]').exists()).toBe(false);
  });

  it("lit les statistiques de la collection à l'ouverture de leur onglet", async () => {
    api.collection.mockResolvedValue(collection(servedToOthers));
    api.items.mockResolvedValue(page([]));
    api.stats.mockResolvedValue({
      collection_id: "c1",
      total_items: 0,
      items_by_type: [],
      numbers: [],
      distributions: [],
      timelines: [],
      added: [],
      completeness: [],
      completeness_truncated: false,
      item_types: [],
    });
    const { w } = await open("/c/c1");
    expect(api.stats).not.toHaveBeenCalled();
    await w.find("#tab-stats").trigger("click");
    await vi.waitFor(() =>
      expect(w.find('[data-test="stats-empty"]').exists()).toBe(true),
    );
    expect(api.stats).toHaveBeenCalledWith("c1");
  });

  it("recharge quand l'URL désigne une autre collection, et mène au profil du propriétaire", async () => {
    api.collection.mockImplementation((id: string) =>
      Promise.resolve(collection(servedToOthers, id)),
    );
    api.items.mockResolvedValue(page([]));
    const { w, router } = await open("/c/c1");
    await router.push("/c/c2");
    await flushPromises();
    expect(api.collection).toHaveBeenLastCalledWith("c2");
    expect(api.items).toHaveBeenLastCalledWith("c2", {
      page: 1,
      per_page: 20,
    });
    expect(w.find("h1").text()).toBe("Mes vinyles");

    const owner = w.find('[data-test="public-owner"]');
    expect(owner.text()).toContain("par Camille");
    await owner.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/u/camille");
    expect(w.find('[data-test="profile-page"]').exists()).toBe(true);
  });

  it("une collection invisible ou inconnue : message, sans erreur affichée", async () => {
    api.collection.mockRejectedValue(httpError(404));
    const { w } = await open("/c/inconnue");
    expect(w.find('[data-test="public-not-found"]').text()).toBe(
      "Cette page n'existe pas, ou n'est pas visible.",
    );
    expect(api.items).not.toHaveBeenCalled();
    expect(errorToast()).toBeNull();
  });

  // Audit U-027 : une panne s'affichait « n'existe pas ou n'est pas visible ».
  it("une panne du serveur n'est pas « introuvable » : elle se dit, et « Réessayer » recharge", async () => {
    api.collection
      .mockRejectedValueOnce(httpError(500))
      .mockResolvedValue(collection(servedToOthers));
    api.items.mockResolvedValue(
      page([lot("Amélie", { condition: "very_good" })]),
    );
    const { w } = await open("/c/c1");
    expect(w.find('[data-test="public-not-found"]').exists()).toBe(false);
    expect(w.get('[data-test="load-error"]').text()).toContain(
      "Chargement impossible",
    );
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find("h1").text()).toBe("Mes Blu-ray");
  });
});
