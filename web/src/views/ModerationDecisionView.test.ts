import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { ModerationDecision } from "@/api/types";
import { expectAccessible } from "../../tests/a11y";

const api = vi.hoisted(() => ({ decision: vi.fn(), create: vi.fn() }));
vi.mock("@/api/client", () => ({
  appealApi: api,
  extractApiError: (e: {
    message?: string;
    response?: { data?: { error?: string } };
  }) => ({ code: e?.response?.data?.error, message: e?.message ?? "" }),
}));

import ModerationDecisionView from "./ModerationDecisionView.vue";

const decision = (
  over: Partial<ModerationDecision> = {},
): ModerationDecision => ({
  target_kind: "review",
  target_id: "r1",
  item_id: "i1",
  hidden: true,
  reason: "Injure envers l'auteur",
  ground: "illegal",
  excerpt: "Un livre écrit par un idiot.",
  decided_at: "2026-11-20T10:00:00Z",
  ...over,
});

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push("/decision/review/r1");
  const w = mount(ModerationDecisionView, {
    props: { kind: "review", id: "r1" },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

enableAutoUnmount(afterEach);

describe("ModerationDecisionView", () => {
  beforeEach(() => {
    api.decision.mockReset();
    api.create.mockReset();
  });
  afterEach(() => ElMessage.closeAll());

  // D'une notification à l'autre, la page reste montée : elle montrait encore la première décision.
  it("change de décision avec l'adresse, sans garder la contestation commencée", async () => {
    api.decision.mockResolvedValue(decision());
    const w = await mountView();
    await w.get("textarea").setValue("Pour la première décision");
    api.decision.mockResolvedValue(decision({ reason: "Hors sujet" }));
    await w.setProps({ kind: "comment", id: "c9" });
    await flushPromises();
    expect(api.decision).toHaveBeenLastCalledWith("comment", "c9");
    expect(w.get('[data-test="decision"]').text()).toContain("Hors sujet");
    expect((w.get("textarea").element as HTMLTextAreaElement).value).toBe("");
  });

  it("expose les motifs : motif, fondement, décision humaine, copie, recours", async () => {
    api.decision.mockResolvedValue(decision());
    const w = await mountView();
    expect(api.decision).toHaveBeenCalledWith("review", "r1");
    const card = w.get('[data-test="decision"]');
    expect(card.text()).toContain("Votre avis, masqué le 20/11/2026");
    expect(card.text()).toContain("Injure envers l'auteur");
    expect(w.get('[data-test="decision-ground"]').text()).toBe(
      "Contenu illicite",
    );
    expect(card.text()).toContain("sans traitement automatisé");
    expect(card.text()).toContain("Un livre écrit par un idiot.");
    // Décision du 2026-12-27 : ni l'article 21 du DSA ni l'instance n'offrent d'organe extrajudiciaire.
    expect(card.text()).toContain("saisir la justice");
    expect(card.text()).not.toContain("extrajudiciaire");
    expect(w.get('[data-test="decision-state"]').text()).toBe(
      "Le contenu est toujours masqué.",
    );
    expect(card.get('a[href="/items/i1"]').text()).toBe("Voir la fiche");
    expect(w.find('[data-test="appeal-form"]').exists()).toBe(true);
    await expectAccessible(w, "ModerationDecisionView");
  });

  it("conteste la décision, puis montre la contestation en attente", async () => {
    api.decision.mockResolvedValue(decision());
    api.create.mockResolvedValue({
      id: "ap1",
      target_kind: "review",
      target_id: "r1",
      message: "C'est une critique du livre.",
      status: "open",
      created_at: "2026-11-21T09:00:00Z",
    });
    const w = await mountView();
    const submit = w.get('[data-test="appeal-submit"]');
    expect(submit.attributes("disabled")).toBeDefined();
    await w.get("textarea").setValue("  C'est une critique du livre.  ");
    expect(submit.attributes("disabled")).toBeUndefined();
    await w.get('[data-test="appeal-form"]').trigger("submit");
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith(
      "review",
      "r1",
      "C'est une critique du livre.",
    );
    expect(w.get('[data-test="appeal-status"]').text()).toBe(
      "Contestation envoyée le 21/11/2026, en attente de réponse.",
    );
    expect(w.find('[data-test="appeal-form"]').exists()).toBe(false);
    expect(document.activeElement).toBe(
      w.get('[data-test="appeal"] h2').element,
    );
  });

  it("montre la réponse d'une contestation, et ne propose rien sur un contenu rétabli", async () => {
    api.decision.mockResolvedValue(
      decision({
        hidden: false,
        ground: undefined,
        item_id: undefined,
        appeal: {
          id: "ap1",
          target_kind: "review",
          target_id: "r1",
          message: "Je conteste.",
          status: "overturned",
          decision: "Critique du livre, admise.",
          decided_at: "2026-11-22T09:00:00Z",
          created_at: "2026-11-21T09:00:00Z",
        },
      }),
    );
    const w = await mountView();
    expect(w.get('[data-test="decision-ground"]').text()).toContain(
      "Non précisé",
    );
    expect(w.get('[data-test="decision-state"]').text()).toBe(
      "Le contenu a été rétabli depuis.",
    );
    expect(w.get('[data-test="appeal-status"]').text()).toBe(
      "Contestation acceptée le 22/11/2026 : le contenu est rétabli.",
    );
    expect(w.get('[data-test="appeal-answer"]').text()).toBe(
      "Critique du livre, admise.",
    );
    expect(w.find('[data-test="appeal-form"]').exists()).toBe(false);
    expect(w.find('a[href^="/items/"]').exists()).toBe(false);
  });

  it("garde la saisie quand l'envoi échoue, et le dit", async () => {
    api.decision.mockResolvedValue(decision());
    api.create.mockRejectedValue(new Error("déjà ouverte"));
    const w = await mountView();
    await w.get("textarea").setValue("C'est une critique du livre.");
    await w.get('[data-test="appeal-form"]').trigger("submit");
    await flushPromises();
    expect(document.querySelector(".el-message--error")?.textContent).toContain(
      "déjà ouverte",
    );
    expect((w.get("textarea").element as HTMLTextAreaElement).value).toBe(
      "C'est une critique du livre.",
    );
  });

  it("dit qu'aucune décision ne concerne ce contenu, et réessaie après une panne", async () => {
    api.decision.mockRejectedValueOnce({
      response: { data: { error: "not_found" } },
    });
    const gone = await mountView();
    expect(gone.get('[data-test="load-error"]').text()).toContain(
      "Aucune décision de modération ne concerne ce contenu.",
    );
    gone.unmount();

    api.decision
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValueOnce(decision());
    const w = await mountView();
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="decision"]').exists()).toBe(true);
  });
});
