// Retours d'essai du 2026-12-28 : un texte en cours de rédaction dans une page se perdait sans rien dire quand on la
// quittait. Pendant de closeGuards.test.ts pour les saisies hors dialogue : ce que chaque formulaire tient pour une
// saisie. Le garde G19 exige `useLeaveGuard` ; les gestes de sortie sont essayés dans useLeaveGuard.test.ts.
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import ElementPlus, { ElMessageBox } from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Component } from "vue";
import type { Router } from "vue-router";
import { answerConfirm } from "../../tests/messageBox";
import { testRouter } from "../../tests/router";
import { useAuthStore } from "@/stores/auth";
import type { User } from "@/api/types";

const mocks = vi.hoisted(() => {
  const page = (data: unknown[]) => async () => ({
    data,
    total: data.length,
    page: 1,
    per_page: 20,
    total_pages: 1,
  });
  return { page };
});
vi.mock("@/api/client", () => ({
  reviewApi: { put: async () => ({ id: "r1" }) },
  articleApi: {
    list: mocks.page([
      {
        id: "a1",
        item_id: "i1",
        author: { username: "moi" },
        mine: true,
        title: "Saison 2 annoncée",
        url: "https://exemple.org/2",
        message: "",
        lang: "fr",
        status: "published",
        comment_count: 0,
        created_at: "",
        updated_at: "",
      },
    ]),
  },
  commentApi: {
    list: mocks.page([
      {
        id: "c1",
        mine: true,
        body: "Bien vu",
        author: { username: "moi" },
        created_at: "2026-11-07T10:00:00Z",
        updated_at: "2026-11-07T10:00:00Z",
      },
    ]),
    create: async () => ({}),
  },
  proposalApi: {
    comments: async () => ({ data: [], total: 0 }),
    conflicts: async () => [],
    get: async () => ({
      id: "p1",
      kind: "catalog",
      status: "pending",
      title: "Corriger le tome",
      author: { username: "camille" },
      created_at: "",
      updated_at: "",
      payload: {
        items: [{ id: "i1", item_type_id: "t1", attributes: { title: "X" } }],
      },
    }),
  },
  appealApi: {
    decision: async () => ({
      target_kind: "review",
      target_id: "r1",
      hidden: true,
      reason: "Injure",
      excerpt: "…",
      decided_at: "2026-11-20T10:00:00Z",
    }),
    list: mocks.page([
      {
        id: "ap1",
        target_kind: "review",
        message: "C'est une critique.",
        status: "open",
        author: { username: "camille" },
      },
    ]),
  },
  noticeApi: {
    list: mocks.page([
      {
        id: "n1",
        category: "privacy",
        url: "https://exemple.org",
        explanation: "…",
        status: "open",
        created_at: "",
      },
    ]),
  },
  itemTypeApi: { list: mocks.page([]) },
  relationTypeApi: { list: mocks.page([]) },
  blockApi: {},
  reportApi: {},
  notificationApi: {},
  extractApiError: () => ({ message: "" }),
}));

import ModerationDecisionView from "@/views/ModerationDecisionView.vue";
import ProposalDetailView from "@/views/ProposalDetailView.vue";
import ReportView from "@/views/public/ReportView.vue";
import AppealsPanel from "./moderation/AppealsPanel.vue";
import PublicNotices from "./moderation/PublicNotices.vue";
import ProposalDiscussion from "./proposals/ProposalDiscussion.vue";
import ArticleSection from "./review/ArticleSection.vue";
import CommentThread from "./review/CommentThread.vue";
import ReviewCard from "./review/ReviewCard.vue";
import ReviewForm from "./review/ReviewForm.vue";

