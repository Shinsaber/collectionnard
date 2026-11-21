import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import type { ModerationLogEntry } from "@/api/types";

import ModerationLog from "./ModerationLog.vue";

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

function mountLog(
  entries: ModerationLogEntry[],
  over: { total?: number; page?: number; loading?: boolean } = {},
) {
  return mount(ModerationLog, {
    props: {
      entries,
      total: over.total ?? entries.length,
      page: over.page ?? 1,
      perPage: 20,
      loading: over.loading ?? false,
    },
    global: { plugins: [ElementPlus] },
  });
}

const rows = (w: ReturnType<typeof mountLog>) =>
  w.findAll('[data-test="moderation-log"] > li');

describe("ModerationLog", () => {
  it("liste les décisions : action, sorte, modérateur, auteur, motif et extrait", () => {
    const w = mountLog([
      logEntry({ ground: "terms" }),
      logEntry({
        id: "l2",
        action: "dismiss",
        target_kind: "article",
        target_id: "a1",
        moderator: undefined,
        reason: "",
        excerpt: "",
        still_hidden: false,
      }),
    ]);
    const [hidden, dismissed] = rows(w);
    expect(hidden!.text()).toContain("Masqué");
    expect(hidden!.text()).toContain("avis");
    expect(hidden!.text()).toContain("par modo");
    expect(hidden!.find("button.text-link").text()).toBe("camille");
    expect(hidden!.text()).toContain("« Publicité »");
    // Phase 8, lot 4b : le fondement du masquage suit son motif.
    expect(hidden!.get('[data-test="log-ground"]').text()).toBe(
      "Règles des conditions d'utilisation",
    );
    expect(hidden!.text()).toContain("Achetez ici");
    expect(dismissed!.text()).toContain("Classé sans suite");
    expect(dismissed!.text()).toContain("article");
    expect(dismissed!.text()).toContain("par ?");
    expect(dismissed!.text()).not.toContain("«");
    expect(w.find(".el-pager").exists()).toBe(false);
  });

  // Audit U-055 : sur une instance neuve, l'onglet « Journal » était une liste vide, sans un mot.
  it("dit qu'il n'y a encore aucune décision", () => {
    const w = mountLog([]);
    expect(w.get('[data-test="moderation-log-empty"]').text()).toBe(
      "Aucune décision pour l'instant.",
    );
    expect(w.find('[data-test="moderation-log"]').exists()).toBe(false);
  });

  // Audit U-048 : « Rétablir » et le nom de l'auteur ne disaient ni quoi ni ce qu'ils ouvrent.
  it("nomme ce que rétablit le bouton, et l'historique qu'ouvre le nom de l'auteur", () => {
    const w = mountLog([logEntry({})]);
    expect(
      w.get('[data-test="moderation-restore"]').attributes("aria-label"),
    ).toMatch(/^Rétablir : .+ par camille$/);
    expect(w.get("button.text-link").attributes("aria-label")).toBe(
      "camille : voir son historique",
    );
  });

  it("ne propose de rétablir qu'un masquage encore en vigueur", () => {
    const w = mountLog([
      logEntry({}),
      logEntry({ id: "l2", still_hidden: false }),
      logEntry({ id: "l3", action: "restore", still_hidden: true }),
      logEntry({ id: "l4", action: "dismiss" }),
    ]);
    expect(
      rows(w).map((e) => e.find('[data-test="moderation-restore"]').exists()),
    ).toEqual([true, false, false, false]);
  });

  it("remonte le rétablissement avec la sorte et l'identifiant du contenu", async () => {
    const w = mountLog([logEntry({ target_kind: "comment", target_id: "c1" })]);
    await w.find('[data-test="moderation-restore"]').trigger("click");
    expect(w.emitted("act")).toEqual([["comment", "c1", "restore"]]);
  });

  it("demande l'historique de l'auteur, et ne le propose pas sans auteur", async () => {
    const w = mountLog([
      logEntry({}),
      logEntry({ id: "l2", author_id: undefined, target_author: undefined }),
    ]);
    const [first, anonymous] = rows(w);
    await first!.find("button.text-link").trigger("click");
    expect(w.emitted("history")).toEqual([["u-cam"]]);
    expect(anonymous!.find("button.text-link").exists()).toBe(false);
  });

  it("remonte la page demandée", async () => {
    const w = mountLog([logEntry({})], { total: 45 });
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "3")!
      .trigger("click");
    expect(w.emitted("page")).toEqual([[3]]);
  });

  it("montre l'indicateur de chargement à la place de la liste", () => {
    const w = mountLog([logEntry({})], { loading: true });
    expect(w.find('[role="status"]').exists()).toBe(true);
    expect(w.find('[data-test="moderation-log"]').exists()).toBe(false);
  });
});
