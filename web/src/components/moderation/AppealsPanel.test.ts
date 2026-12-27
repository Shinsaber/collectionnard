import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Appeal, Role } from "@/api/types";
import { useAuthStore } from "@/stores/auth";
import { expectAccessible } from "../../../tests/a11y";

const api = vi.hoisted(() => ({ list: vi.fn(), decide: vi.fn() }));
vi.mock("@/api/client", () => ({
  appealApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/stores/notifications", () => ({
  useNotificationsStore: () => ({ refresh }),
}));

import { testRouter } from "../../../tests/router";
import AppealsPanel from "./AppealsPanel.vue";

const appeal = (over: Partial<Appeal> = {}): Appeal => ({
  id: "ap1",
  target_kind: "review",
  target_id: "r1",
  message: "C'est une critique du livre.",
  status: "open",
  created_at: "2026-11-21T09:00:00Z",
  author: { username: "camille", display_name: "Camille" },
  hide: {
    id: "l1",
    action: "hide",
    target_kind: "review",
    target_id: "r1",
    moderator: { username: "dom" },
    reason: "Injure envers l'auteur",
    ground: "illegal",
    excerpt: "Un livre écrit par un idiot.",
    still_hidden: true,
    created_at: "2026-11-20T10:00:00Z",
  },
  ...over,
});
const page = (data: Appeal[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

async function mountPanel(username = "alex", role: Role = "moderator") {
  useAuthStore().user = {
    id: "u",
    username,
    email: "",
    role,
    created_at: "",
    updated_at: "",
  };
  const w = mount(AppealsPanel, {
    global: {
      plugins: [ElementPlus, testRouter()],
      stubs: { RouterLink: true },
    },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

enableAutoUnmount(afterEach);

describe("AppealsPanel", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.list.mockReset();
    api.decide.mockReset();
    refresh.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => ElMessage.closeAll());

  it("liste les contestations en attente avec le masquage contesté", async () => {
    api.list.mockResolvedValue(page([appeal()]));
    const w = await mountPanel();
    expect(api.list).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      status: "open",
    });
    const card = w.get('[data-test="appeal"]');
    expect(card.get("h3").text()).toBe("Contestation de Camille");
    expect(card.text()).toContain("Masqué par dom le 20/11/2026");
    expect(card.text()).toContain("Contenu illicite");
    expect(card.text()).toContain("Injure envers l'auteur");
    expect(card.text()).toContain("Un livre écrit par un idiot.");
    expect(card.text()).toContain("C'est une critique du livre.");
    expect(w.emitted("total")).toEqual([[1]]);
    await expectAccessible(w, "AppealsPanel");
  });

  it("rétablit le contenu avec des motifs lus par l'auteur, et recharge la pastille", async () => {
    api.list.mockResolvedValue(page([appeal()]));
    api.decide.mockImplementation(
      (id: string, d: { outcome: string; decision: string }) =>
        Promise.resolve({
          ...appeal({ id }),
          status: d.outcome,
          decision: d.decision,
        }),
    );
    const w = await mountPanel();
    const save = w.get('[data-test="appeal-save"]');
    expect(save.attributes("disabled")).toBeDefined();
    await w.findAll('input[type="radio"]')[1]!.setValue(true);
    await w.get("textarea").setValue("  Critique du livre, admise.  ");
    await w.get("form").trigger("submit");
    await flushPromises();
    expect(api.decide).toHaveBeenCalledWith("ap1", {
      outcome: "overturned",
      decision: "Critique du livre, admise.",
    });
    expect(w.get('[data-test="appeal-decided"]').text()).toBe(
      "Contenu rétabli — Critique du livre, admise.",
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("le modérateur qui a masqué ne décide pas, un admin si", async () => {
    api.list.mockResolvedValue(page([appeal()]));
    const own = await mountPanel("dom");
    expect(own.get('[data-test="appeal-own"]').text()).toContain(
      "un autre modérateur",
    );
    expect(own.find("form").exists()).toBe(false);
    own.unmount();

    const admin = await mountPanel("dom", "admin");
    expect(admin.find("form").exists()).toBe(true);
  });

  it("montre aussi les décidées, et garde le formulaire quand la décision échoue", async () => {
    api.list
      .mockResolvedValueOnce(page([appeal()]))
      .mockResolvedValueOnce(
        page([appeal({ status: "upheld", decision: "Injure confirmée." })]),
      );
    api.decide.mockRejectedValue(new Error("déjà décidée"));
    const w = await mountPanel();
    await w.get("textarea").setValue("Injure confirmée.");
    await w.get("form").trigger("submit");
    await flushPromises();
    expect(document.querySelector(".el-message--error")?.textContent).toContain(
      "déjà décidée",
    );
    expect(w.find("form").exists()).toBe(true);
    expect(refresh).not.toHaveBeenCalled();

    await w.get('[data-test="appeals-only-open"] input').setValue(false);
    await flushPromises();
    expect(api.list).toHaveBeenLastCalledWith({
      page: 1,
      per_page: 20,
      status: undefined,
    });
    expect(w.get('[data-test="appeal-decided"]').text()).toBe(
      "Masquage maintenu — Injure confirmée.",
    );
  });

  it("pagine, dit qu'il n'y a rien, et montre l'erreur d'un chargement", async () => {
    api.list.mockImplementation(({ page: p }: { page?: number } = {}) =>
      Promise.resolve(
        page([appeal({ id: `ap${p}`, message: `Page ${p}` })], 45, p),
      ),
    );
    const w = await mountPanel();
    await w
      .get('[data-test="appeals-pager"]')
      .findAll("li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    expect(w.text()).toContain("Page 2");
    w.unmount();

    api.list.mockReset().mockResolvedValue(page([]));
    const none = await mountPanel();
    expect(none.get('[data-test="appeals-none"]').text()).toBe(
      "Aucune contestation.",
    );
    none.unmount();

    api.list
      .mockReset()
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValueOnce(page([appeal()]));
    const failed = await mountPanel();
    expect(failed.text()).toContain("réseau");
    await failed.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(failed.findAll('[data-test="appeal"]')).toHaveLength(1);
  });
});
