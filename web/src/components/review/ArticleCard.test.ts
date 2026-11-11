import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Article } from "@/api/types";

vi.mock("@/api/client", () => ({
  blockApi: { create: vi.fn() },
  commentApi: { list: vi.fn().mockResolvedValue({ data: [], total: 0 }) },
  reportApi: { create: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

import ArticleCard from "./ArticleCard.vue";

function article(over: Partial<Article> = {}): Article {
  return {
    id: "a1",
    item_id: "i1",
    author: { username: "camille" },
    mine: false,
    title: "Saison 2 annoncée",
    url: "https://www.exemple.org/saison-2",
    message: "Pour le printemps",
    lang: "fr",
    status: "published",
    comment_count: 3,
    comments_closed: false,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    ...over,
  };
}

function mountCard(a: Article, canWrite = true) {
  return mount(ArticleCard, {
    props: { article: a, canWrite },
    global: {
      plugins: [ElementPlus],
      stubs: { RouterLink: { template: "<a><slot /></a>" } },
    },
  });
}

describe("ArticleCard (I-3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("montre le lien comme un contenu d'utilisateur, avec son hôte", () => {
    const w = mountCard(article());
    const link = w.find('[data-test="article-link"]');
    expect(link.text()).toBe("Saison 2 annoncée");
    expect(link.attributes("href")).toBe("https://www.exemple.org/saison-2");
    expect(link.attributes("rel")).toContain("nofollow");
    expect(link.attributes("rel")).toContain("ugc");
    expect(w.text()).toContain("exemple.org");
    expect(w.find('[data-test="article-status"]').exists()).toBe(false);
  });

  it("montre son état à l'auteur d'un article en attente, sans signalement", () => {
    const w = mountCard(article({ mine: true, status: "pending" }));
    expect(w.find('[data-test="article-status"]').text()).toBe(
      "En attente de validation",
    );
    expect(w.find('[data-test="article-report"]').exists()).toBe(false);
    expect(w.find('[data-test="block-author"]').exists()).toBe(false);
  });

  // Audit S-008 : un article signé « Un membre » se signale, il ne se bloque pas.
  it("ne propose de bloquer que l'auteur d'un article qui le nomme", () => {
    const named = mountCard(article());
    expect(named.find('[data-test="article-report"]').exists()).toBe(true);
    expect(named.find('[data-test="block-author"]').exists()).toBe(true);

    const unnamed = mountCard(article({ author: undefined }));
    expect(unnamed.find('[data-test="article-report"]').exists()).toBe(true);
    expect(unnamed.find('[data-test="block-author"]').exists()).toBe(false);
  });

  it("en visiteur, ni signalement ni blocage", () => {
    const w = mountCard(article(), false);
    expect(w.find('[data-test="article-report"]').exists()).toBe(false);
    expect(w.find('[data-test="block-author"]').exists()).toBe(false);
  });
});
