import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FriendLink } from "@/api/types";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  friendLinkApi: api,
  extractApiError: () => ({ message: "" }),
}));

import { answerConfirm } from "../../../tests/messageBox";
import FriendLinksCard from "./FriendLinksCard.vue";

const link = (over: Partial<FriendLink> = {}): FriendLink => ({
  id: "l1",
  created_at: "2026-11-08T00:00:00Z",
  expires_at: "2026-11-15T00:00:00Z",
  ...over,
});

async function mountCard() {
  const w = mount(FriendLinksCard, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

describe("FriendLinksCard", () => {
  beforeEach(() => {
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue([]);
    document.body.innerHTML = "";
  });

  it("liste les liens valides et en révoque un", async () => {
    api.list.mockResolvedValue([link()]);
    api.remove.mockResolvedValue(undefined);
    const w = await mountCard();
    expect(w.findAll('[data-test="friend-link"]')).toHaveLength(1);
    await w.find('[data-test="friend-link-revoke"]').trigger("click");
    expect(await answerConfirm(true)).toMatch(/^Révoquer ce lien \?/);
    await vi.waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
    expect(api.remove).toHaveBeenCalledWith("l1");
    w.unmount();
  });

  // Audit U-023 : « Révoquer » tuait le lien d'un toucher, quand celui d'un lien de partage est confirmé.
  it("ne révoque rien quand la confirmation est refusée", async () => {
    api.list.mockResolvedValue([link()]);
    const w = await mountCard();
    await w.find('[data-test="friend-link-revoke"]').trigger("click");
    await answerConfirm(false);
    expect(api.remove).not.toHaveBeenCalled();
    w.unmount();
  });

  it("sans lien, le dit", async () => {
    const w = await mountCard();
    expect(w.find('[data-test="friend-link"]').exists()).toBe(false);
    expect(w.text()).toContain("Aucun lien");
    w.unmount();
  });

  // Audit S-010 : le lien montré une seule fois porte son jeton dans la chaîne de requête, jamais dans le chemin
  // (le journal du serveur web garde le chemin des pages demandées).
  it("crée un lien dont le jeton est dans la chaîne de requête", async () => {
    api.create.mockResolvedValue(link({ token: "s3cr3t/jeton+ami" }));
    const w = await mountCard();
    await w.find('[data-test="friend-link-create"]').trigger("click");
    await flushPromises();
    const input = document.querySelector<HTMLInputElement>(
      '[data-test="one-time-link"] input, input[data-test="one-time-link"]',
    )!;
    const url = new URL(input.value);
    expect(url.origin).toBe(window.location.origin);
    expect(url.pathname).toBe("/friend");
    expect(url.searchParams.get("token")).toBe("s3cr3t/jeton+ami");
    w.unmount();
  });

  it("signale l'échec de la création", async () => {
    api.create.mockRejectedValue(new Error("boom"));
    const w = await mountCard();
    await w.find('[data-test="friend-link-create"]').trigger("click");
    await flushPromises();
    expect(document.querySelector('[data-test="one-time-link"]')).toBeNull();
    expect(api.list).toHaveBeenCalledTimes(1);
    w.unmount();
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("des liens qui ne se chargent pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.list.mockResolvedValue([link()]);
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountCard();
    await expectLoadErrorThenRetry(w.element, "Aucun lien");
    expect(w.findAll('[data-test="friend-link"]')).toHaveLength(1);
    w.unmount();
  });
});