async function open(component: Component, props: Record<string, unknown>) {
  const r = testRouter();
  await r.push("/ici");
  const w = mount(component, {
    props,
    global: { plugins: [ElementPlus, r] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router: r };
}
/** Quitte la page ; rend la question posée (réponse : rester), ou `null` si la page s'est quittée. */
async function leave(r: Router, to: string) {
  void r.push(to);
  await flushPromises();
  if (r.currentRoute.value.path === to) return null;
  return answerConfirm(false);
}

const write = (selector: string) => (w: VueWrapper) =>
  w.get(selector).setValue("Un texte en cours de rédaction");
const press = (selector: string) => (w: VueWrapper) =>
  w.get(selector).trigger("click");
const byText = (text: string) => (w: VueWrapper) =>
  w
    .findAll("button")
    .find((b) => b.text() === text)!
    .trigger("click");

const review = {
  itemId: "i1",
  schema: {},
  existing: null,
  contextItems: [],
  contextLabelText: "",
};
const thread = { target: { id: "r1" }, canWrite: true };

/** Nom, composant, props, geste qui ouvre le formulaire sans rien y saisir, saisie. */
type Step = ((w: VueWrapper) => Promise<unknown>) | null;
const FORMS: [string, Component, Record<string, unknown>, Step, Step][] = [
  ["avis", ReviewForm, review, null, write("textarea")],
  [
    "note d'un avis",
    ReviewForm,
    review,
    null,
    press('[data-test="review-spoiler-input"]'),
  ],
  [
    "article",
    ArticleSection,
    { itemId: "i1" },
    press('[data-test="article-new"]'),
    write("textarea"),
  ],
  ["commentaire", CommentThread, thread, null, write("textarea")],
  [
    "commentaire modifié",
    CommentThread,
    thread,
    byText("Modifier"),
    write('[data-test="comment"] textarea'),
  ],
  [
    "discussion d'une proposition",
    ProposalDiscussion,
    { proposalId: "p1", canWrite: true },
    null,
    write("textarea"),
  ],
  [
    "décision sur une proposition",
    ProposalDetailView,
    { id: "p1" },
    null,
    write('[data-test="moderation"] textarea'),
  ],
  [
    "contestation",
    ModerationDecisionView,
    { kind: "review", id: "r1" },
    null,
    write("textarea"),
  ],
  ["signalement public", ReportView, {}, null, write("textarea")],
  ["réponse à une contestation", AppealsPanel, {}, null, write("textarea")],
  ["réponse à un signalement", PublicNotices, {}, null, write("textarea")],
];

describe("saisie d'une page gardée", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useAuthStore().token = "jeton";
    useAuthStore().user = { id: "u", username: "moi", role: "admin" } as User;
  });
  afterEach(() => {
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  it.each(FORMS)("%s", async (_name, component, props, prepare, fill) => {
    const { w, router: r } = await open(component, props);
    if (prepare) await prepare(w);
    await flushPromises();
    expect(await leave(r, "/libre"), "rien saisi, rien à demander").toBeNull();

    await fill!(w);
    await flushPromises();
    expect(await leave(r, "/ailleurs")).toMatch(/^Quitter sans/);
    expect(r.currentRoute.value.path).toBe("/libre");
    w.unmount();
    // Une page fermée ne retient plus personne.
    expect(await leave(r, "/ailleurs")).toBeNull();
  });

  it("un commentaire envoyé ne retient plus la page", async () => {
    const { w, router: r } = await open(CommentThread, thread);
    await w.get("textarea").setValue("Bien vu !");
    await w.get('[data-test="comment-form"]').trigger("submit");
    await flushPromises();
    expect(await leave(r, "/ailleurs")).toBeNull();
    w.unmount();
  });

  it.each([
    ["avis", ReviewForm, review, null],
    [
      "article",
      ArticleSection,
      { itemId: "i1" },
      press('[data-test="article-new"]'),
    ],
    ["commentaire modifié", CommentThread, thread, byText("Modifier")],
  ] as [string, Component, Record<string, unknown>, Step][])(
    "%s : « Annuler » demande aussi avant de perdre le texte",
    async (_name, component, props, prepare) => {
      const { w } = await open(component, props);
      if (prepare) await prepare(w);
      const area = () => w.get("textarea").element as HTMLTextAreaElement;
      await w.get("textarea").setValue("Un texte en cours");
      await byText("Annuler")(w);
      expect(await answerConfirm(false)).toContain("sera perdu");
      expect(area().value).toBe("Un texte en cours");
      expect(w.emitted("cancel")).toBeUndefined();
      w.unmount();
    },
  );

  it("un fil replié garde le commentaire commencé, et la page reste gardée", async () => {
    const { w, router: r } = await open(ReviewCard, {
      review: { id: "r1", rating: 8, body: "x", lang: "fr", updated_at: "" },
      comments: true,
      canComment: true,
    });
    const toggle = press('[data-test="review-comments"]');
    await toggle(w);
    await flushPromises();
    await w.get("textarea").setValue("Un commentaire en cours");
    await toggle(w);
    expect(w.find("textarea").exists()).toBe(false);
    expect(await leave(r, "/ailleurs")).toMatch(/^Quitter sans envoyer/);
    await toggle(w);
    expect((w.get("textarea").element as HTMLTextAreaElement).value).toBe(
      "Un commentaire en cours",
    );
    w.unmount();
  });

  // Le formulaire restait ouvert d'une fiche à l'autre : l'article serait parti sur la mauvaise.
  it("article : changer d'item referme le formulaire", async () => {
    const { w } = await open(ArticleSection, { itemId: "i1" });
    await press('[data-test="article-new"]')(w);
    await w.get("textarea").setValue("Pour i1");
    await w.setProps({ itemId: "i2" });
    await flushPromises();
    expect(w.find('[data-test="article-form"]').exists()).toBe(false);
    w.unmount();
  });

  it("article : en modifier un autre demande avant de remplacer la saisie", async () => {
    const { w } = await open(ArticleSection, { itemId: "i1" });
    await press('[data-test="article-new"]')(w);
    await w.get("textarea").setValue("Un mot en cours");
    await byText("Modifier")(w);
    await answerConfirm(false);
    expect((w.get("textarea").element as HTMLTextAreaElement).value).toBe(
      "Un mot en cours",
    );
    w.unmount();
  });
});
