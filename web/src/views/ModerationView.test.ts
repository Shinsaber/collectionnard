import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Article } from "@/api/types";

const api = vi.hoisted(() => ({
  queue: vi.fn(),
  log: vi.fn(),
  history: vi.fn(),
  act: vi.fn(),
  pendingArticles: vi.fn(),
  reviewArticle: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  moderationApi: api,
  extractApiError: () => ({ message: "" }),
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/stores/notifications", () => ({
  useNotificationsStore: () => ({ refresh }),
}));

import ModerationView from "./ModerationView.vue";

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
const page = <T>(data: T[], total: number, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(ModerationView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

describe("ModerationView — articles à valider", () => {
  beforeEach(() => {
    Object.values(api).forEach((m) => m.mockReset());
    refresh.mockReset().mockResolvedValue(undefined);
    api.queue.mockResolvedValue(page([], 0));
    api.log.mockResolvedValue(page([], 0));
  });

  it("affiche dans l'onglet le nombre d'articles en attente", async () => {
    api.pendingArticles.mockResolvedValue(page(articles(3), 3));
    const w = await mountView();
    expect(w.find('[data-test="moderation-tabs"]').text()).toContain(
      "Articles à valider · 3",
    );
    expect(w.findAll('[data-test="pending-article"]')).toHaveLength(3);
    w.unmount();
  });

  // Audit Q-020 : les articles en attente étaient demandés une seule fois, par 100, sans pagination.
  it("pagine les articles en attente : au-delà d'une page, la suivante se charge", async () => {
    api.pendingArticles.mockImplementation(
      ({ page: p }: { page?: number } = {}) =>
        Promise.resolve(
          p === 2 ? page(articles(20, 21), 150, 2) : page(articles(20), 150, 1),
        ),
    );
    const w = await mountView();
    expect(api.pendingArticles).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    expect(w.find('[data-test="moderation-tabs"]').text()).toContain(
      "Articles à valider · 150",
    );
    expect(w.findAll('[data-test="pending-article"]')).toHaveLength(20);

    const pager = w.find('[data-test="pending-articles-pager"]');
    expect(pager.exists()).toBe(true);
    const second = pager.findAll("li.number").find((li) => li.text() === "2");
    await second!.trigger("click");
    await flushPromises();
    expect(api.pendingArticles).toHaveBeenLastCalledWith({
      page: 2,
      per_page: 20,
    });
    expect(w.find('[data-test="pending-article"]').text()).toContain(
      "Article 21",
    );
    w.unmount();
  });
});
