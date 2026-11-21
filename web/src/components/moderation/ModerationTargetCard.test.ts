import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import type {
  Article,
  Comment,
  Item,
  ModerationItem,
  Report,
  Review,
  ReviewType,
} from "@/api/types";

import ModerationTargetCard from "./ModerationTargetCard.vue";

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
    properties: {
      story: { type: "integer", minimum: 0, maximum: 10 },
      art: { type: "integer", minimum: 0, maximum: 10 },
    },
    "x-order": ["story", "art"],
    "x-labels": { fr: { story: "Scénario", art: "Dessin" } },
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
  visibility: "friends",
  author: { username: "camille", display_name: "Camille" },
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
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
  comment_count: 1,
  comments_closed: false,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};
const comment: Comment = {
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
const report = (over: Partial<Report> = {}): Report => ({
  id: "rep1",
  target_kind: "review",
  target_id: "r1",
  reason: "spam",
  details: "Lien vers une boutique",
  status: "open",
  reporter_id: "u-dom",
  reporter: { username: "dom", display_name: "Dominique" },
  reporter_dismissed: 0,
  created_at: "2026-11-02T00:00:00Z",
  ...over,
});
const reportedReview: ModerationItem = {
  target_kind: "review",
  target_id: "r1",
  author_id: "u-cam",
  review,
  review_type: reviewType,
  item,
  reports: [
    report(),
    report({
      id: "rep2",
      reason: "off_topic",
      details: "",
      reporter_id: "u-sam",
      reporter: { username: "sam" },
      reporter_dismissed: 3,
    }),
  ],
  author_recap: { hidden_90d: 2, hidden_total: 5, dismissed_reports_90d: 0 },
};

function mountCard(entry: ModerationItem) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  return mount(ModerationTargetCard, {
    props: { entry },
    global: { plugins: [ElementPlus, router] },
  });
}

