import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import { useAuthStore } from "@/stores/auth";
import { useNotificationsStore } from "@/stores/notifications";
import type {
  Article,
  Item,
  ModerationHistory,
  ModerationItem,
  ModerationLogEntry,
  Report,
  Review,
  ReviewType,
} from "@/api/types";

const api = vi.hoisted(() => ({
  queue: vi.fn(),
  log: vi.fn(),
  history: vi.fn(),
  act: vi.fn(),
  count: vi.fn(),
  pendingArticles: vi.fn(),
  reviewArticle: vi.fn(),
}));
const notifications = vi.hoisted(() => ({ list: vi.fn() }));
const notices = vi.hoisted(() => ({ list: vi.fn(), decide: vi.fn() }));
const appeals = vi.hoisted(() => ({ list: vi.fn(), decide: vi.fn() }));
vi.mock("@/api/client", () => ({
  moderationApi: api,
  noticeApi: notices,
  appealApi: appeals,
  notificationApi: notifications,
  proposalApi: { reviewCount: vi.fn().mockResolvedValue(0) },
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import ModerationView from "./ModerationView.vue";

// Un manga du paquet books et son type d'avis (critères « Scénario » et « Dessin »).
const manga = fixtures.find((f) => f.name === "Manga")!;
const item = {
  id: "i1",
  item_type_id: manga.id,
  item_type: { attributes_schema: manga.schema },
  attributes: { title: "Dragon Ball" },
  created_at: "",
  updated_at: "",
} as unknown as Item;
const reviewType = {
  id: "f1000000-0000-0000-0000-000000000001",
  name: "comic_review",
  attributes_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      story: { type: "integer", minimum: 0, maximum: 10 },
      art: { type: "integer", minimum: 0, maximum: 10 },
    },
    "x-order": ["story", "art"],
    "x-labels": {
      fr: { story: "Scénario", art: "Dessin" },
      en: { story: "Story", art: "Art" },
    },
  },
  context_relation_type_ids: [],
  created_at: "",
  updated_at: "",
} satisfies ReviewType;

const review: Review = {
  id: "r1",
  item_id: "i1",
  criteria: { story: 8, art: 6 },
  rating: 7,
  body: "Un classique, à lire et relire.",
  spoiler: false,
  lang: "fr",
  visibility: "public",
  author: { username: "camille", display_name: "Camille" },
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};
const report = (over: Partial<Report> = {}): Report => ({
  id: "rep1",
  target_kind: "review",
  target_id: "r1",
  reason: "spam",
  details: "Lien vers une boutique",
  status: "open",
  reporter_id: "u-dom",
  reporter: { username: "dom" },
  reporter_dismissed: 2,
  created_at: "2026-11-02T00:00:00Z",
  ...over,
});
const recap = { hidden_90d: 1, hidden_total: 3, dismissed_reports_90d: 0 };
const reportedReview: ModerationItem = {
  target_kind: "review",
  target_id: "r1",
  author_id: "u-cam",
  review,
  review_type: reviewType,
  item,
  reports: [report()],
  author_recap: recap,
};
const article: Article = {
  id: "a1",
  item_id: "i1",
  author: { username: "lou" },
  mine: false,
  title: "Toriyama, une vie",
  url: "https://exemple.org/toriyama",
  message: "Un bel hommage",
  lang: "fr",
  status: "published",
  comment_count: 0,
  comments_closed: false,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};
const logEntry = (over: Partial<ModerationLogEntry>): ModerationLogEntry => ({
  id: "l1",
  action: "hide",
  target_kind: "review",
  target_id: "r1",
  target_author: { username: "camille" },
  author_id: "u-cam",
  moderator: { username: "modo" },
  reason: "Publicité",
  excerpt: "Achetez ici",
  still_hidden: true,
  created_at: "2026-11-05T10:00:00Z",
  ...over,
});
const page = <T>(data: T[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

let lastRouter: ReturnType<typeof createRouter>;
async function mountView(path = "/moderation") {
  useAuthStore().user = {
    id: "u-modo",
    username: "modo",
    email: "",
    role: "moderator",
    created_at: "",
    updated_at: "",
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push(path);
  lastRouter = router;
  const w = mount(ModerationView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

async function openTab(w: VueWrapper, label: string) {
  const tab = w
    .findAll(".el-tabs__item")
    .find((el) => el.text().startsWith(label));
  await tab!.trigger("click");
  await flushPromises();
}

/** Bouton principal de la boîte de confirmation ou de saisie ouverte. */
async function confirmBox() {
  (
    document.querySelector(
      ".el-message-box__btns .el-button--primary",
    ) as HTMLButtonElement
  ).click();
  await flushPromises();
}

const errorShown = () =>
  document.querySelector(".el-message--error")?.textContent ?? "";

describe("ModerationView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    notifications.list
      .mockReset()
      .mockResolvedValue({ ...page([]), unread: 0 });
    api.queue.mockResolvedValue(page([]));
    api.log.mockResolvedValue(page([]));
    api.pendingArticles.mockResolvedValue(page([]));
    notices.list.mockReset().mockResolvedValue(page([]));
    appeals.list.mockReset().mockResolvedValue(page([]));
    api.count.mockResolvedValue({
      count: 0,
      pending_articles: 0,
      open_notices: 0,
      open_appeals: 0,
    });
    api.act.mockResolvedValue(undefined);
    api.reviewArticle.mockResolvedValue(undefined);
  });
  afterEach(() => {
    ElMessageBox.close();
    ElMessage.closeAll();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  // ── À traiter ───────────────────────────────────────────────────────

  it("montre un avis signalé : la fiche, l'avis et ses critères, les signalements, le récapitulatif de l'auteur", async () => {
    api.queue.mockResolvedValue(page([reportedReview]));
    const w = await mountView();
    expect(api.queue).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    expect(w.find('[data-test="moderation-tabs"]').text()).toContain(
      "À traiter · 1",
    );
    const entry = w.find('[data-test="moderation-item"]');
    expect(entry.find('a[href="/items/i1"]').text()).toBe("Dragon Ball");
    expect(entry.text()).toContain("Camille");
    expect(entry.text()).toContain("Public");
    expect(entry.text()).toContain("Un classique, à lire et relire.");
    expect(entry.find('[data-test="review-criteria"]').text()).toContain(
      "Scénario",
    );
    expect(entry.find('[data-test="author-recap"]').text()).toBe(
      "Masqué 1 fois en 90 jours (3 au total)",
    );
    const reports = entry.find('[data-test="moderation-reports"]');
    expect(reports.text()).toContain("Spam ou publicité");
    expect(reports.text()).toContain("dom");
    expect(reports.text()).toContain("2 signalements classés sans suite");
    expect(reports.text()).toContain("Lien vers une boutique");
    expect(entry.text()).not.toContain("Avis supprimé");
    expect(entry.find('[data-test="moderation-hide"]').exists()).toBe(true);
    w.unmount();
  });

  it("dit que la file est vide", async () => {
    const w = await mountView();
    expect(w.find('[data-test="moderation-tabs"]').text()).toContain(
      "À traiter · 0",
    );
    expect(w.text()).toContain("Aucun contenu signalé.");
    expect(w.find('[data-test="moderation-item"]').exists()).toBe(false);
    w.unmount();
  });

  it("n'offre aucune action sur un avis supprimé par son auteur depuis le signalement", async () => {
    api.queue.mockResolvedValue(
      page([{ ...reportedReview, review: undefined }]),
    );
    const w = await mountView();
    const entry = w.find('[data-test="moderation-item"]');
    expect(entry.text()).toContain("Contenu supprimé depuis le signalement.");
    expect(entry.find('[data-test="moderation-hide"]').exists()).toBe(false);
    expect(entry.find('[data-test="moderation-dismiss"]').exists()).toBe(false);
    w.unmount();
  });

  it("masque un avis avec un motif, recharge la file et la pastille de la cloche", async () => {
    api.queue
      .mockResolvedValueOnce(page([reportedReview]))
      .mockResolvedValueOnce(page([]));
    api.count.mockResolvedValue({
      count: 4,
      pending_articles: 1,
      open_notices: 0,
      open_appeals: 0,
    });
    const w = await mountView();
    await w.find('[data-test="moderation-hide"]').trigger("click");
    await flushPromises();
    const input = document.querySelector(
      ".el-message-box__input input",
    ) as HTMLInputElement;
    input.value = "  Publicité déguisée ";
    input.dispatchEvent(new Event("input"));
    await confirmBox();
    expect(api.act).toHaveBeenCalledWith(
      "review",
      "r1",
      "hide",
      "Publicité déguisée",
      "terms",
    );
    expect(api.queue).toHaveBeenCalledTimes(2);
    expect(w.text()).toContain("Aucun contenu signalé.");
    expect(useNotificationsStore().toModerate).toBe(5);
    w.unmount();
  });

  // Phase 8, lot 4b : le fondement d'un masquage (DSA art. 17) est demandé, « illicite » d'abord si on le signale.
  it("propose le fondement « illicite » quand un signalement le dit, et l'envoie", async () => {
    api.queue.mockResolvedValue(
      page([{ ...reportedReview, reports: [report({ reason: "illegal" })] }]),
    );
    const w = await mountView();
    await w.find('[data-test="moderation-hide"]').trigger("click");
    await flushPromises();
    const radios = [
      ...document.querySelectorAll<HTMLInputElement>(
        '[data-test="hide-ground"] input[type="radio"]',
      ),
    ];
    expect(radios.map((r) => r.checked)).toEqual([false, true]);
    const input = document.querySelector(
      ".el-message-box__input input",
    ) as HTMLInputElement;
    input.value = "Menaces";
    input.dispatchEvent(new Event("input"));
    await confirmBox();
    expect(api.act).toHaveBeenCalledWith(
      "review",
      "r1",
      "hide",
      "Menaces",
      "illegal",
    );
    w.unmount();
  });

  it("affiche dans l'onglet le nombre de contestations en attente", async () => {
    appeals.list.mockResolvedValue(
      page([
        {
          id: "ap1",
          target_kind: "review" as const,
          target_id: "r1",
          message: "C'est une critique du livre.",
          status: "open" as const,
          created_at: "2026-11-20T10:00:00Z",
          author: { username: "camille" },
        },
      ]),
    );
    const w = await mountView("/moderation?tab=appeals");
    expect(w.find('[data-test="moderation-tabs"]').text()).toContain(
      "Contestations · 1",
    );
    expect(w.findAll('[data-test="appeal"]')).toHaveLength(1);
    w.unmount();
  });

  it("refuse de masquer sans motif", async () => {
    api.queue.mockResolvedValue(page([reportedReview]));
    const w = await mountView();
    await w.find('[data-test="moderation-hide"]').trigger("click");
    await flushPromises();
    await confirmBox();
    expect(
      document.querySelector(".el-message-box__errormsg")?.textContent,
    ).toContain("Ce champ est requis");
    expect(api.act).not.toHaveBeenCalled();
    w.unmount();
  });

  it("classe sans suite les signalements d'un commentaire après confirmation", async () => {
    api.queue.mockResolvedValue(
      page([
        {
          ...reportedReview,
          target_kind: "comment",
          target_id: "c1",
          comment: {
            id: "c1",
            target_kind: "review",
            target_id: "r1",
            author: { username: "eve" },
            target_author: false,
            mine: false,
            body: "Spoiler : il gagne à la fin",
            created_at: "",
            updated_at: "",
          },
          reports: [report({ target_kind: "comment", target_id: "c1" })],
        },
      ]),
    );
    const w = await mountView();
    const entry = w.find('[data-test="moderation-item"]');
    expect(entry.find('[data-test="moderation-comment"]').text()).toContain(
      "Commentaire de eve",
    );
    expect(entry.text()).toContain("Spoiler : il gagne à la fin");
    expect(entry.text()).toContain("Dans le fil de cet avis :");
    await entry.find('[data-test="moderation-dismiss"]').trigger("click");
    await flushPromises();
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      "Classer sans suite les signalements",
    );
    await confirmBox();
    expect(api.act).toHaveBeenCalledWith(
      "comment",
      "c1",
      "dismiss",
      "",
      undefined,
    );
    expect(api.queue).toHaveBeenCalledTimes(2);
    w.unmount();
  });

  // Audit U-032 : la file était remplacée par l'indicateur le temps du rechargement, et le focus tombait sur body.
  it("garde la file pendant le rechargement, puis place le focus sur la cible suivante", async () => {
    const second = { ...reportedReview, target_id: "r2" };
    let reload!: (v: unknown) => void;
    api.queue
      .mockResolvedValueOnce(page([reportedReview, second]))
      .mockReturnValueOnce(new Promise((r) => (reload = r)))
      .mockResolvedValue(page([]));
    const w = await mountView();
    await w.find('[data-test="moderation-dismiss"]').trigger("click");
    await flushPromises();
    await confirmBox();
    // Rechargement en cours : la file reste là, marquée occupée.
    expect(w.findAll('[data-test="moderation-item"]')).toHaveLength(2);
    expect(
      w.find('[data-test="moderation-queue"]').attributes("aria-busy"),
    ).toBe("true");

    reload(page([second]));
    await flushPromises();
    const cards = w.findAll('[data-test="moderation-item"]');
    expect(cards).toHaveLength(1);
    expect(document.activeElement).toBe(cards[0]!.element);

    // Plus rien à traiter : le focus va au message de file vide.
    await cards[0]!.find('[data-test="moderation-dismiss"]').trigger("click");
    await flushPromises();
    // La première boîte peut encore être là, en train de se fermer : on répond à la dernière ouverte.
    [
      ...document.querySelectorAll<HTMLButtonElement>(
        ".el-message-box__btns .el-button--primary",
      ),
    ]
      .slice(-1)[0]!
      .click();
    await flushPromises();
    expect(document.activeElement).toBe(
      w.get('[data-test="moderation-empty"]').element,
    );
    w.unmount();
  });

  it("ne classe rien quand la confirmation est annulée", async () => {
    api.queue.mockResolvedValue(page([reportedReview]));
    const w = await mountView();
    await w.find('[data-test="moderation-dismiss"]').trigger("click");
    await flushPromises();
    (
      document.querySelector(
        ".el-message-box__btns .el-button:not(.el-button--primary)",
      ) as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(api.act).not.toHaveBeenCalled();
    w.unmount();
  });

  it("montre un article signalé, son lien marqué comme contenu d'utilisateur, et le modère comme un article", async () => {
    api.queue.mockResolvedValue(
      page([
        {
          ...reportedReview,
          target_kind: "article",
          target_id: "a1",
          review: undefined,
          article,
          reports: [report({ target_kind: "article", target_id: "a1" })],
        },
      ]),
    );
    const w = await mountView();
    const card = w.find('[data-test="moderation-article"]');
    expect(card.text()).toContain("Toriyama, une vie");
    expect(card.text()).toContain("Un bel hommage");
    expect(card.text()).toContain("par lou");
    const link = card.find('a[target="_blank"]');
    expect(link.attributes("href")).toBe("https://exemple.org/toriyama");
    expect(link.attributes("rel")).toContain("nofollow");
    expect(link.attributes("rel")).toContain("ugc");
    await w.find('[data-test="moderation-dismiss"]').trigger("click");
    await flushPromises();
    await confirmBox();
    expect(api.act).toHaveBeenCalledWith(
      "article",
      "a1",
      "dismiss",
      "",
      undefined,
    );
    w.unmount();
  });

  // Lot E (audit 2026-11-11) : le message d'un avis supprimé suivait toute entrée sans avis.
  it("ne dit pas « avis supprimé » sous un article ni sous un commentaire de son fil", async () => {
    const comment = {
      id: "c2",
      target_kind: "article",
      target_id: "a1",
      author: { username: "eve" },
      target_author: false,
      mine: false,
      body: "Merci pour le lien",
      created_at: "",
      updated_at: "",
    };
    api.queue.mockResolvedValue(
      page([
        {
          ...reportedReview,
          target_kind: "article",
          target_id: "a1",
          review: undefined,
          article,
          reports: [report({ target_kind: "article", target_id: "a1" })],
        },
        {
          ...reportedReview,
          target_kind: "comment",
          target_id: "c2",
          review: undefined,
          article,
          comment,
          reports: [report({ target_kind: "comment", target_id: "c2" })],
        },
      ]),
    );
    const w = await mountView();
    const entries = w.findAll('[data-test="moderation-item"]');
    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      expect(entry.text()).not.toContain("Avis supprimé");
      expect(entry.find('[data-test="moderation-dismiss"]').exists()).toBe(
        true,
      );
    }
    w.unmount();
  });

  // Lot E, tranché le 2026-11-14 : confirmations et messages parlaient d'« avis » pour un commentaire ou un article.
  describe("ne parle pas d'avis en modérant un commentaire ou un article", () => {
    const reportedComment = {
      ...reportedReview,
      target_kind: "comment",
      target_id: "c1",
      comment: {
        id: "c1",
        target_kind: "review",
        target_id: "r1",
        author: { username: "eve" },
        target_author: false,
        mine: false,
        body: "Spoiler : il gagne à la fin",
        created_at: "",
        updated_at: "",
      },
      reports: [report({ target_kind: "comment", target_id: "c1" })],
    };
    const boxText = () =>
      document.querySelector(".el-message-box")?.textContent ?? "";
    const successText = () =>
      [...document.querySelectorAll(".el-message--success")]
        .map((e) => e.textContent)
        .join(" ");

    it("classer sans suite", async () => {
      api.queue.mockResolvedValue(page([reportedComment]));
      const w = await mountView();
      await w.find('[data-test="moderation-dismiss"]').trigger("click");
      await flushPromises();
      expect(boxText()).toContain(
        "Classer sans suite les signalements de ce contenu ?",
      );
      w.unmount();
    });

    it("masquer", async () => {
      api.queue.mockResolvedValue(page([reportedComment]));
      const w = await mountView();
      await w.find('[data-test="moderation-hide"]').trigger("click");
      await flushPromises();
      const input = document.querySelector(
        ".el-message-box__input input",
      ) as HTMLInputElement;
      input.value = "Divulgâcheur";
      input.dispatchEvent(new Event("input"));
      await confirmBox();
      expect(api.act).toHaveBeenCalledWith(
        "comment",
        "c1",
        "hide",
        "Divulgâcheur",
        "terms",
      );
      expect(successText()).toContain("Contenu masqué, auteur prévenu");
      w.unmount();
    });

    it("rétablir", async () => {
      api.log.mockResolvedValue(
        page([logEntry({ target_kind: "article", target_id: "a1" })]),
      );
      const w = await mountView();
      await openTab(w, "Journal");
      await w.find('[data-test="moderation-restore"]').trigger("click");
      await flushPromises();
      expect(boxText()).toContain(
        "Rétablir ce contenu ? Son auteur sera prévenu.",
      );
      await confirmBox();
      expect(api.act).toHaveBeenCalledWith(
        "article",
        "a1",
        "restore",
        "",
        undefined,
      );
      expect(successText()).toContain("Contenu rétabli, auteur prévenu");
      w.unmount();
    });
  });

  it("garde la file quand une décision échoue, et le signale", async () => {
    api.queue.mockResolvedValue(page([reportedReview]));
    api.act.mockRejectedValue(new Error("contenu modifié"));
    const w = await mountView();
    await w.find('[data-test="moderation-dismiss"]').trigger("click");
    await flushPromises();
    await confirmBox();
    expect(errorShown()).toContain("contenu modifié");
    expect(api.queue).toHaveBeenCalledTimes(1);
    expect(api.count).not.toHaveBeenCalled();
    expect(w.findAll('[data-test="moderation-item"]')).toHaveLength(1);
    w.unmount();
  });

  // Audit U-027 : un échec s'affichait « Aucun contenu signalé ».
  it("une file qui ne se charge pas ne passe pas pour vide ; « Réessayer » recharge", async () => {
    api.queue.mockRejectedValueOnce(new Error("réseau"));
    api.queue.mockResolvedValue(page([reportedReview]));
    const w = await mountView();
    expect(w.get('[data-test="load-error"]').text()).toContain("réseau");
    expect(w.text()).not.toContain("Aucun contenu signalé.");
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.findAll('[data-test="moderation-item"]')).toHaveLength(1);
    w.unmount();
  });

  it("pagine la file : au-delà d'une page, la suivante se charge", async () => {
    api.queue.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(
        page(
          Array.from({ length: p === 2 ? 1 : 20 }, (_, i) => ({
            ...reportedReview,
            target_id: `r${p}-${i}`,
          })),
          21,
          p,
        ),
      ),
    );
    const w = await mountView();
    expect(w.findAll('[data-test="moderation-item"]')).toHaveLength(20);
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    expect(api.queue).toHaveBeenLastCalledWith({ page: 2, per_page: 20 });
    expect(w.findAll('[data-test="moderation-item"]')).toHaveLength(1);
    w.unmount();
  });

  // Lot G (audit 2026-11-11) : la dernière cible d'une page traitée, la page rechargée était vide et le
  // pager disparaissait avec elle ; la file revient à la page précédente, comme les articles en attente.
  it("revient à la page précédente quand la dernière cible d'une page est traitée", async () => {
    let treated = false;
    api.queue.mockImplementation(({ page: p }: { page: number }) => {
      const count = p === 2 ? (treated ? 0 : 1) : 20;
      return Promise.resolve(
        page(
          Array.from({ length: count }, (_, i) => ({
            ...reportedReview,
            target_id: `r${p}-${i}`,
          })),
          treated ? 20 : 21,
          p,
        ),
      );
    });
    api.act.mockImplementation(async () => {
      treated = true;
    });
    const w = await mountView();
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    await w.find('[data-test="moderation-dismiss"]').trigger("click");
    await flushPromises();
    await confirmBox();
    expect(api.queue).toHaveBeenLastCalledWith({ page: 1, per_page: 20 });
    expect(w.findAll('[data-test="moderation-item"]')).toHaveLength(20);
    w.unmount();
  });

  // ── Historique d'un membre ──────────────────────────────────────────

  it("ouvre l'historique de l'auteur : récapitulatif, décisions passées, signalements classés", async () => {
    api.queue.mockResolvedValue(page([reportedReview]));
    api.history.mockResolvedValue({
      user: { username: "camille" },
      recap: { hidden_90d: 1, hidden_total: 3, dismissed_reports_90d: 1 },
      entries: [logEntry({})],
      dismissed_reports: [report({ reason: "off_topic" })],
    } satisfies ModerationHistory);
    const w = await mountView();
    await w.find('[data-test="author-recap"]').trigger("click");
    await flushPromises();
    expect(api.history).toHaveBeenCalledWith("u-cam");
    expect(document.body.textContent).toContain("Historique de camille");
    const history = document.querySelector('[data-test="moderation-history"]')!;
    expect(history.textContent).toContain(
      "Masqué 1 fois en 90 jours (3 au total)",
    );
    expect(history.textContent).toContain("1 signalement classé sans suite");
    expect(history.textContent).toContain("« Publicité »");
    expect(history.textContent).toContain("Achetez ici");
    expect(history.textContent).toContain(
      "Ses signalements classés sans suite",
    );
    expect(history.textContent).toContain("Hors sujet");
    w.unmount();
  });

  it("ouvre l'historique d'un signaleur depuis son nom", async () => {
    api.queue.mockResolvedValue(page([reportedReview]));
    api.history.mockResolvedValue({
      user: { username: "dom" },
      recap: { hidden_90d: 0, hidden_total: 0, dismissed_reports_90d: 2 },
      entries: [],
      dismissed_reports: [],
    } satisfies ModerationHistory);
    const w = await mountView();
    await w.find('[data-test="moderation-reports"] button').trigger("click");
    await flushPromises();
    expect(api.history).toHaveBeenCalledWith("u-dom");
    const history = document.querySelector('[data-test="moderation-history"]')!;
    expect(history.textContent).toContain(
      "Rien n'a été modéré chez ce membre.",
    );
    expect(history.textContent).not.toContain(
      "Ses signalements classés sans suite",
    );
    w.unmount();
  });

  it("n'ouvre pas l'historique quand il ne se charge pas", async () => {
    api.queue.mockResolvedValue(page([reportedReview]));
    api.history.mockRejectedValue(new Error("introuvable"));
    const w = await mountView();
    await w.find('[data-test="author-recap"]').trigger("click");
    await flushPromises();
    expect(errorShown()).toContain("introuvable");
    expect(document.querySelector('[data-test="moderation-history"]')).toBe(
      null,
    );
    w.unmount();
  });

  // ── Signalements de visiteurs (Phase 8, lot 4) ──────────────────────

  it("affiche dans l'onglet le nombre de signalements de visiteurs en attente", async () => {
    notices.list.mockResolvedValue(
      page(
        ["n1", "n2"].map((id) => ({
          id,
          url: "https://collection.example.org/u/camille",
          category: "harassment" as const,
          explanation: "Ce profil menace un autre membre.",
          status: "open" as const,
          created_at: "2026-11-20T10:00:00Z",
        })),
      ),
    );
    const w = await mountView("/moderation?tab=notices");
    expect(notices.list).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      status: "open",
    });
    expect(w.find('[data-test="moderation-tabs"]').text()).toContain(
      "Visiteurs · 2",
    );
    expect(w.findAll('[data-test="notice"]')).toHaveLength(2);
    w.unmount();
  });

  // ── Articles à valider ──────────────────────────────────────────────

  function articles(n: number, from = 1): Article[] {
    return Array.from({ length: n }, (_, i) => ({
      ...article,
      id: `a${from + i}`,
      author: { username: "camille" },
      title: `Article ${from + i}`,
      url: `https://exemple.org/${from + i}`,
      message: "",
      status: "pending" as const,
    }));
  }

  it("affiche dans l'onglet le nombre d'articles en attente", async () => {
    api.pendingArticles.mockResolvedValue(page(articles(3), 3));
    const w = await mountView();
    expect(w.find('[data-test="moderation-tabs"]').text()).toContain(
      "Articles à valider · 3",
    );
    expect(w.findAll('[data-test="pending-article"]')).toHaveLength(3);
    w.unmount();
  });

  it("publie un article depuis son onglet, et le nombre de l'onglet suit", async () => {
    api.pendingArticles
      .mockResolvedValueOnce(page(articles(2), 2))
      .mockResolvedValueOnce(page(articles(1, 2), 1));
    const w = await mountView();
    await openTab(w, "Articles à valider");
    await w.find('[data-test="article-publish"]').trigger("click");
    await flushPromises();
    await confirmBox();
    expect(api.reviewArticle).toHaveBeenCalledWith("a1", true, "");
    expect(w.find('[data-test="moderation-tabs"]').text()).toContain(
      "Articles à valider · 1",
    );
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

  it("signale des articles en attente qui ne se chargent pas", async () => {
    api.pendingArticles.mockRejectedValue(new Error("réseau"));
    const w = await mountView();
    await openTab(w, "Articles à valider");
    // Audit U-027 : l'échec se dit dans l'onglet, sans « aucun article ».
    expect(w.find('[data-test="load-error"]').text()).toContain("réseau");
    expect(w.find('[data-test="pending-articles-none"]').exists()).toBe(false);
    w.unmount();
  });

  // ── Journal ─────────────────────────────────────────────────────────

  it("ne charge le journal qu'à l'ouverture de son onglet, puis le montre", async () => {
    api.log.mockResolvedValue(
      page([
        logEntry({}),
        logEntry({
          id: "l2",
          action: "dismiss",
          target_kind: "comment",
          target_id: "c1",
          reason: "",
          excerpt: "",
          still_hidden: false,
        }),
        logEntry({ id: "l3", target_id: "r2", still_hidden: false }),
      ]),
    );
    const w = await mountView();
    expect(api.log).not.toHaveBeenCalled();
    await openTab(w, "Journal");
    expect(api.log).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    const entries = w.findAll('[data-test="moderation-log"] > li');
    expect(entries).toHaveLength(3);
    expect(entries[0]!.text()).toContain("Masqué");
    expect(entries[0]!.text()).toContain("avis");
    expect(entries[0]!.text()).toContain("par modo");
    expect(entries[0]!.text()).toContain("camille");
    expect(entries[0]!.text()).toContain("« Publicité »");
    expect(entries[0]!.text()).toContain("Achetez ici");
    expect(entries[1]!.text()).toContain("Classé sans suite");
    expect(entries[1]!.text()).toContain("commentaire");
    // Seul un masquage encore en vigueur se rétablit.
    expect(
      entries.map((e) => e.find('[data-test="moderation-restore"]').exists()),
    ).toEqual([true, false, false]);
    w.unmount();
  });

  it("rétablit un avis masqué depuis le journal, après confirmation, et recharge le journal", async () => {
    api.log
      .mockResolvedValueOnce(page([logEntry({})]))
      .mockResolvedValueOnce(
        page([logEntry({ id: "l9", action: "restore" }), logEntry({})]),
      );
    const w = await mountView();
    await openTab(w, "Journal");
    await w.find('[data-test="moderation-restore"]').trigger("click");
    await flushPromises();
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      "Rétablir ce contenu ?",
    );
    await confirmBox();
    expect(api.act).toHaveBeenCalledWith(
      "review",
      "r1",
      "restore",
      "",
      undefined,
    );
    expect(api.log).toHaveBeenCalledTimes(2);
    expect(api.queue).toHaveBeenCalledTimes(2);
    expect(w.findAll('[data-test="moderation-log"] > li')).toHaveLength(2);
    w.unmount();
  });

  // Audit U-027 : un échec s'affichait comme un journal vide.
  it("un journal qui ne se charge pas ne passe pas pour vide ; « Réessayer » recharge", async () => {
    api.log.mockRejectedValueOnce(new Error("réseau"));
    api.log.mockResolvedValue(page([logEntry({})]));
    const w = await mountView();
    await openTab(w, "Journal");
    expect(w.get('[data-test="load-error"]').text()).toContain("réseau");
    expect(w.find('[data-test="moderation-log-empty"]').exists()).toBe(false);
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.findAll('[data-test="moderation-log"] > li')).toHaveLength(1);
    w.unmount();
  });
});

// Audit U-029 : le modérateur qui ouvrait un item revenait sur la page 1 de la file, onglet perdu.
describe("ModerationView — état dans l'URL", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.queue.mockResolvedValue({ ...page([reportedReview], 45), page: 2 });
    api.log.mockResolvedValue(page([]));
    document.body.innerHTML = "";
  });

  it("reprend l'onglet et les pages de l'URL, et y écrit la page choisie", async () => {
    const w = await mountView("/moderation?tab=log&page=2&lpage=3");
    expect(api.queue).toHaveBeenCalledWith({ page: 2, per_page: 20 });
    expect(api.log).toHaveBeenCalledWith(expect.objectContaining({ page: 3 }));
    expect(w.findComponent({ name: "ElTabs" }).props("modelValue")).toBe("log");
    w.findComponent({ name: "ElTabs" }).vm.$emit("update:modelValue", "queue");
    await flushPromises();
    w.findComponent({ name: "ElPagination" }).vm.$emit("current-change", 3);
    await flushPromises();
    expect(lastRouter.currentRoute.value.query).toEqual({
      page: "3",
      lpage: "3",
    });
    w.unmount();
  });
});
