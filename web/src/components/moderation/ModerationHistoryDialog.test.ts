import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ModerationHistory,
  ModerationLogEntry,
  Report,
} from "@/api/types";

const api = vi.hoisted(() => ({ history: vi.fn() }));
vi.mock("@/api/client", () => ({
  moderationApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import ModerationHistoryDialog from "./ModerationHistoryDialog.vue";

const entry = (over: Partial<ModerationLogEntry> = {}): ModerationLogEntry => ({
  id: "l1",
  action: "hide",
  target_kind: "review",
  target_id: "r1",
  moderator: { username: "modo" },
  reason: "Publicité",
  excerpt: "Achetez ici",
  still_hidden: true,
  created_at: "2026-11-05T10:00:00Z",
  ...over,
});
const dismissed: Report = {
  id: "rep1",
  target_kind: "review",
  target_id: "r9",
  reason: "off_topic",
  details: "",
  status: "dismissed",
  reporter_id: "u-cam",
  reporter_dismissed: 1,
  created_at: "2026-11-02T00:00:00Z",
};

function mountDialog() {
  return mount(ModerationHistoryDialog, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}

const shown = () => document.querySelector('[data-test="moderation-history"]');

describe("ModerationHistoryDialog", () => {
  // Accolades : une fonction renvoyée par beforeEach (ici le mock) serait rappelée après chaque test.
  beforeEach(() => {
    api.history.mockReset();
  });
  afterEach(() => {
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("ne montre rien avant d'être ouvert", () => {
    const w = mountDialog();
    expect(shown()).toBe(null);
    expect(api.history).not.toHaveBeenCalled();
    w.unmount();
  });

  it("charge et montre l'historique d'un membre : récapitulatif, décisions, signalements classés", async () => {
    api.history.mockResolvedValue({
      user: { username: "camille" },
      recap: { hidden_90d: 1, hidden_total: 3, dismissed_reports_90d: 2 },
      entries: [
        entry(),
        entry({ id: "l2", action: "restore", reason: "", excerpt: "" }),
      ],
      dismissed_reports: [dismissed],
    } satisfies ModerationHistory);
    const w = mountDialog();
    await w.vm.open("u-cam");
    await flushPromises();
    expect(api.history).toHaveBeenCalledWith("u-cam");
    expect(document.querySelector(".el-dialog__title")?.textContent).toBe(
      "Historique de camille",
    );
    const history = shown()!;
    expect(history.textContent).toContain(
      "Masqué 1 fois en 90 jours (3 au total)",
    );
    expect(history.textContent).toContain("2 signalements classés sans suite");
    const decisions = history.querySelectorAll("li.rounded-lg");
    expect(decisions).toHaveLength(2);
    expect(decisions[0]!.textContent).toContain("Masqué");
    expect(decisions[0]!.textContent).toContain("« Publicité »");
    expect(decisions[0]!.textContent).toContain("Achetez ici");
    expect(decisions[1]!.textContent).toContain("Rétabli");
    expect(decisions[1]!.textContent).not.toContain("«");
    expect(history.textContent).not.toContain(
      "Rien n'a été modéré chez ce membre.",
    );
    expect(history.textContent).toContain(
      "Ses signalements classés sans suite",
    );
    expect(history.textContent).toContain("Hors sujet");
    w.unmount();
  });

  it("dit qu'un membre n'a rien de modéré, sans liste de signalements classés", async () => {
    api.history.mockResolvedValue({
      user: { username: "dom" },
      recap: { hidden_90d: 0, hidden_total: 0, dismissed_reports_90d: 0 },
      entries: [],
      dismissed_reports: [],
    } satisfies ModerationHistory);
    const w = mountDialog();
    await w.vm.open("u-dom");
    await flushPromises();
    const history = shown()!;
    expect(history.textContent).toContain(
      "Rien n'a été modéré chez ce membre.",
    );
    expect(history.textContent).toContain(
      "aucun signalement classé sans suite",
    );
    expect(history.textContent).not.toContain(
      "Ses signalements classés sans suite",
    );
    w.unmount();
  });

  it("ne s'ouvre pas quand l'historique ne se charge pas, et le signale", async () => {
    api.history.mockRejectedValue(new Error("introuvable"));
    const w = mountDialog();
    await w.vm.open("u-x");
    await flushPromises();
    expect(document.querySelector(".el-message--error")?.textContent).toContain(
      "introuvable",
    );
    expect(shown()).toBe(null);
    w.unmount();
  });
});
