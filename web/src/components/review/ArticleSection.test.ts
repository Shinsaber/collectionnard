import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/stores/auth";
import type { Article, Role, User } from "@/api/types";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  articleApi: api,
  blockApi: { create: vi.fn() },
  commentApi: { list: vi.fn() },
  reportApi: { create: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

import { testRouter } from "../../../tests/router";
import ArticleSection from "./ArticleSection.vue";

function article(over: Partial<Article> = {}): Article {
  return {
    id: "a1",
    item_id: "i1",
    author: { username: "camille" },
    mine: false,
    title: "Saison 2 annoncée",
    url: "https://www.exemple.org/saison-2",
    message: "",
    lang: "fr",
    status: "published",
    comment_count: 0,
    comments_closed: false,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    ...over,
  };
}
const page = (data: Article[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.max(1, Math.ceil(total / 20)),
});

async function mountSection(role: Role = "user") {
  useAuthStore().token = "jeton";
  useAuthStore().user = { id: "u1", username: "moi", role } as User;
  const w = mount(ArticleSection, {
    props: { itemId: "i1" },
    global: {
      plugins: [ElementPlus, testRouter()],
      stubs: { RouterLink: { template: "<a><slot /></a>" } },
    },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

type Wrapper = Awaited<ReturnType<typeof mountSection>>;
async function fill(
  w: Wrapper,
  fields: { title?: string; url?: string; message?: string },
) {
  const inputs = w.findAll('[data-test="article-form"] input');
  if (fields.title !== undefined) await inputs[0]!.setValue(fields.title);
  if (fields.url !== undefined) await inputs[1]!.setValue(fields.url);
  if (fields.message !== undefined)
    await w
      .find('[data-test="article-form"] textarea')
      .setValue(fields.message);
}
const saveDisabled = (w: Wrapper) =>
  w.find('[data-test="article-save"]').attributes("disabled") !== undefined;
async function confirmBox() {
  await flushPromises();
  document
    .querySelector<HTMLButtonElement>(
      ".el-message-box__btns .el-button--primary",
    )!
    .click();
  await flushPromises();
}

describe("ArticleSection", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue(page([article()]));
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  // Audit U-046 : le panneau « Actualités » de la fiche n'avait pas de titre de niveau 2.
  it("porte un h2 pour les lecteurs d'écran", async () => {
    const w = await mountSection();
    expect(w.get("h2.sr-only").text()).toBe("Actualités");
  });

  it("charge les articles de la fiche et annonce leur nombre", async () => {
    api.list.mockResolvedValue(page([article(), article({ id: "a2" })], 2));
    const w = await mountSection();
    expect(api.list).toHaveBeenCalledWith("i1", { page: 1, per_page: 20 });
    expect(w.findAll('[data-test="article-card"]')).toHaveLength(2);
    expect(w.emitted("count")).toEqual([[2]]);
    expect(w.find(".el-pagination").exists()).toBe(false);
  });

  it("dit qu'il n'y a pas encore d'article", async () => {
    api.list.mockResolvedValue(page([]));
    const w = await mountSection();
    expect(w.text()).toContain("Pas encore d'article sur cette fiche.");
    expect(w.findAll('[data-test="article-card"]')).toHaveLength(0);
  });

  it("partage un article : il attend la validation d'un modérateur", async () => {
    api.create.mockResolvedValue(
      article({ id: "a3", mine: true, status: "pending" }),
    );
    const w = await mountSection();
    await w.find('[data-test="article-new"]').trigger("click");
    expect(w.find('[data-test="article-new"]').exists()).toBe(false);
    expect(w.text()).toContain("Votre article sera visible une fois validé");
    expect(saveDisabled(w)).toBe(true);
    await fill(w, { title: "Tournage terminé" });
    expect(saveDisabled(w)).toBe(true);
    await fill(w, {
      url: "https://www.exemple.org/tournage",
      message: "Enfin",
    });
    expect(saveDisabled(w)).toBe(false);
    await w.find('[data-test="article-form"]').trigger("submit");
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith("i1", {
      title: "Tournage terminé",
      url: "https://www.exemple.org/tournage",
      message: "Enfin",
      lang: "fr",
    });
    expect(
      document.body.querySelector(".el-message--success")?.textContent,
    ).toContain("il paraîtra une fois validé");
    expect(w.find('[data-test="article-form"]').exists()).toBe(false);
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("ne rappelle pas la modération à un modérateur, dont l'article paraît", async () => {
    api.create.mockResolvedValue(article({ id: "a3", mine: true }));
    const w = await mountSection("moderator");
    await w.find('[data-test="article-new"]').trigger("click");
    expect(w.text()).not.toContain(
      "Votre article sera visible une fois validé",
    );
    await fill(w, { title: "Tournage terminé", url: "https://exemple.org/t" });
    await w.find('[data-test="article-form"]').trigger("submit");
    await flushPromises();
    expect(
      document.body.querySelector(".el-message--success")?.textContent,
    ).toContain("Article publié");
  });

  it("modifie son article depuis sa carte, formulaire prérempli", async () => {
    const mine = article({
      mine: true,
      message: "Pour le printemps",
      lang: "en",
    });
    api.list.mockResolvedValue(page([mine]));
    api.update.mockResolvedValue(mine);
    const w = await mountSection();
    w.findComponent({ name: "ArticleCard" }).vm.$emit("edit");
    await flushPromises();
    const inputs = w.findAll('[data-test="article-form"] input');
    expect((inputs[0]!.element as HTMLInputElement).value).toBe(
      "Saison 2 annoncée",
    );
    expect(w.find('[data-test="article-save"]').text()).toBe("Enregistrer");
    await fill(w, { title: "Saison 2 confirmée" });
    await w.find('[data-test="article-form"]').trigger("submit");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith("a1", {
      title: "Saison 2 confirmée",
      url: "https://www.exemple.org/saison-2",
      message: "Pour le printemps",
      lang: "en",
    });
    expect(api.create).not.toHaveBeenCalled();
  });

  it("supprime son article après confirmation", async () => {
    api.list.mockResolvedValue(page([article({ mine: true })]));
    api.remove.mockResolvedValue(undefined);
    const w = await mountSection();
    w.findComponent({ name: "ArticleCard" }).vm.$emit("remove");
    await confirmBox();
    expect(api.remove).toHaveBeenCalledWith("a1");
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("ne supprime rien si la confirmation est refusée", async () => {
    api.list.mockResolvedValue(page([article({ mine: true })]));
    const w = await mountSection();
    w.findComponent({ name: "ArticleCard" }).vm.$emit("remove");
    await flushPromises();
    document
      .querySelector<HTMLButtonElement>(
        ".el-message-box__btns .el-button:not(.el-button--primary)",
      )!
      .click();
    await flushPromises();
    expect(api.remove).not.toHaveBeenCalled();
  });

  it("pagine les articles", async () => {
    api.list.mockImplementation((_id: string, { page: p }: { page: number }) =>
      Promise.resolve(
        page(
          Array.from({ length: p === 1 ? 20 : 3 }, (_, i) =>
            article({ id: `a${p}-${i}` }),
          ),
          23,
          p,
        ),
      ),
    );
    const w = await mountSection();
    expect(w.findAll('[data-test="article-card"]')).toHaveLength(20);
    const second = w.findAll(".el-pager li").find((li) => li.text() === "2")!;
    await second.trigger("click");
    await flushPromises();
    expect(api.list).toHaveBeenLastCalledWith("i1", { page: 2, per_page: 20 });
    expect(w.findAll('[data-test="article-card"]')).toHaveLength(3);
  });

  it("recharge après le blocage d'un auteur", async () => {
    const w = await mountSection();
    w.findComponent({ name: "ArticleCard" }).vm.$emit("blocked");
    await flushPromises();
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("garde le formulaire ouvert si l'envoi échoue", async () => {
    api.create.mockRejectedValue(new Error("422"));
    const w = await mountSection();
    await w.find('[data-test="article-new"]').trigger("click");
    await fill(w, { title: "Tournage terminé", url: "pas une adresse" });
    await w.find('[data-test="article-form"]').trigger("submit");
    await flushPromises();
    expect(document.body.querySelector(".el-message--error")).not.toBeNull();
    expect(w.find('[data-test="article-form"]').exists()).toBe(true);
    expect(api.list).toHaveBeenCalledTimes(1);
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("des articles qui ne se chargent pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountSection();
    expect(w.emitted("count")).toBeUndefined();
    await expectLoadErrorThenRetry(w.element, "Pas encore d'article");
    expect(w.text()).toContain("Saison 2 annoncée");
    expect(w.emitted("count")).toEqual([[1]]);
  });
});
