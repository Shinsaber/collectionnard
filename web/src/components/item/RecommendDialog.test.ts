import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/stores/auth";
import type { PublicProfile, User } from "@/api/types";

const api = vi.hoisted(() => ({ members: vi.fn(), create: vi.fn() }));
vi.mock("@/api/client", () => ({
  memberApi: { list: api.members },
  recommendationApi: { create: api.create },
  extractApiError: () => ({ message: "" }),
}));

import RecommendDialog from "./RecommendDialog.vue";

const member = (username: string, display_name?: string): PublicProfile => ({
  username,
  display_name,
  profile_visibility: "members",
  created_at: "",
});
const directory = [
  member("moi", "Moi-même"),
  member("lou", "Louise"),
  member("camille"),
  member("loic", "Loïc"),
];

async function openDialog() {
  useAuthStore().user = { id: "u1", username: "moi" } as User;
  const w = mount(RecommendDialog, {
    props: { visible: false, itemId: "i1" },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}

const body = () => document.body;
const toInput = () =>
  body().querySelector<HTMLInputElement>(".el-autocomplete input")!;
const messageArea = () =>
  body().querySelector<HTMLTextAreaElement>(
    '[data-test="recommend-form"] textarea',
  )!;
const sendButton = () =>
  body().querySelector<HTMLButtonElement>('[data-test="recommend-send"]')!;
const suggestions = () =>
  [...body().querySelectorAll(".el-autocomplete-suggestion li")].map((li) =>
    [...li.querySelectorAll("span")]
      .map((s) => s.textContent?.trim())
      .join(" "),
  );

async function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event("input"));
  await flushPromises();
}

describe("RecommendDialog", () => {
  beforeEach(() => {
    // Minuteurs simulés qui avancent aussi avec le temps réel : la recherche différée se purge à la fin de chaque
    // test sans attente fixe (audit Q-034).
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.members.mockResolvedValue({
      data: directory,
      total: directory.length,
      page: 1,
      per_page: 100,
      total_pages: 1,
    });
    api.create.mockResolvedValue({ id: "rec1" });
  });
  afterEach(async () => {
    // La recherche différée d'ElAutocomplete (300 ms) survit au démontage : qu'elle tombe avant le test suivant.
    await vi.runOnlyPendingTimersAsync();
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("propose les membres de l'annuaire qui correspondent à la saisie, sauf soi-même", async () => {
    const w = await openDialog();
    expect(sendButton().disabled).toBe(true);
    toInput().dispatchEvent(new Event("focus"));
    await type(toInput(), "lo");
    await vi.waitFor(() => expect(suggestions()).toHaveLength(2));
    expect(api.members).toHaveBeenCalledWith({ page: 1, per_page: 100 });
    // Par le nom d'utilisateur ou le nom affiché ; jamais soi-même.
    expect(suggestions()).toEqual(["Louise lou", "Loïc loic"]);
    // Compté après coup : la recherche différée d'un test précédent peut encore appeler l'API.
    const calls = api.members.mock.calls.length;

    await type(toInput(), "moi");
    await vi.waitFor(() => expect(suggestions()).toHaveLength(0));
    // L'annuaire n'est pas rechargé à chaque frappe.
    expect(api.members).toHaveBeenCalledTimes(calls);
    w.unmount();
  });

  it("choisit un membre proposé et lui envoie la recommandation avec un mot", async () => {
    const w = await openDialog();
    toInput().dispatchEvent(new Event("focus"));
    await type(toInput(), "lou");
    await vi.waitFor(() => expect(suggestions()).toEqual(["Louise lou"]));
    body()
      .querySelector<HTMLElement>(".el-autocomplete-suggestion li")!
      .click();
    await flushPromises();
    expect(toInput().value).toBe("lou");
    await type(messageArea(), "  À lire absolument  ");
    expect(sendButton().disabled).toBe(false);
    sendButton().click();
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith("i1", {
      to: "lou",
      message: "À lire absolument",
    });
    expect(body().querySelector(".el-message--success")?.textContent).toContain(
      "Recommandation envoyée à lou",
    );
    expect(w.emitted("update:visible")).toEqual([[false]]);
    w.unmount();
  });

  it("vide le formulaire à chaque ouverture", async () => {
    const w = await openDialog();
    await type(toInput(), "camille");
    await type(messageArea(), "Bonne série");
    await w.setProps({ visible: false });
    await flushPromises();
    await w.setProps({ visible: true });
    await flushPromises();
    expect(toInput().value).toBe("");
    expect(messageArea().value).toBe("");
    w.unmount();
  });

  it("signale un refus du serveur et garde le dialogue ouvert", async () => {
    api.create.mockRejectedValue(new Error("422"));
    const w = await openDialog();
    await type(toInput(), "camille");
    sendButton().click();
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith("i1", {
      to: "camille",
      message: "",
    });
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("update:visible")).toBeUndefined();
    w.unmount();
  });

  it("signale un annuaire indisponible sans rien proposer, puis le redemande", async () => {
    const back = api.members.getMockImplementation()!;
    api.members.mockRejectedValue(new Error("réseau"));
    const w = await openDialog();
    toInput().dispatchEvent(new Event("focus"));
    await type(toInput(), "lo");
    await vi.waitFor(() =>
      expect(body().querySelector(".el-message--error")).not.toBeNull(),
    );
    expect(suggestions()).toEqual([]);
    // Lot E (audit 2026-11-11) : l'échec restait en cache, plus aucune suggestion de toute la visite.
    const calls = api.members.mock.calls.length;
    api.members.mockImplementation(back);
    await type(toInput(), "lou");
    await vi.waitFor(() =>
      expect(api.members.mock.calls.length).toBe(calls + 1),
    );
    await vi.waitFor(() => expect(suggestions()).toEqual(["Louise lou"]));
    w.unmount();
  });
});
