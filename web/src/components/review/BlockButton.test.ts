import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  create: vi.fn(),
  error: { message: "" },
}));
vi.mock("@/api/client", () => ({
  blockApi: { create: api.create },
  extractApiError: () => api.error,
}));

import BlockButton from "./BlockButton.vue";

function mountButton(props: Record<string, string>) {
  return mount(BlockButton, {
    props,
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}

/** Clique « Bloquer », puis répond à la confirmation. */
async function block(w: ReturnType<typeof mountButton>, confirm: boolean) {
  await w.find('[data-test="block-author"]').trigger("click");
  await flushPromises();
  const box = document.querySelector(".el-message-box")!;
  expect(box.textContent).toContain("Bloquer un membre");
  box
    .querySelector<HTMLButtonElement>(
      confirm
        ? ".el-message-box__btns .el-button--primary"
        : ".el-message-box__btns .el-button:not(.el-button--primary)",
    )!
    .click();
  await flushPromises();
}

describe("BlockButton", () => {
  beforeEach(() => {
    api.create.mockReset().mockResolvedValue({ id: "b1" });
    api.error = { message: "" };
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("bloque l'auteur du contenu après confirmation, puis prévient le parent", async () => {
    const w = mountButton({ contentKind: "review", contentId: "r1" });
    expect(w.find('[data-test="block-author"]').attributes("aria-label")).toBe(
      "Bloquer l'auteur",
    );
    await block(w, true);
    expect(api.create).toHaveBeenCalledWith({
      content_kind: "review",
      content_id: "r1",
    });
    expect(
      document.querySelector(".el-message--success")?.textContent,
    ).toContain("Membre bloqué");
    expect(w.emitted("blocked")).toHaveLength(1);
    w.unmount();
  });

  it("bloque un membre par son nom", async () => {
    const w = mountButton({ username: "lou" });
    await block(w, true);
    expect(api.create).toHaveBeenCalledWith({ username: "lou" });
    w.unmount();
  });

  it("ne bloque rien si la confirmation est refusée", async () => {
    const w = mountButton({ contentKind: "comment", contentId: "c1" });
    await block(w, false);
    expect(api.create).not.toHaveBeenCalled();
    expect(w.emitted("blocked")).toBeUndefined();
    w.unmount();
  });

  // Audit S-008 : le parent ne rend pas le bouton sur un contenu qui ne nomme pas son auteur ; si le
  // serveur refuse quand même (422 author_not_named), le refus s'affiche et rien n'est retiré.
  it("affiche le refus du serveur et ne prévient pas le parent", async () => {
    api.create.mockRejectedValue(new Error("422"));
    api.error = { message: "On ne bloque pas l'auteur d'un contenu anonyme" };
    const w = mountButton({ contentKind: "review", contentId: "r2" });
    await block(w, true);
    expect(document.querySelector(".el-message--error")?.textContent).toContain(
      "On ne bloque pas l'auteur d'un contenu anonyme",
    );
    expect(w.emitted("blocked")).toBeUndefined();
    w.unmount();
  });
});
