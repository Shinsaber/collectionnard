import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({
  reportApi: { create },
  extractApiError: () => ({ message: "" }),
}));

import ReportDialog from "./ReportDialog.vue";

async function openDialog(targetKind?: "review" | "comment" | "article") {
  const w = mount(ReportDialog, {
    props: {
      visible: false,
      reviewId: "t1",
      ...(targetKind ? { targetKind } : {}),
    },
    global: { plugins: [ElementPlus] },
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}

// Dialogue en `append-to-body` : tout se lit dans `document.body`.
const dialog = () => document.body.querySelector(".el-dialog")!;
const sendButton = () =>
  document.body.querySelector<HTMLButtonElement>('[data-test="report-send"]')!;
const reasons = () =>
  [...dialog().querySelectorAll(".el-radio")].map((r) => r.textContent?.trim());
async function chooseReason(label: string) {
  const radio = [...dialog().querySelectorAll<HTMLElement>(".el-radio")].find(
    (r) => r.textContent?.trim() === label,
  )!;
  radio.querySelector("input")!.click();
  await flushPromises();
}
async function writeDetails(text: string) {
  const area = dialog().querySelector("textarea")!;
  area.value = text;
  area.dispatchEvent(new Event("input"));
  await flushPromises();
}
async function submit() {
  dialog()
    .querySelector('[data-test="report-form"]')!
    .dispatchEvent(new Event("submit", { cancelable: true }));
  await flushPromises();
}

describe("ReportDialog", () => {
  beforeEach(() => {
    create.mockReset().mockResolvedValue({ id: "rep1" });
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("présente les motifs ; rien ne part sans motif", async () => {
    const w = await openDialog();
    expect(dialog().querySelector(".el-dialog__title")?.textContent).toBe(
      "Signaler cet avis",
    );
    expect(reasons()).toEqual([
      "Propos injurieux",
      "Harcèlement",
      "Spoiler non signalé",
      "Spam ou publicité",
      "Hors sujet",
      "Contenu illicite (haine, menaces, contrefaçon…)",
      "Autre",
    ]);
    expect(sendButton().disabled).toBe(true);
    await submit();
    expect(create).not.toHaveBeenCalled();
    w.unmount();
  });

  it("envoie le motif et les précisions sur le contenu visé, puis se ferme", async () => {
    const w = await openDialog("comment");
    expect(dialog().querySelector(".el-dialog__title")?.textContent).toBe(
      "Signaler ce commentaire",
    );
    await chooseReason("Spam ou publicité");
    await writeDetails("Lien vers une boutique");
    expect(sendButton().disabled).toBe(false);
    sendButton().click();
    await flushPromises();
    expect(create).toHaveBeenCalledWith({
      target_kind: "comment",
      target_id: "t1",
      reason: "spam",
      details: "Lien vers une boutique",
    });
    expect(
      document.body.querySelector(".el-message--success")?.textContent,
    ).toContain("Signalement envoyé aux modérateurs");
    expect(w.emitted("update:visible")).toEqual([[false]]);
    w.unmount();
  });

  it("repart d'un formulaire vide à chaque ouverture", async () => {
    const w = await openDialog("article");
    await chooseReason("Hors sujet");
    await writeDetails("Rien à voir");
    await w.setProps({ visible: false });
    await w.setProps({ visible: true });
    await flushPromises();
    expect(dialog().querySelector(".el-radio.is-checked")).toBeNull();
    expect(dialog().querySelector("textarea")!.value).toBe("");
    expect(sendButton().disabled).toBe(true);
    w.unmount();
  });

  // Phase 8, lot 4c : un profil se désigne par son nom, l'identifiant d'un compte n'étant jamais public.
  it("signale un profil par son nom", async () => {
    const w = mount(ReportDialog, {
      props: { visible: false, targetKind: "profile", username: "camille" },
      global: { plugins: [ElementPlus] },
    });
    await w.setProps({ visible: true });
    await flushPromises();
    expect(dialog().querySelector(".el-dialog__title")?.textContent).toBe(
      "Signaler ce profil",
    );
    await chooseReason("Harcèlement");
    sendButton().click();
    await flushPromises();
    expect(create).toHaveBeenCalledWith({
      target_kind: "profile",
      username: "camille",
      reason: "harassment",
      details: "",
    });
    w.unmount();
  });

  it("garde le dialogue ouvert si l'envoi échoue", async () => {
    create.mockRejectedValue(new Error("409"));
    const w = await openDialog();
    await chooseReason("Autre");
    sendButton().click();
    await flushPromises();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        target_kind: "review",
        reason: "other",
        details: "",
      }),
    );
    expect(document.body.querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("update:visible")).toBeUndefined();
    w.unmount();
  });
});