describe("ModerationTargetCard", () => {
  it("montre un avis signalé : la fiche, l'avis, ses critères, ses signalements et le récapitulatif de l'auteur", () => {
    const w = mountCard(reportedReview);
    expect(w.find('a[href="/items/i1"]').text()).toBe("Dragon Ball");
    expect(w.text()).toContain("Camille");
    expect(w.text()).toContain("Amis");
    expect(w.text()).toContain("Un classique, à lire et relire.");
    expect(w.find('[data-test="review-criteria"]').text()).toContain("Dessin");
    expect(w.find('[data-test="author-recap"]').text()).toBe(
      "Masqué 2 fois en 90 jours (5 au total)",
    );
    const reports = w.findAll('[data-test="moderation-reports"] > li');
    expect(reports).toHaveLength(2);
    expect(reports[0]!.text()).toContain("Spam ou publicité");
    expect(reports[0]!.text()).toContain("Dominique");
    expect(reports[0]!.text()).toContain("Lien vers une boutique");
    // Aucun signalement classé chez ce signaleur : rien n'est dit.
    expect(reports[0]!.text()).not.toContain("classé");
    expect(reports[1]!.text()).toContain("Hors sujet");
    expect(reports[1]!.text()).toContain("sam");
    expect(reports[1]!.text()).toContain("3 signalements classés sans suite");
    expect(w.text()).not.toContain("Avis supprimé");
    expect(w.find('[data-test="moderation-comment"]').exists()).toBe(false);
    expect(w.find('[data-test="moderation-article"]').exists()).toBe(false);
  });

  // Phase 8, lot 4c : un profil signalé se lit comme ses lecteurs le voient, et se modère comme un profil.
  it("montre un profil signalé et le modère comme un profil", async () => {
    const w = mountCard({
      ...reportedReview,
      target_kind: "profile",
      target_id: "u-cam",
      review: undefined,
      review_type: undefined,
      item: undefined,
      profile: {
        username: "camille",
        display_name: "Le Furieux",
        bio: "Je déteste ce site.",
        profile_visibility: "members",
        created_at: "2026-11-01T00:00:00Z",
      },
    });
    const card = w.get('[data-test="moderation-profile"]');
    expect(card.get('a[href="/u/camille"]').text()).toBe("Le Furieux");
    expect(card.text()).toContain("@camille");
    expect(card.text()).toContain("Je déteste ce site.");
    expect(w.text()).not.toContain("Contenu supprimé");
    await w.find('[data-test="moderation-hide"]').trigger("click");
    expect(w.emitted("act")).toEqual([["profile", "u-cam", "hide"]]);
  });

  it("remonte la décision avec la sorte et l'identifiant de la cible", async () => {
    const w = mountCard(reportedReview);
    await w.find('[data-test="moderation-hide"]').trigger("click");
    await w.find('[data-test="moderation-dismiss"]').trigger("click");
    expect(w.emitted("act")).toEqual([
      ["review", "r1", "hide"],
      ["review", "r1", "dismiss"],
    ]);
  });

  it("demande l'historique de l'auteur ou d'un signaleur", async () => {
    const w = mountCard(reportedReview);
    await w.find('[data-test="author-recap"]').trigger("click");
    const reporters = w.findAll('[data-test="moderation-reports"] button');
    // Audit U-048 : le nom du signaleur ouvrait son historique sans le dire.
    expect(reporters[1]!.attributes("aria-label")).toMatch(
      / : voir son historique$/,
    );
    await reporters[1]!.trigger("click");
    expect(w.emitted("history")).toEqual([["u-cam"], ["u-sam"]]);
  });

  it("montre un commentaire signalé dans le fil d'un article, et le modère comme un commentaire", async () => {
    const w = mountCard({
      ...reportedReview,
      target_kind: "comment",
      target_id: "c2",
      review: undefined,
      article: { ...article, author: undefined },
      comment,
    });
    expect(w.find('[data-test="moderation-comment"]').text()).toContain(
      "Commentaire de eve",
    );
    expect(w.text()).toContain("Merci pour le lien");
    expect(w.text()).toContain("Dans le fil de cet article :");
    const card = w.find('[data-test="moderation-article"]');
    expect(card.text()).toContain("Toriyama, une vie");
    expect(card.text()).toContain("par ?");
    const link = card.find('a[target="_blank"]');
    expect(link.attributes("href")).toBe("https://exemple.org/toriyama");
    expect(link.attributes("rel")).toContain("nofollow");
    expect(link.attributes("rel")).toContain("ugc");
    expect(w.find('[data-test="review-card"]').exists()).toBe(false);
    expect(w.text()).not.toContain("Avis supprimé");
    await w.find('[data-test="moderation-dismiss"]').trigger("click");
    expect(w.emitted("act")).toEqual([["comment", "c2", "dismiss"]]);
  });

  // Lots E et G, tranchés le 2026-11-14 : le message nommait un avis pour un commentaire ou un article, et un
  // commentaire supprimé dont le fil restait affiché n'avait ni décision ni explication.
  it("dit qu'un contenu a été supprimé, quelle que soit sa sorte, et n'offre aucune décision", () => {
    const entries: ModerationItem[] = [
      { ...reportedReview, review: undefined },
      {
        ...reportedReview,
        target_kind: "article",
        target_id: "a1",
        review: undefined,
      },
      // Commentaire supprimé : l'avis de son fil reste affiché.
      { ...reportedReview, target_kind: "comment", target_id: "c1" },
    ];
    for (const entry of entries) {
      const w = mountCard(entry);
      expect(w.text()).toContain("Contenu supprimé depuis le signalement.");
      expect(w.text()).not.toContain("Avis supprimé");
      expect(w.find('[data-test="moderation-hide"]').exists()).toBe(false);
      expect(w.find('[data-test="moderation-dismiss"]').exists()).toBe(false);
    }
    const commentGone = mountCard(entries[2]!);
    expect(commentGone.find('[data-test="review-card"]').exists()).toBe(true);
  });

  it("ne propose pas l'historique d'un auteur inconnu", () => {
    const w = mountCard({ ...reportedReview, author_id: "", item: undefined });
    expect(w.find('[data-test="author-recap"]').exists()).toBe(false);
    expect(w.find('a[href="/items/i1"]').exists()).toBe(false);
  });
});
