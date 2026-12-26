import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type {
  Item,
  PaginatedResponse,
  PaginationParams,
  Review,
} from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";

vi.mock("@/api/client", () => ({
  extractApiError: () => ({ message: "" }),
}));

import ReviewUserList from "./ReviewUserList.vue";

const volumeType = fixtures.find((f) => f.name === "Volume")!;
const volume = (id: string, number: number, title: string) =>
  ({
    id,
    item_type_id: volumeType.id,
    item_type: {
      id: volumeType.id,
      name: "Volume",
      attributes_schema: volumeType.schema,
    },
    attributes: { number, title: { fr: title } },
  }) as unknown as Item;

function review(id: string, item?: Item, over: Partial<Review> = {}): Review {
  return {
    id,
    item_id: item?.id ?? "e-x",
    item,
    rating: 8,
    body: "Très bon",
    spoiler: false,
    lang: "fr",
    visibility: "public",
    reactions: { funny: 2 },
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    ...over,
  };
}
const page = (
  data: Review[],
  total = data.length,
  p = 1,
): PaginatedResponse<Review> => ({
  data,
  total,
  page: p,
  per_page: 10,
  total_pages: Math.max(1, Math.ceil(total / 10)),
});

async function mountList(
  fetch: (params: PaginationParams) => Promise<PaginatedResponse<Review>>,
  { authenticated = true, showVisibility = false } = {},
) {
  if (authenticated) useAuthStore().token = "jeton";
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(ReviewUserList, {
    props: {
      fetch,
      emptyText: "Vous n'avez pas encore écrit d'avis.",
      showVisibility,
    },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

describe("ReviewUserList", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("liste les avis avec leur item, lien vers la fiche pour un lecteur connecté", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        page([
          review("r1", volume("e-v1", 1, "Astérix le Gaulois")),
          review("r2", undefined, { visibility: "anonymous" }),
        ]),
      );
    const w = await mountList(fetch);
    expect(fetch).toHaveBeenCalledWith({ page: 1, per_page: 10 });
    const items = w.findAll('[data-test="review-item"]');
    expect(items.map((i) => i.text())).toEqual(["1. Astérix le Gaulois", "?"]);
    expect(items[0]!.element.tagName).toBe("A");
    expect(items[0]!.attributes("href")).toBe("/items/e-v1");
    // Réactions reçues, en lecture seule ; la visibilité n'est pas rappelée hors de sa propre liste.
    expect(w.find('[data-test="reaction-funny"]').exists()).toBe(true);
    expect(w.findAll('[data-test="review-reactions"] button')).toHaveLength(0);
    expect(w.text()).not.toContain("Anonyme");
    expect(w.find(".el-pagination").exists()).toBe(false);
  });

  it("sur une page publique, ne fait pas de lien vers les fiches", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        page([review("r1", volume("e-v1", 1, "Astérix le Gaulois"))]),
      );
    const w = await mountList(fetch, { authenticated: false });
    const item = w.find('[data-test="review-item"]');
    expect(item.element.tagName).toBe("SPAN");
    expect(item.attributes("href")).toBeUndefined();
  });

  it("rappelle la visibilité de chaque avis dans sa propre liste", async () => {
    const fetch = vi.fn().mockResolvedValue(
      page([
        review("r1", volume("e-v1", 1, "Astérix le Gaulois")),
        review("r2", volume("e-v2", 2, "La Serpe d'or"), {
          visibility: "anonymous",
        }),
      ]),
    );
    const w = await mountList(fetch, { showVisibility: true });
    const headers = w.findAll('[data-test="review-user-item"] header');
    expect(headers[0]!.text()).toContain("Public");
    expect(headers[1]!.text()).toContain("Anonyme");
  });

  it("dit qu'il n'y a pas d'avis", async () => {
    const w = await mountList(vi.fn().mockResolvedValue(page([])));
    expect(w.text()).toContain("Vous n'avez pas encore écrit d'avis.");
    expect(w.find('[data-test="review-user-list"]').exists()).toBe(false);
  });

  it("pagine par dix", async () => {
    const fetch = vi.fn(({ page: p = 1 }: PaginationParams) =>
      Promise.resolve(
        page(
          Array.from({ length: p === 1 ? 10 : 2 }, (_, i) =>
            review(`r${p}-${i}`, volume(`e${p}-${i}`, i + 1, "Tome")),
          ),
          12,
          p,
        ),
      ),
    );
    const w = await mountList(fetch);
    expect(w.findAll('[data-test="review-user-item"]')).toHaveLength(10);
    await w
      .findAll(".el-pager li")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    expect(fetch).toHaveBeenLastCalledWith({ page: 2, per_page: 10 });
    expect(w.findAll('[data-test="review-user-item"]')).toHaveLength(2);
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("des avis qui ne se chargent pas : l'échec est dit, « Réessayer » recharge", async () => {
    const w = await mountList(
      vi
        .fn()
        .mockRejectedValueOnce(new Error("réseau"))
        .mockResolvedValue(page([review("r1")])),
    );
    await expectLoadErrorThenRetry(
      document.body,
      "Vous n'avez pas encore écrit d'avis.",
    );
    expect(w.findAll('[data-test="review-user-item"]')).toHaveLength(1);
  });
});
