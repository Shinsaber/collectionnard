import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Invitation } from "@/api/types";
import InvitationsCard from "./InvitationsCard.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  invitationApi: api,
  extractApiError: () => ({ message: "" }),
}));

const invitation = (over: Partial<Invitation>): Invitation => ({
  id: "inv1",
  role: "user",
  note: "Pour Lou",
  created_by_username: "admin",
  expires_at: "2026-11-20T12:00:00Z",
  status: "pending",
  created_at: "2026-11-13T12:00:00Z",
  ...over,
});
const invitations = [
  invitation({}),
  invitation({
    id: "inv2",
    note: "",
    role: "contributor",
    status: "used",
    used_by_username: "lou",
  }),
  invitation({ id: "inv3", note: "Ancienne", status: "expired" }),
];

async function mountCard(admin = false) {
  const w = mount(InvitationsCard, {
    props: { admin },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
const body = () => document.body;
const rows = (w: Awaited<ReturnType<typeof mountCard>>) =>
  w.findAll('[data-test="invitation-row"]');
const withdrawButtons = (w: Awaited<ReturnType<typeof mountCard>>) =>
  w.findAll('button[aria-label="Retirer l\'invitation"]');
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

enableAutoUnmount(afterEach);

describe("InvitationsCard", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue(invitations);
  });

  it("liste les invitations et leur état ; seule une invitation non utilisée se retire", async () => {
    const w = await mountCard();
    const r = rows(w);
    expect(r).toHaveLength(3);
    expect(r[0]!.text()).toContain("Pour Lou");
    expect(r[0]!.text()).toContain("Membre");
    expect(r[0]!.text()).toContain("En attente, jusqu'au 20 nov. 2026");
    expect(r[1]!.text()).toContain("—");
    expect(r[1]!.text()).toContain("Contributeur");
    expect(r[1]!.text()).toContain("Utilisée par lou");
    expect(r[2]!.text()).toContain("Expirée");
    expect(withdrawButtons(w)).toHaveLength(2);
    expect(
      r[1]!.find('button[aria-label="Retirer l\'invitation"]').exists(),
    ).toBe(false);
  });

  it("un membre ne choisit pas le rôle et ne voit pas l'auteur des invitations", async () => {
    const w = await mountCard();
    const form = w.find('[data-test="invitation-form"]');
    expect(form.find(".el-select").exists()).toBe(false);
    expect(form.text()).not.toContain("Rôle");
    expect(w.text()).not.toContain("par admin");
  });

  it("un admin choisit le rôle et voit l'auteur de chaque invitation", async () => {
    api.create.mockResolvedValue({
      invitation: invitation({ id: "inv4" }),
      token: "t0k",
    });
    const w = await mountCard(true);
    expect(rows(w)[0]!.text()).toContain("par admin");
    await w
      .find('[data-test="invitation-form"] .el-select__wrapper')
      .trigger("click");
    await flushPromises();
    const option = [
      ...body().querySelectorAll(".el-select-dropdown__item"),
    ].find((o) => o.textContent?.trim() === "Modérateur") as HTMLElement;
    option.click();
    await flushPromises();
    await w.find('[data-test="invitation-form"]').trigger("submit");
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith({
      role: "moderator",
      expires_in_days: 7,
      note: undefined,
    });
  });

  it("crée une invitation et montre son lien une fois, puis recharge la liste", async () => {
    api.create.mockResolvedValue({
      invitation: invitation({
        id: "inv4",
        expires_at: "2026-11-23T12:00:00Z",
      }),
      token: "a/b",
    });
    const w = await mountCard();
    const form = w.find('[data-test="invitation-form"]');
    const [days, note] = form.findAll("input");
    await days!.setValue("10");
    await days!.trigger("change");
    await note!.setValue("  Pour Max ");
    await form.trigger("submit");
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith({
      role: "user",
      expires_in_days: 10,
      note: "Pour Max",
    });
    expect(linkInput()?.value).toBe(
      `${window.location.origin}/register?token=a%2Fb`,
    );
    expect(body().textContent).toContain("Valable jusqu'au 23 novembre 2026");
    expect((note!.element as HTMLInputElement).value).toBe("");
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("retire une invitation après confirmation, et pas sans", async () => {
    api.delete.mockResolvedValue(undefined);
    const w = await mountCard();
    await withdrawButtons(w)[1]!.trigger("click");
    await confirmBox(false);
    expect(api.delete).not.toHaveBeenCalled();
    await withdrawButtons(w)[1]!.trigger("click");
    await confirmBox(true);
    expect(api.delete).toHaveBeenCalledWith("inv3");
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("signale l'échec de la création, sans lien à montrer", async () => {
    api.create.mockRejectedValue(new Error("refusé"));
    const w = await mountCard();
    await w.find('[data-test="invitation-form"]').trigger("submit");
    await flushPromises();
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(linkInput()).toBeNull();
    expect(api.list).toHaveBeenCalledTimes(1);
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("une liste qui ne se charge pas le dit ; « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountCard();
    await expectLoadErrorThenRetry(w.element, "Aucune invitation");
    expect(rows(w)).toHaveLength(3);
  });
});
