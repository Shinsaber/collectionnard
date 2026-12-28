import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import type {
  CollectionItem,
  CollectionType,
  ItemType,
  PublicCollection,
} from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import SharedCollectionView from "./SharedCollectionView.vue";

const api = vi.hoisted(() => ({
  collection: vi.fn(),
  items: vi.fn(),
  groups: vi.fn(),
  stats: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  sharedApi: api,
  extractApiError: () => ({ message: "" }),
}));
// ECharts (≈ 2 s de chargement) : jamais dessiné ici, les statistiques servies sont vides.
vi.mock("@/components/stats/StatsChart.vue", () => ({
  default: { name: "StatsChart", render: () => null },
}));

type Schema = Record<string, unknown>;
const schemaOf = (name: string) =>
  structuredClone(fixtures.find((f) => f.name === name)!.schema) as Schema;

/** Liste d'envies servie par le lien : le budget (`x-private`) retiré par le serveur, avec son libellé. */
function servedWishlist(): Schema {
  const s = schemaOf("Wishlist") as {
    properties: Record<string, unknown>;
    "x-order": string[];
    "x-labels": Record<string, Record<string, string>>;
  };
  delete s.properties.max_budget;
  s["x-order"] = s["x-order"].filter((k) => k !== "max_budget");
  for (const labels of Object.values(s["x-labels"])) delete labels.max_budget;
  return s;
}

const novelType = {
  id: "b-novel",
  name: "Novel",
  attributes_schema: schemaOf("Novel"),
  display_order: 100,
  review_type_id: null,
  created_at: "",
  updated_at: "",
} satisfies ItemType;

const collection = (name = "Idées de cadeaux"): PublicCollection => ({
  id: "c9",
  name,
  item_count: 1,
  visibility: "private",
  owner: { username: "camille" },
  created_at: "",
  updated_at: "",
  collection_type: {
    id: "d-wishlist",
    name: "Wishlist",
    attributes_schema: servedWishlist(),
    item_type_ids: [],
    created_at: "",
    updated_at: "",
  } satisfies CollectionType,
});

const lot = (title: string, i = 1) =>
  ({
    id: `l${i}`,
    collection_id: "c9",
    item_id: `i${i}`,
    item: {
      id: `i${i}`,
      item_type_id: novelType.id,
      item_type: novelType,
      attributes: { title },
      created_at: "",
      updated_at: "",
    },
    quantity: 1,
    attributes: { priority: 4 },
    created_at: "",
    updated_at: "",
  }) as CollectionItem;

const page = (data: CollectionItem[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

async function open(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/share", component: SharedCollectionView },
      { path: "/:any(.*)*", component: { render: () => null } },
    ],
  });
  await router.push(path);
  const w = mount(RouterView, { global: { plugins: [ElementPlus, router] } });
  await flushPromises();
  return { w, router };
}

const httpError = (status: number) =>
  Object.assign(new Error(String(status)), { response: { status } });
const errorToast = () => document.body.querySelector(".el-message--error");

enableAutoUnmount(afterEach);

describe("SharedCollectionView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    // Aucune session ouverte sur l'appareil (Phase 8, lot 5b : la session elle-même est un cookie).
    localStorage.removeItem("colec-session");
    Object.values(api).forEach((m) => m.mockReset());
    // Aucun regroupement possible : la liste simple.
    api.groups.mockResolvedValue({ data: [], options: [], group_by: null });
    document.body.innerHTML = "";
  });
  afterEach(() => ElMessage.closeAll());

  // Le jeton voyage dans la chaîne de requête, que le journal d'accès ne garde pas, jamais dans le chemin
  // (audits S-003, S-010).
  it("ouvre la collection du jeton lu dans la chaîne de requête, avec le bandeau du lien", async () => {
    api.collection.mockResolvedValue(collection());
    api.items.mockResolvedValue(page([lot("Le Petit Prince")]));
    const { w } = await open("/share?token=tok-123");
    expect(api.collection).toHaveBeenCalledWith("tok-123");
    expect(api.groups).toHaveBeenCalledWith("tok-123", { per_page: 1 });
    expect(api.items).toHaveBeenCalledWith("tok-123", {
      page: 1,
      per_page: 20,
    });
    expect(w.text()).toContain(
      "Collection partagée par lien, en lecture seule",
    );
    expect(w.find("h1").text()).toBe("Idées de cadeaux");
    expect(w.text()).toContain("Le Petit Prince");
    expect(w.text()).toContain("Priorité");
    // Budget caché par le propriétaire : retiré par le serveur, la page ne le réinvente pas.
    expect(w.text()).not.toContain("Budget maximum");
    expect(w.find('a[href="/items/i1"]').exists()).toBe(false);
  });

  it("garde le jeton pour la page suivante et pour les statistiques", async () => {
    api.collection.mockResolvedValue(collection());
    api.items.mockImplementation(
      (_token: string, { page: p }: { page: number }) =>
        Promise.resolve(
          p === 2
            ? page([lot("Vol de nuit", 21)], 21, 2)
            : page([lot("Le Petit Prince")], 21, 1),
        ),
    );
    api.stats.mockResolvedValue({
      collection_id: "c9",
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
    const { w } = await open("/share?token=tok-123");
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    expect(api.items).toHaveBeenLastCalledWith("tok-123", {
      page: 2,
      per_page: 20,
    });
    expect(w.text()).toContain("Vol de nuit");

    await w.find("#tab-stats").trigger("click");
    await vi.waitFor(() =>
      expect(w.find('[data-test="stats-empty"]').exists()).toBe(true),
    );
    expect(api.stats).toHaveBeenCalledWith("tok-123");
  });

  it("recharge quand un autre lien est ouvert dans le même onglet", async () => {
    api.collection.mockImplementation((token: string) =>
      Promise.resolve(collection(token === "tok-2" ? "Mangas à finir" : "")),
    );
    api.items.mockResolvedValue(page([]));
    const { w, router } = await open("/share?token=tok-1");
    await router.push("/share?token=tok-2");
    await flushPromises();
    expect(api.collection).toHaveBeenLastCalledWith("tok-2");
    expect(w.find("h1").text()).toBe("Mangas à finir");
  });

  it("sans jeton, ou avec un jeton révoqué : message, sans erreur affichée", async () => {
    api.collection.mockRejectedValue(httpError(400));
    const { w } = await open("/share");
    expect(api.collection).toHaveBeenCalledWith("");
    expect(w.find('[data-test="public-not-found"]').exists()).toBe(true);
    expect(errorToast()).toBeNull();

    api.collection.mockRejectedValue(httpError(404));
    const other = await open("/share?token=revoque");
    expect(other.w.find('[data-test="public-not-found"]').exists()).toBe(true);
    expect(api.items).not.toHaveBeenCalled();
    expect(errorToast()).toBeNull();
  });

  // Audit U-027 : une panne s'affichait « n'existe pas ou n'est pas visible ».
  it("une panne du serveur n'est pas « introuvable » : elle se dit, et « Réessayer » recharge", async () => {
    api.collection
      .mockRejectedValueOnce(httpError(503))
      .mockResolvedValue(collection());
    api.items.mockResolvedValue(page([lot("Le Petit Prince")]));
    const { w } = await open("/share?token=tok-123");
    expect(w.find('[data-test="public-not-found"]').exists()).toBe(false);
    expect(w.get('[data-test="load-error"]').text()).toContain(
      "Chargement impossible",
    );
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find("h1").text()).toBe("Idées de cadeaux");
  });
});
