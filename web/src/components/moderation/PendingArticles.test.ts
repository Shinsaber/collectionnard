import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import ElementPlus, { ElMessageBox } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Article } from "@/api/types";

const api = vi.hoisted(() => ({
  pendingArticles: vi.fn(),
  reviewArticle: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  moderationApi: api,
  extractApiError: () => ({ message: "" }),
}));
const confirm = vi.hoisted(() => vi.fn());
vi.mock("@/composables/useConfirmDialog", () => ({
  useConfirmDialog: () => ({ confirm }),
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/stores/notifications", () => ({
  useNotificationsStore: () => ({ refresh }),
}));

import PendingArticles from "./PendingArticles.vue";

function articles(n: number, from = 1): Article[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `a${from + i}`,
    item_id: "i1",
    author: { username: "camille" },
    mine: false,
    title: `Article ${from + i}`,
    url: `https://exemple.org/${from + i}`,
    message: "",
    lang: "fr",
    status: "pending" as const,
    comment_count: 0,
    comments_closed: false,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
  }));
}
const page = (data: Article[], total: number, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

/** Dernier nombre d'articles remonté à la vue. */
function lastTotal(w: VueWrapper): unknown {
  const emitted = w.emitted("total") ?? [];
  return emitted[emitted.length - 1]?.[0];
}

async function mountList() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(PendingArticles, {
    global: { plugins: [ElementPlus, router] },
  });
  await flushPromises();
  return w;
}

