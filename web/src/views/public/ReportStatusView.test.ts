import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { expectAccessible } from "../../../tests/a11y";

const api = vi.hoisted(() => ({ status: vi.fn() }));
vi.mock("@/api/client", () => ({
  noticeApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import ReportStatusView from "./ReportStatusView.vue";

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/report/status", component: ReportStatusView }],
  });
  await router.push(path);
  const w = mount(ReportStatusView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

enableAutoUnmount(afterEach);

describe("ReportStatusView", () => {
  beforeEach(() => api.status.mockReset());

  it("montre l'état du signalement et les motifs de la décision", async () => {
    api.status.mockResolvedValue({
      category: "harassment",
      status: "actioned",
      decision: "Avis masqué : il menaçait un membre.",
      created_at: "2026-11-20T10:00:00Z",
      decided_at: "2026-11-21T09:00:00Z",
    });
    const w = await mountAt("/report/status?token=tok");
    expect(api.status).toHaveBeenCalledWith("tok");
    const card = w.get('[data-test="notice-status"]');
    expect(card.text()).toContain("Harcèlement ou menaces");
    expect(card.text()).toContain("Contenu retiré ou masqué");
    expect(card.text()).toContain("Reçu le 20/11/2026");
    expect(card.text()).toContain("Décidé le 21/11/2026");
    expect(card.get("h2").text()).toBe("Motifs de la décision");
    expect(card.text()).toContain("Avis masqué : il menaçait un membre.");
    await expectAccessible(w, "ReportStatusView");
  });

  it("dit qu'un signalement attend son examen", async () => {
    api.status.mockResolvedValue({
      category: "privacy",
      status: "open",
      created_at: "2026-11-20T10:00:00Z",
    });
    const w = await mountAt("/report/status?token=tok");
    const card = w.get('[data-test="notice-status"]');
    expect(card.text()).toContain("En attente d'examen");
    expect(card.find("h2").exists()).toBe(false);
  });

  it("dit qu'un lien est incomplet, sans rien demander", async () => {
    const w = await mountAt("/report/status");
    expect(w.text()).toContain("Ce lien de suivi est incomplet.");
    expect(api.status).not.toHaveBeenCalled();
  });

  it("distingue un lien inconnu d'une erreur, qui se réessaie", async () => {
    api.status.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 404 },
    });
    const unknown = await mountAt("/report/status?token=perdu");
    expect(unknown.find('[data-test="notice-unknown"]').exists()).toBe(true);

    api.status
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValueOnce({
        category: "other",
        status: "dismissed",
        decision: "Rien d'illicite.",
        created_at: "2026-11-20T10:00:00Z",
        decided_at: "2026-11-21T09:00:00Z",
      });
    const failed = await mountAt("/report/status?token=tok");
    expect(failed.get('[data-test="load-error"]').text()).toContain("réseau");
    await failed.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(failed.get('[data-test="notice-status"]').text()).toContain(
      "Sans suite",
    );
  });
});
