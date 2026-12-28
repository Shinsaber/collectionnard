import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/stores/auth";
import type { User } from "@/api/types";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  update: vi.fn(),
  resetLink: vi.fn(),
  remove: vi.fn(),
  invitations: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  userApi: {
    list: api.list,
    update: api.update,
    resetLink: api.resetLink,
    delete: api.remove,
  },
  invitationApi: { list: api.invitations },
  extractApiError: (e: unknown) => ({
    message: e instanceof Error ? e.message : "",
  }),
}));

import { testRouter } from "../../../tests/router";
import UsersView from "./UsersView.vue";

function user(over: Partial<User> & Pick<User, "id" | "username">): User {
  return {
    email: `${over.username}@exemple.org`,
    role: "user",
    created_at: "",
    updated_at: "",
    ...over,
  };
}
const admin = user({ id: "a1", username: "admin", role: "admin" });
const lou = user({ id: "a2", username: "lou", display_name: "Lou Martin" });
const page = (data: User[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 50,
  total_pages: Math.ceil(total / 50),
});

async function mountView(path = "/admin/users") {
  const router = testRouter();
  await router.push(path);
  const w = mount(UsersView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
type W = Awaited<ReturnType<typeof mountView>>;
const roleSelect = (w: W, name: string) =>
  w
    .findAllComponents({ name: "ElSelect" })
    .find((c) => c.props("ariaLabel") === `Rôle de ${name}`)!;
const activeSwitch = (w: W, name: string) =>
  w
    .findAllComponents({ name: "ElSwitch" })
    .find((c) => c.props("ariaLabel") === `Compte de ${name} actif`)!;
const resetDialog = (w: W) =>
  w
    .findAllComponents({ name: "OneTimeLinkDialog" })
    .find((c) => String(c.props("title")).startsWith("Réinitialisation"))!;
const rows = (w: W) => w.findAll('[data-test="user-row"]');

/** Répond à la dernière boîte de confirmation (ElMessageBox, montée dans `body`). */
async function answer(confirmed: boolean) {
  await flushPromises();
  const all = document.querySelectorAll(".el-message-box__btns");
  const btns = all[all.length - 1]!;
  (
    btns.querySelector(
      confirmed ? ".el-button--danger" : "button:first-child",
    ) as HTMLButtonElement
  ).click();
  await flushPromises();
}
const message = (type: "error" | "success") =>
  document.querySelector(`.el-message--${type}`)?.textContent?.trim();

describe("UsersView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue(page([admin, lou]));
    api.invitations.mockResolvedValue([]);
    useAuthStore().user = admin;
    ElMessage.closeAll();
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  it("liste les comptes, et ne laisse pas l'admin connecté changer son rôle ni se désactiver", async () => {
    const w = await mountView();
    expect(api.list).toHaveBeenCalledWith({ page: 1, per_page: 50 });
    expect(api.invitations).toHaveBeenCalled();
    const [first, second] = rows(w);
    expect(first!.text()).toContain("admin · admin@exemple.org");
    // Nom affiché, puis identifiant et adresse.
    expect(second!.text()).toContain("Lou Martin");
    expect(second!.text()).toContain("lou · lou@exemple.org");
    expect(roleSelect(w, "admin").props("disabled")).toBe(true);
    expect(activeSwitch(w, "admin").props("disabled")).toBe(true);
    expect(roleSelect(w, "lou").props("disabled")).toBe(false);
    expect(activeSwitch(w, "lou").props("disabled")).toBe(false);
    expect(roleSelect(w, "lou").props("modelValue")).toBe("user");
    expect(activeSwitch(w, "lou").props("modelValue")).toBe(true);
    // Une seule page : pas de pagination.
    expect(w.find(".el-pagination").exists()).toBe(false);
    w.unmount();
  });

  // Audit U-027 : un échec laissait une liste vide, sous un message éphémère.
  it("des comptes qui ne se chargent pas : l'échec est dit, et « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountView();
    expect(w.get('[data-test="load-error"]').text()).toContain("réseau");
    expect(w.find('[data-test="users"]').exists()).toBe(false);
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(rows(w)).toHaveLength(2);
    w.unmount();
  });

  it("passe un membre contributeur sans confirmation", async () => {
    api.update.mockResolvedValue({ ...lou, role: "contributor" });
    const w = await mountView();
    roleSelect(w, "lou").vm.$emit("update:modelValue", "contributor");
    await flushPromises();
    expect(document.querySelector(".el-message-box")).toBeNull();
    expect(api.update).toHaveBeenCalledWith("a2", { role: "contributor" });
    expect(roleSelect(w, "lou").props("modelValue")).toBe("contributor");
    expect(message("success")).toBe("Compte de lou modifié");
    w.unmount();
  });

  // Audit U-041 : choisir « Admin » sur la mauvaise ligne donnait aussitôt tous les droits.
  it("confirme une promotion vers modérateur ou admin, et le retrait du rôle admin", async () => {
    const sam = user({ id: "a3", username: "sam", role: "admin" });
    api.list.mockResolvedValue(page([admin, lou, sam]));
    api.update.mockResolvedValue({ ...lou, role: "moderator" });
    const w = await mountView();
    roleSelect(w, "lou").vm.$emit("update:modelValue", "moderator");
    await flushPromises();
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      "Donner le rôle « Modérateur » à lou ? Ses nouveaux droits s'appliquent aussitôt.",
    );
    await answer(false);
    expect(api.update).not.toHaveBeenCalled();
    expect(roleSelect(w, "lou").props("modelValue")).toBe("user");

    roleSelect(w, "lou").vm.$emit("update:modelValue", "moderator");
    await answer(true);
    await vi.waitFor(() =>
      expect(api.update).toHaveBeenCalledWith("a2", { role: "moderator" }),
    );

    roleSelect(w, "sam").vm.$emit("update:modelValue", "contributor");
    await flushPromises();
    const boxes = document.querySelectorAll(".el-message-box");
    expect(boxes[boxes.length - 1]?.textContent).toContain(
      "Retirer le rôle « Admin » à sam ? Son compte devient « Contributeur ».",
    );
    await answer(false);
    expect(api.update).toHaveBeenCalledTimes(1);
    w.unmount();
  });

  // Phase 8, lot 4b : la désactivation demande un motif, que la personne lit quand elle tente de se connecter.
  it("désactive un compte avec un motif, après confirmation seulement", async () => {
    api.update.mockResolvedValue({
      ...lou,
      disabled_at: "2026-11-13T10:00:00Z",
    });
    const w = await mountView();
    activeSwitch(w, "lou").vm.$emit("update:modelValue", false);
    await flushPromises();
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      "Désactiver le compte de lou ?",
    );
    await answer(false);
    expect(api.update).not.toHaveBeenCalled();
    expect(activeSwitch(w, "lou").props("modelValue")).toBe(true);

    activeSwitch(w, "lou").vm.$emit("update:modelValue", false);
    await flushPromises();
    const boxes = document.querySelectorAll(".el-message-box__input input");
    const input = boxes[boxes.length - 1] as HTMLInputElement;
    input.value = "  Harcèlement répété. ";
    input.dispatchEvent(new Event("input"));
    await answer(true);
    expect(api.update).toHaveBeenCalledWith("a2", {
      disabled: true,
      disabled_reason: "Harcèlement répété.",
    });
    expect(activeSwitch(w, "lou").props("modelValue")).toBe(false);
    w.unmount();
  });

  // Phase 8, lot 2 : un admin supprime un compte, jamais le sien (il le fait depuis « Mon profil »).
  it("supprime un compte après confirmation seulement, et pas le sien", async () => {
    api.remove.mockResolvedValue(undefined);
    const w = await mountView();
    const buttons = w.findAll('[data-test="delete-user"]');
    // Le sien reste en place, grisé, pour garder les lignes alignées (retour du mainteneur du 2026-12-26).
    expect(buttons).toHaveLength(2);
    const own = buttons.find((b) => b.attributes("disabled") !== undefined)!;
    expect(own.attributes("aria-label")).toBe("Supprimer le compte de admin");
    expect(own.attributes("title")).toContain("Mon profil");
    const other = buttons.find((b) => b !== own)!;
    expect(other.attributes("aria-label")).toBe("Supprimer le compte de lou");
    expect(other.attributes("title")).toBeUndefined();
    await other.trigger("click");
    await flushPromises();
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      "Supprimer le compte de lou ?",
    );
    await answer(false);
    expect(api.remove).not.toHaveBeenCalled();

    api.list.mockResolvedValue(page([admin]));
    await other.trigger("click");
    await answer(true);
    await vi.waitFor(() => expect(api.remove).toHaveBeenCalledWith("a2"));
    await flushPromises();
    expect(message("success")).toContain("Compte de lou supprimé.");
    expect(rows(w)).toHaveLength(1);
    w.unmount();
  });

  it("réactive un compte sans confirmation", async () => {
    const off = { ...lou, disabled_at: "2026-11-13T10:00:00Z" };
    api.list.mockResolvedValue(page([admin, off]));
    api.update.mockResolvedValue(lou);
    const w = await mountView();
    expect(activeSwitch(w, "lou").props("modelValue")).toBe(false);
    activeSwitch(w, "lou").vm.$emit("update:modelValue", true);
    await flushPromises();
    expect(document.querySelector(".el-message-box")).toBeNull();
    expect(api.update).toHaveBeenCalledWith("a2", { disabled: false });
    expect(activeSwitch(w, "lou").props("modelValue")).toBe(true);
    w.unmount();
  });

  it("montre une fois le lien de réinitialisation du mot de passe, jeton encodé", async () => {
    api.resetLink.mockResolvedValue({
      token: "a+b/c=",
      expires_at: "2026-11-14T10:00:00Z",
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const w = await mountView();
    expect(w.find('[data-test="one-time-link"]').exists()).toBe(false);
    await rows(w)[1]!
      .findAll("button")
      .find((b) => b.text() === "Lien de réinitialisation")!
      .trigger("click");
    await flushPromises();
    expect(api.resetLink).toHaveBeenCalledWith("a2");
    const url = `${window.location.origin}/reset-password?token=a%2Bb%2Fc%3D`;
    const input = w.find('[data-test="one-time-link"]')
      .element as HTMLInputElement;
    expect(input.value).toBe(url);
    const dialog = resetDialog(w);
    expect(dialog.props("title")).toBe(
      "Réinitialisation du mot de passe de lou",
    );
    expect(dialog.props("expiresAt")).toBe("2026-11-14T10:00:00Z");

    await dialog
      .findAll("button")
      .find((b) => b.text() === "Copier le lien")!
      .trigger("click");
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith(url);

    dialog.vm.$emit("close");
    await flushPromises();
    expect(dialog.props("url")).toBe("");
    w.unmount();
  });

  // Audit C-035 : la page se perdait au rechargement.
  it("lit et garde la page dans l'adresse", async () => {
    api.list.mockResolvedValue(page([lou], 130, 2));
    const w = await mountView("/admin/users?page=2");
    expect(api.list).toHaveBeenCalledExactlyOnceWith({ page: 2, per_page: 50 });
    w.findComponent({ name: "ElPagination" }).vm.$emit("current-change", 3);
    await flushPromises();
    expect(w.vm.$route.query).toEqual({ page: "3" });
    expect(api.list).toHaveBeenLastCalledWith({ page: 3, per_page: 50 });
    w.unmount();
  });

  it("charge la page suivante des comptes", async () => {
    api.list.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(
        page(
          p === 2 ? [user({ id: "a9", username: "zoé" })] : [admin, lou],
          51,
          p,
        ),
      ),
    );
    const w = await mountView();
    const second = w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!;
    await second.trigger("click");
    await flushPromises();
    expect(api.list).toHaveBeenLastCalledWith({ page: 2, per_page: 50 });
    expect(rows(w)).toHaveLength(1);
    expect(rows(w)[0]!.text()).toContain("zoé");
    w.unmount();
  });

  it("signale un refus du serveur et garde le rôle affiché", async () => {
    api.update.mockRejectedValue(new Error("dernier admin"));
    const w = await mountView();
    roleSelect(w, "lou").vm.$emit("update:modelValue", "admin");
    await answer(true);
    await vi.waitFor(() =>
      expect(message("error")).toBe("Erreur : dernier admin"),
    );
    expect(message("success")).toBeUndefined();
    expect(roleSelect(w, "lou").props("modelValue")).toBe("user");
    w.unmount();
  });

  // Audit U-048 : « Lien de réinitialisation » cinquante fois, sans objet ; un double clic créait deux liens.
  it("nomme le compte de chaque lien de réinitialisation, et n'en crée qu'un à la fois", async () => {
    let created!: (v: { token: string; expires_at: string }) => void;
    api.resetLink.mockReturnValue(new Promise((r) => (created = r)));
    const w = await mountView();
    const button = rows(w)[1]!
      .findAll("button")
      .find((b) => b.text() === "Lien de réinitialisation")!;
    expect(button.attributes("aria-label")).toBe(
      "Lien de réinitialisation pour lou",
    );
    await button.trigger("click");
    await button.trigger("click");
    await flushPromises();
    expect(api.resetLink).toHaveBeenCalledTimes(1);
    expect(button.classes()).toContain("is-loading");
    created({ token: "t", expires_at: "2026-11-14T10:00:00Z" });
    await flushPromises();
    expect(button.classes()).not.toContain("is-loading");
    w.unmount();
  });

  it("signale l'échec de la création du lien, sans ouvrir le dialogue", async () => {
    api.resetLink.mockRejectedValue(new Error("compte introuvable"));
    const w = await mountView();
    await rows(w)[1]!
      .findAll("button")
      .find((b) => b.text() === "Lien de réinitialisation")!
      .trigger("click");
    await flushPromises();
    expect(message("error")).toBe("Erreur : compte introuvable");
    expect(w.find('[data-test="one-time-link"]').exists()).toBe(false);
    w.unmount();
  });
});
