import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElDialog } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import OneTimeLinkDialog from "./OneTimeLinkDialog.vue";

vi.mock("@/api/client", () => ({
  extractApiError: () => ({ message: "" }),
}));

const writeText = vi.fn();
const URL1 = "https://colec.example/register?token=abc";
const URL2 = "https://colec.example/register?token=def";

async function mountDialog(
  url = URL1,
  expiresAt?: string,
  transitions = false,
) {
  const w = mount(OneTimeLinkDialog, {
    props: { url, title: "Lien d'invitation", expiresAt },
    slots: { actions: '<button data-test="extra">Autre</button>' },
    // Le dialogue n'émet sa fermeture qu'à la fin de sa transition de sortie.
    global: {
      plugins: [ElementPlus],
      stubs: transitions ? { transition: false } : {},
    },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
const body = () => document.body;
const input = () =>
  body().querySelector('input[data-test="one-time-link"]') as HTMLInputElement;
const closeButton = () =>
  [...body().querySelectorAll(".el-dialog__footer button")].find(
    (b) => b.textContent?.trim() === "Fermer",
  ) as HTMLButtonElement;
const copyButton = () =>
  [...body().querySelectorAll(".el-dialog__footer button")].find((b) =>
    b.textContent?.includes("Cop"),
  ) as HTMLButtonElement;

describe("OneTimeLinkDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    writeText.mockReset();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, "clipboard");
  });

  it("reste fermé sans lien", async () => {
    const w = await mountDialog("");
    expect(input()).toBeNull();
    w.unmount();
  });

  it("montre le lien une fois, en lecture seule, avec son échéance", async () => {
    const w = await mountDialog(URL1, "2026-11-20T10:00:00Z");
    expect(body().querySelector(".el-dialog__title")?.textContent).toBe(
      "Lien d'invitation",
    );
    expect(input().value).toBe(URL1);
    expect(input().readOnly).toBe(true);
    expect(body().textContent).toContain(
      "Ce lien n'est montré qu'une fois : copiez-le et transmettez-le vous-même.",
    );
    expect(body().textContent).toContain("Valable jusqu'au 20 novembre 2026");
    expect(body().querySelector('[data-test="extra"]')).not.toBeNull();
    w.unmount();
  });

  it("copie le lien, puis revient à « Copier » quand le lien change", async () => {
    writeText.mockResolvedValue(undefined);
    const w = await mountDialog();
    expect(copyButton().textContent?.trim()).toBe("Copier le lien");
    copyButton().click();
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith(URL1);
    expect(copyButton().textContent?.trim()).toBe("Copié");
    await w.setProps({ url: URL2 });
    await flushPromises();
    expect(input().value).toBe(URL2);
    expect(copyButton().textContent?.trim()).toBe("Copier le lien");
    w.unmount();
  });

  it("signale l'échec de la copie", async () => {
    writeText.mockRejectedValue(new Error("refusé"));
    const w = await mountDialog();
    copyButton().click();
    await flushPromises();
    expect(body().querySelector(".el-message--error")?.textContent).toContain(
      "Erreur",
    );
    expect(copyButton().textContent?.trim()).toBe("Copier le lien");
    w.unmount();
  });

  it("prévient le parent à la fermeture, sans rien demander une fois le lien copié", async () => {
    writeText.mockResolvedValue(undefined);
    const w = await mountDialog();
    copyButton().click();
    await flushPromises();
    closeButton().click();
    await flushPromises();
    expect(body().querySelector(".el-message-box")).toBeNull();
    expect(w.emitted("close")).toHaveLength(1);
    w.unmount();
  });

  // Audit U-019 : un toucher sur le voile ou Échap effaçait un lien montré une seule fois.
  it("ne se ferme ni par le voile, ni sans confirmation tant que le lien n'est pas copié", async () => {
    const w = await mountDialog(URL1, undefined, true);
    expect(w.findComponent(ElDialog).props("closeOnClickModal")).toBe(false);
    await expectAccessible(body(), "OneTimeLinkDialog");
    closeButton().click();
    await flushPromises();
    const box = body().querySelector(".el-message-box")!;
    expect(box.textContent).toContain(
      "Ce lien ne sera plus montré. Fermer sans l'avoir copié ?",
    );
    box
      .querySelector<HTMLButtonElement>(
        ".el-message-box__btns button:first-child",
      )!
      .click();
    await flushPromises();
    expect(w.emitted("close")).toBeUndefined();

    body().querySelector<HTMLElement>(".el-dialog__headerbtn")!.click();
    await flushPromises();
    [
      ...body().querySelectorAll<HTMLButtonElement>(
        ".el-message-box__btns .el-button--danger",
      ),
    ]
      .slice(-1)[0]!
      .click();
    // La confirmation ne répond qu'après sa propre transition de sortie.
    await vi.waitFor(() => expect(w.emitted("close")).toHaveLength(1));
    w.unmount();
  });
});