describe("PendingArticles", () => {
  beforeEach(() => {
    Object.values(api).forEach((m) => m.mockReset());
    confirm.mockReset().mockResolvedValue(true);
    refresh.mockReset().mockResolvedValue(undefined);
    api.reviewArticle.mockResolvedValue(undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it("liste les articles en attente : fiche, lien marqué comme contenu d'utilisateur, auteur", async () => {
    const [first, second] = articles(2);
    api.pendingArticles.mockResolvedValue(
      page(
        [
          {
            ...first!,
            message: "Pour le printemps",
            item: {
              id: "i1",
              item_type_id: "t1",
              item_type: {
                attributes_schema: { type: "object", "x-label": "{title}" },
              },
              attributes: { title: "Dune" },
              created_at: "",
              updated_at: "",
            } as unknown as Article["item"],
          },
          { ...second!, author: undefined },
        ],
        2,
      ),
    );
    const w = await mountList();
    const cards = w.findAll('[data-test="pending-article"]');
    expect(cards).toHaveLength(2);
    expect(cards[0]!.find("a.font-bold").text()).toBe("Dune");
    expect(cards[0]!.text()).toContain("Pour le printemps");
    const link = cards[0]!.find('a[target="_blank"]');
    expect(link.attributes("href")).toBe("https://exemple.org/1");
    expect(link.attributes("rel")).toContain("nofollow");
    expect(link.attributes("rel")).toContain("ugc");
    expect(cards[0]!.text()).toContain("camille");
    expect(cards[1]!.text()).toContain("?");
    expect(w.find('[data-test="pending-articles-pager"]').exists()).toBe(false);
    expect(w.emitted("total")).toEqual([[2]]);
  });

  it("dit qu'il n'y a rien à valider", async () => {
    api.pendingArticles.mockResolvedValue(page([], 0));
    const w = await mountList();
    expect(w.find('[data-test="pending-articles-none"]').text()).toBe(
      "Aucun article en attente.",
    );
    expect(w.emitted("total")).toEqual([[0]]);
  });

  it("publie après confirmation, recharge la liste et la pastille", async () => {
    api.pendingArticles
      .mockResolvedValueOnce(page(articles(2), 2))
      .mockResolvedValueOnce(page(articles(1, 2), 1));
    const w = await mountList();
    await w.find('[data-test="article-publish"]').trigger("click");
    await flushPromises();
    expect(confirm).toHaveBeenCalled();
    expect(api.reviewArticle).toHaveBeenCalledWith("a1", true, "");
    expect(api.pendingArticles).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(w.findAll('[data-test="pending-article"]')).toHaveLength(1);
    expect(w.emitted("total")).toEqual([[2], [1]]);
  });

  // Audit U-032 : la carte décidée disparaissait et le focus tombait sur body.
  it("après une décision, place le focus sur l'article suivant", async () => {
    api.pendingArticles
      .mockResolvedValueOnce(page(articles(2), 2))
      .mockResolvedValueOnce(page(articles(1, 2), 1));
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
    });
    const w = mount(PendingArticles, {
      global: { plugins: [ElementPlus, router] },
      attachTo: document.body,
    });
    await flushPromises();
    await w.find('[data-test="article-publish"]').trigger("click");
    await flushPromises();
    expect(document.activeElement).toBe(
      w.get('[data-test="pending-article"]').element,
    );
    w.unmount();
  });

  it("ne publie pas sans confirmation", async () => {
    confirm.mockResolvedValue(false);
    api.pendingArticles.mockResolvedValue(page(articles(1), 1));
    const w = await mountList();
    await w.find('[data-test="article-publish"]').trigger("click");
    await flushPromises();
    expect(api.reviewArticle).not.toHaveBeenCalled();
  });

  it("refuse avec un motif, montré à l'auteur", async () => {
    const prompt = vi.spyOn(ElMessageBox, "prompt").mockResolvedValue({
      value: "  hors sujet ",
      action: "confirm",
    } as never);
    api.pendingArticles.mockResolvedValue(page(articles(1), 1));
    const w = await mountList();
    await w.find('[data-test="article-reject"]').trigger("click");
    await flushPromises();
    expect(api.reviewArticle).toHaveBeenCalledWith("a1", false, "hors sujet");
    // Le motif est obligatoire : la saisie vide est refusée par le dialogue.
    const options = prompt.mock.calls[0]![2] as {
      inputValidator: (v: string) => boolean | string;
    };
    expect(options.inputValidator("  ")).toBe("Ce champ est requis");
    expect(options.inputValidator("spam")).toBe(true);
  });

  it("ne refuse rien quand le motif est abandonné", async () => {
    vi.spyOn(ElMessageBox, "prompt").mockRejectedValue("cancel");
    api.pendingArticles.mockResolvedValue(page(articles(1), 1));
    const w = await mountList();
    await w.find('[data-test="article-reject"]').trigger("click");
    await flushPromises();
    expect(api.reviewArticle).not.toHaveBeenCalled();
  });

  // Audit Q-020 : au-delà de 100 articles en attente, les suivants ne se voyaient qu'une fois les premiers traités.
  it("pagine : avec 150 articles, la page 2 se charge", async () => {
    api.pendingArticles.mockImplementation(
      ({ page: p }: { page?: number } = {}) =>
        Promise.resolve(
          p === 2 ? page(articles(20, 21), 150, 2) : page(articles(20), 150, 1),
        ),
    );
    const w = await mountList();
    expect(api.pendingArticles).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    expect(w.findAll('[data-test="pending-article"]')).toHaveLength(20);
    const pager = w.find('[data-test="pending-articles-pager"]');
    const pages = pager.findAll("li.number").map((li) => li.text());
    expect(pages).toContain("8");
    await pager
      .findAll("li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    expect(api.pendingArticles).toHaveBeenLastCalledWith({
      page: 2,
      per_page: 20,
    });
    expect(w.find('[data-test="pending-article"]').text()).toContain(
      "Article 21",
    );
    expect(lastTotal(w)).toBe(150);
  });

  it("revient à la page précédente quand la dernière page se vide", async () => {
    const pages: Record<number, ReturnType<typeof page>> = {
      1: page(articles(20), 21, 1),
      2: page(articles(1, 21), 21, 2),
    };
    api.pendingArticles.mockImplementation(
      ({ page: p }: { page?: number } = {}) => Promise.resolve(pages[p ?? 1]!),
    );
    const w = await mountList();
    await w
      .find('[data-test="pending-articles-pager"]')
      .findAll("li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    // Le dernier article de la page 2 est publié : elle n'existe plus.
    pages[1] = page(articles(20), 20, 1);
    pages[2] = page([], 20, 2);
    await w.find('[data-test="article-publish"]').trigger("click");
    await flushPromises();
    expect(api.pendingArticles).toHaveBeenLastCalledWith({
      page: 1,
      per_page: 20,
    });
    expect(w.findAll('[data-test="pending-article"]')).toHaveLength(20);
    expect(lastTotal(w)).toBe(20);
  });

  it("garde la liste quand une décision échoue", async () => {
    api.pendingArticles.mockResolvedValueOnce(page(articles(1), 1));
    api.reviewArticle.mockRejectedValue(new Error("refusé"));
    const w = await mountList();
    await w.find('[data-test="article-publish"]').trigger("click");
    await flushPromises();
    expect(api.pendingArticles).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(w.findAll('[data-test="pending-article"]')).toHaveLength(1);
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("des articles qui ne se chargent pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.pendingArticles.mockResolvedValue(page(articles(2), 2));
    api.pendingArticles.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountList();
    expect(w.emitted("total")).toBeUndefined();
    await expectLoadErrorThenRetry(
      w.element.parentElement ?? w.element,
      "Aucun article en attente.",
    );
    expect(w.findAll('[data-test="pending-article"]')).toHaveLength(2);
    expect(lastTotal(w)).toBe(2);
  });
});
