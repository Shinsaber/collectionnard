import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Notice } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";

const api = vi.hoisted(() => ({ list: vi.fn(), decide: vi.fn() }));
vi.mock("@/api/client", () => ({
  noticeApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/stores/notifications", () => ({
  useNotificationsStore: () => ({ refresh }),
}));

import { testRouter } from "../../../tests/router";
import PublicNotices from "./PublicNotices.vue";

const notice = (over: Partial<Notice> = {}): Notice => ({
  id: "n1",
  url: "https://collection.example.org/u/camille",
  category: "harassment",
  explanation: "Ce profil menace un autre membre.",
  name: "Dominique",
  email: "dom@example.org",
  status: "open",
  created_at: "2026-11-20T10:00:00Z",
  ...over,
});
const page = (data: Notice[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

async function mountList() {
  const w = mount(PublicNotices, {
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

describe("PublicNotices", () => {
  beforeEach(() => {
    api.list.mockReset();
    api.decide.mockReset();
    refresh.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => ElMessage.closeAll());

  it("liste les signalements en attente : nature, page signalée, explication, notifiant", async () => {
    api.list.mockResolvedValue(
      page([
        notice(),
        notice({
          id: "n2",
          category: "child_abuse",
          name: undefined,
          email: undefined,
        }),
      ]),
    );
    const w = await mountList();
    expect(api.list).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      status: "open",
    });
    const cards = w.findAll('[data-test="notice"]');
    expect(cards).toHaveLength(2);
    expect(cards[0]!.get("h3").text()).toBe("Harcèlement ou menaces");
    const link = cards[0]!.get('a[target="_blank"]');
    expect(link.attributes("href")).toBe(
      "https://collection.example.org/u/camille",
    );
    expect(link.attributes("rel")).toContain("noreferrer");
    expect(cards[0]!.text()).toContain("Ce profil menace un autre membre.");
    expect(cards[0]!.text()).toContain("Dominique · dom@example.org");
    expect(cards[1]!.text()).toContain("Notifiant anonyme");
    expect(w.emitted("total")).toEqual([[2]]);
    await expectAccessible(w, "PublicNotices");
  });

  it("dit qu'il n'y a rien à examiner, puis montre aussi les décidés", async () => {
    api.list
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(
        page([notice({ status: "dismissed", decision: "Rien d'illicite." })]),
      );
    const w = await mountList();
    expect(w.get('[data-test="notices-none"]').text()).toBe(
      "Aucun signalement de visiteur.",
    );
    await w.get('[data-test="notices-only-open"] input').setValue(false);
    await flushPromises();
    expect(api.list).toHaveBeenLastCalledWith({
      page: 1,
      per_page: 20,
      status: undefined,
    });
    expect(w.get('[data-test="notice-decided"]').text()).toBe(
      "Sans suite — Rien d'illicite.",
    );
    expect(w.find('[data-test="notice-save"]').exists()).toBe(false);
  });

  it("enregistre une décision motivée, que le notifiant lira, et recharge la pastille", async () => {
    api.list.mockResolvedValue(page([notice()]));
    api.decide.mockImplementation((id: string, d: Notice) =>
      Promise.resolve({
        ...notice({ id }),
        ...d,
        decided_at: "2026-11-21T09:00:00Z",
      }),
    );
    const w = await mountList();
    const save = w.get('[data-test="notice-save"]');
    expect(save.attributes("disabled")).toBeDefined();
    await w.findAll('input[type="radio"]')[1]!.setValue(true);
    await w.get("textarea").setValue("  Propos vifs, sans menace.  ");
    expect(save.attributes("disabled")).toBeUndefined();
    await w.get("form").trigger("submit");
    await flushPromises();
    expect(api.decide).toHaveBeenCalledWith("n1", {
      status: "dismissed",
      decision: "Propos vifs, sans menace.",
    });
    expect(w.get('[data-test="notice-decided"]').text()).toBe(
      "Sans suite — Propos vifs, sans menace.",
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("garde le formulaire quand la décision échoue, et le dit", async () => {
    api.list.mockResolvedValue(page([notice()]));
    api.decide.mockRejectedValue(new Error("déjà décidé"));
    const w = await mountList();
    await w.get("textarea").setValue("Contenu retiré.");
    await w.get("form").trigger("submit");
    await flushPromises();
    expect(document.querySelector(".el-message--error")?.textContent).toContain(
      "déjà décidé",
    );
    expect(w.find('[data-test="notice-save"]').exists()).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("pagine au-delà de vingt signalements", async () => {
    api.list.mockImplementation(({ page: p }: { page?: number } = {}) =>
      Promise.resolve(
        page(
          [notice({ id: `n${p}`, explanation: `Signalement de la page ${p}` })],
          45,
          p,
        ),
      ),
    );
    const w = await mountList();
    await w
      .get('[data-test="notices-pager"]')
      .findAll("li.number")
      .find((li) => li.text() === "3")!
      .trigger("click");
    await flushPromises();
    expect(api.list).toHaveBeenLastCalledWith({
      page: 3,
      per_page: 20,
      status: "open",
    });
    expect(w.text()).toContain("Signalement de la page 3");
  });

  it("montre l'erreur d'un chargement, et réessaie", async () => {
    api.list
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValueOnce(page([notice()]));
    const w = await mountList();
    expect(w.text()).toContain("réseau");
    expect(w.find('[data-test="notices-none"]').exists()).toBe(false);
    expect(w.emitted("total")).toBeUndefined();
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.findAll('[data-test="notice"]')).toHaveLength(1);
  });
});
