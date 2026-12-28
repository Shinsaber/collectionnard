import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShareLink } from "@/api/types";
import ShareLinksCard from "./ShareLinksCard.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  revoke: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  shareLinkApi: api,
  extractApiError: () => ({ message: "" }),
}));

const link = (id: string, day: string): ShareLink => ({
  id,
  collection_id: "c1",
  created_at: `2026-11-${day}T12:00:00Z`,
});

async function mountCard() {
  const w = mount(ShareLinksCard, {
    props: { collectionId: "c1" },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
const body = () => document.body;
const linkInput = () =>
  body().querySelector(
    'input[data-test="one-time-link"]',
  ) as HTMLInputElement | null;
const confirmBox = async (accept: boolean) => {
  await flushPromises();
  const btns = [
    ...body().querySelectorAll(".el-message-box__btns button"),
  ] as HTMLButtonElement[];
  (accept ? btns[btns.length - 1] : btns[0])!.click();
  await flushPromises();
};

describe("ShareLinksCard", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue([link("s1", "01"), link("s2", "05")]);
  });

  it("liste les liens actifs de la collection, sans jamais leur jeton", async () => {
    const w = await mountCard();
    expect(api.list).toHaveBeenCalledWith("c1");
    const rows = w.findAll("li");
    expect(rows.map((r) => r.text())).toEqual([
      "Créé le 1 nov. 2026",
      "Créé le 5 nov. 2026",
    ]);
    expect(rows[0]!.find("button").attributes("aria-label")).toBe(
      "Révoquer le lien du 1 nov. 2026",
    );
    expect(linkInput()).toBeNull();
    w.unmount();
  });

  it("dit qu'aucun lien n'est actif", async () => {
    api.list.mockResolvedValue([]);
    const w = await mountCard();
    expect(w.findAll("li")).toHaveLength(0);
    expect(w.text()).toContain("Aucun lien actif.");
    w.unmount();
  });

  it("crée un lien et le montre une seule fois, construit sur l'origine de la page", async () => {
    api.create.mockResolvedValue({
      share_link: link("s3", "10"),
      token: "jeton secret",
    });
    const w = await mountCard();
    await w.find('[data-test="create-share-link"]').trigger("click");
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith("c1");
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(linkInput()?.value).toBe(
      `${window.location.origin}/share?token=jeton%20secret`,
    );
    // Fermé, le lien n'est plus affiché nulle part.
    w.findComponent({ name: "OneTimeLinkDialog" }).vm.$emit("close");
    await flushPromises();
    expect(linkInput()?.value ?? "").toBe("");
    w.unmount();
  });

  it("révoque un lien après confirmation, et pas sans", async () => {
    api.revoke.mockResolvedValue(undefined);
    const w = await mountCard();
    await w.findAll("li")[1]!.find("button").trigger("click");
    await confirmBox(false);
    expect(api.revoke).not.toHaveBeenCalled();
    await w.findAll("li")[1]!.find("button").trigger("click");
    await confirmBox(true);
    expect(api.revoke).toHaveBeenCalledWith("c1", "s2");
    expect(api.list).toHaveBeenCalledTimes(2);
    w.unmount();
  });

  it("signale l'échec de la création, sans montrer de lien", async () => {
    api.create.mockRejectedValue(new Error("réseau"));
    const w = await mountCard();
    await w.find('[data-test="create-share-link"]').trigger("click");
    await flushPromises();
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(linkInput()).toBeNull();
    w.unmount();
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("des liens qui ne se chargent pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountCard();
    await expectLoadErrorThenRetry(w.element, "Aucun lien actif.");
    expect(w.findAll("li")).toHaveLength(2);
    w.unmount();
  });
});
