import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type { User } from "@/api/types";
import { answerConfirm, confirmMessage } from "../../../tests/messageBox";

const me = vi.hoisted(() => ({ updateProfile: vi.fn() }));
const uploads = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock("@/api/client", () => ({
  meApi: me,
  uploadApi: uploads,
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import ProfileCard from "./ProfileCard.vue";

const user = (over: Partial<User> = {}): User => ({
  id: "u1",
  username: "camille",
  email: "camille@exemple.org",
  role: "user",
  display_name: "Camille",
  bio: "Lectrice",
  avatar: "",
  profile_visibility: "members",
  accepts_recommendations: true,
  created_at: "",
  updated_at: "",
  ...over,
});

/** Dans une page du routeur : la carte demande avant de la quitter. */
async function mountRouted(u: User) {
  useAuthStore().user = u;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/profile", component: ProfileCard },
      { path: "/:any(.*)*", component: { template: "<div />" } },
    ],
  });
  await router.push("/profile");
  const w = mount(RouterView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}
const mountAs = async (u: User) => (await mountRouted(u)).w;

const profileForm = (w: VueWrapper) => w.find('[data-test="profile-form"]');
const nameInput = (w: VueWrapper) => profileForm(w).find('input[id$="-name"]');
const bioInput = (w: VueWrapper) => profileForm(w).find("textarea");
const submit = (w: VueWrapper) => profileForm(w).get('button[type="submit"]');
async function chooseAvatar(w: VueWrapper) {
  const input = profileForm(w).get('input[type="file"]');
  Object.defineProperty(input.element, "files", {
    configurable: true,
    value: [new File(["x"], "avatar.png", { type: "image/png" })],
  });
  await input.trigger("change");
  await flushPromises();
}

const errorShown = () =>
  document.querySelector(".el-message--error")?.textContent ?? "";

describe("ProfileCard", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    me.updateProfile.mockReset();
    uploads.upload.mockReset().mockResolvedValue({
      url: "/api/v1/uploads/avatar.png",
      filename: "avatar.png",
      size: 10,
      reused: false,
    });
  });
  afterEach(() => {
    ElMessage.closeAll();
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  // Audit Q-060 : la réponse remplaçait ce qui avait été saisi pendant l'enregistrement.
  it("garde ce qui se saisit pendant l'enregistrement", async () => {
    let answer = (_: User) => {};
    me.updateProfile.mockReturnValue(new Promise((r) => (answer = r)));
    const w = await mountAs(user());
    await nameInput(w).setValue("Cam");
    await profileForm(w).trigger("submit");
    await bioInput(w).setValue("Lectrice, et joueuse");
    answer(user({ display_name: "Cam" }));
    await flushPromises();
    expect((bioInput(w).element as HTMLTextAreaElement).value).toBe(
      "Lectrice, et joueuse",
    );
    expect(w.find('[data-test="profile-unsaved"]').exists()).toBe(true);
    expect(useAuthStore().user?.display_name).toBe("Cam");
    w.unmount();
  });

  it("pré-remplit le profil", async () => {
    const w = await mountAs(user());
    expect((nameInput(w).element as HTMLInputElement).value).toBe("Camille");
    expect((bioInput(w).element as HTMLTextAreaElement).value).toBe("Lectrice");
    expect(
      (
        w.find('[data-test="visibility-members"] input')
          .element as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(
      w.find('[data-test="profile-recommendations"] .el-switch').classes(),
    ).toContain("is-checked");
    expect(
      w.find('[data-test="profile-visibility"] a').attributes("href"),
    ).toBe("/u/camille");
    w.unmount();
  });

  it("ne propose pas de voir un profil public resté privé", async () => {
    const w = await mountAs(user({ profile_visibility: "private" }));
    expect(w.find('[data-test="profile-visibility"] a').exists()).toBe(false);
    w.unmount();
  });

  // Phase 8, lot 4c : un profil masqué le dit, avec son motif et le chemin vers la décision et sa contestation.
  it("dit qu'un profil est masqué par la modération, et mène à la décision", async () => {
    const w = await mountAs(
      user({
        profile_hidden: {
          reason: "Présentation injurieuse",
          hidden_at: "2026-11-21T10:00:00Z",
        },
      }),
    );
    const notice = w.get('[data-test="profile-hidden"]');
    expect(notice.text()).toContain("Présentation injurieuse");
    expect(notice.get("a").attributes("href")).toBe("/decision/profile/u1");
    w.unmount();
    const visible = await mountAs(user());
    expect(visible.find('[data-test="profile-hidden"]').exists()).toBe(false);
    visible.unmount();
  });

  it("enregistre le profil : nom et présentation sans espaces autour, visibilité, recommandations refusées", async () => {
    me.updateProfile.mockImplementation((data) =>
      Promise.resolve(user({ ...data })),
    );
    const w = await mountAs(user({ can_invite: true }));
    await nameInput(w).setValue("  Camille D. ");
    await bioInput(w).setValue(" Lectrice de BD  ");
    await w.find('[data-test="visibility-friends"] input').setValue(true);
    await w
      .find('[data-test="profile-recommendations"] .el-switch')
      .trigger("click");
    await profileForm(w).trigger("submit");
    await flushPromises();
    expect(me.updateProfile).toHaveBeenCalledWith({
      display_name: "Camille D.",
      bio: "Lectrice de BD",
      avatar: "",
      profile_visibility: "friends",
      accepts_recommendations: false,
    });
    const auth = useAuthStore();
    expect(auth.user?.display_name).toBe("Camille D.");
    // La réponse de PUT /me/profile ne porte pas can_invite  : le droit d'inviter reste.
    expect(auth.user?.can_invite).toBe(true);
    w.unmount();
  });

  it("garde le compte inchangé quand l'enregistrement du profil échoue", async () => {
    me.updateProfile.mockRejectedValue(new Error("nom trop long"));
    const w = await mountAs(user());
    await nameInput(w).setValue("Autre nom");
    await profileForm(w).trigger("submit");
    await flushPromises();
    expect(errorShown()).toContain("nom trop long");
    expect(useAuthStore().user?.display_name).toBe("Camille");
    expect((nameInput(w).element as HTMLInputElement).value).toBe("Autre nom");
    w.unmount();
  });

  it("envoie un avatar, le montre en aperçu, l'enregistre avec le profil, et le retire", async () => {
    uploads.upload.mockResolvedValue({
      url: "/api/v1/uploads/avatar.png",
      filename: "avatar.png",
      size: 10,
      reused: false,
    });
    me.updateProfile.mockImplementation((data) =>
      Promise.resolve(user({ ...data })),
    );
    const w = await mountAs(user());
    expect(profileForm(w).find("img").exists()).toBe(false);
    const file = new File(["x"], "avatar.png", { type: "image/png" });
    const input = profileForm(w).find('input[type="file"]');
    Object.defineProperty(input.element, "files", { value: [file] });
    await input.trigger("change");
    await flushPromises();
    expect(uploads.upload).toHaveBeenCalledWith(file);
    expect(profileForm(w).find("img").attributes("src")).toBe(
      "/api/v1/uploads/avatar.png?w=240",
    );
    await profileForm(w).trigger("submit");
    await flushPromises();
    expect(me.updateProfile).toHaveBeenLastCalledWith(
      expect.objectContaining({ avatar: "/api/v1/uploads/avatar.png" }),
    );

    await profileForm(w)
      .findAll("button")
      .find((b) => b.text() === "Retirer l'avatar")!
      .trigger("click");
    expect(profileForm(w).find("img").exists()).toBe(false);
    w.unmount();
  });

  // Audit U-025 : Tab atteignait une entrée de fichier invisible, sous une étiquette sans style de focus.
  it("choisit l'avatar par un vrai bouton, qui ouvre le sélecteur de fichier", async () => {
    const w = await mountAs(user());
    const button = profileForm(w).get('[data-test="avatar-choose"]');
    expect(button.element.tagName).toBe("BUTTON");
    expect(button.text()).toBe("Choisir un avatar");
    const input = profileForm(w).get<HTMLInputElement>('input[type="file"]');
    expect(input.classes()).toContain("hidden");
    const click = vi.spyOn(input.element, "click");
    await button.trigger("click");
    expect(click).toHaveBeenCalledOnce();
    w.unmount();
  });

  it("signale un avatar refusé, sans changer l'aperçu", async () => {
    uploads.upload.mockRejectedValue(new Error("fichier trop gros"));
    const w = await mountAs(user());
    const input = profileForm(w).find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["x"], "énorme.png", { type: "image/png" })],
    });
    await input.trigger("change");
    await flushPromises();
    expect(errorShown()).toContain("fichier trop gros");
    expect(profileForm(w).find("img").exists()).toBe(false);
    w.unmount();
  });

  // Retours d'essai du 2026-12-28 : un avatar choisi se voyait déjà, et quitter la page le perdait sans rien dire.
  describe("modifications non enregistrées", () => {
    const unloadAllowed = () =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

    it("sans modification, rien à enregistrer et la page se quitte librement", async () => {
      const { w, router } = await mountRouted(user());
      expect(submit(w).attributes("disabled")).toBeDefined();
      expect(w.find('[data-test="profile-unsaved"]').exists()).toBe(false);
      expect(unloadAllowed()).toBe(true);
      await router.push("/ailleurs");
      expect(confirmMessage()).toBeNull();
      expect(router.currentRoute.value.path).toBe("/ailleurs");
      w.unmount();
    });

    it("avatar choisi : le dit, et demande avant de changer de page", async () => {
      const { w, router } = await mountRouted(user());
      await chooseAvatar(w);
      expect(submit(w).attributes("disabled")).toBeUndefined();
      expect(w.get('[data-test="profile-unsaved"]').text()).toBe(
        "Modifications non enregistrées",
      );

      void router.push("/ailleurs");
      expect(await answerConfirm(false)).toContain("Quitter sans enregistrer");
      await flushPromises();
      expect(router.currentRoute.value.path).toBe("/profile");

      void router.push("/ailleurs");
      await answerConfirm(true);
      await vi.waitFor(() =>
        expect(router.currentRoute.value.path).toBe("/ailleurs"),
      );
      w.unmount();
    });

    it("fermer ou recharger l'onglet : le navigateur prévient, jusqu'à l'enregistrement", async () => {
      me.updateProfile.mockImplementation((data) =>
        Promise.resolve(user({ ...data })),
      );
      const w = await mountAs(user());
      await nameInput(w).setValue("Camille D.");
      expect(unloadAllowed()).toBe(false);
      await profileForm(w).trigger("submit");
      await flushPromises();
      expect(submit(w).attributes("disabled")).toBeDefined();
      expect(unloadAllowed()).toBe(true);
      w.unmount();
    });

    it("la page quittée ne retient plus le navigateur", async () => {
      const w = await mountAs(user());
      await nameInput(w).setValue("Camille D.");
      w.unmount();
      expect(unloadAllowed()).toBe(true);
    });

    // Changer de mot de passe ou d'adresse relit le compte : la saisie du profil était remplacée.
    it("le compte relu garde la saisie en cours, et suit le serveur sans saisie", async () => {
      const w = await mountAs(user());
      const value = () => (nameInput(w).element as HTMLInputElement).value;
      useAuthStore().user = user({ display_name: "Camille A." });
      await flushPromises();
      expect(value()).toBe("Camille A.");

      await nameInput(w).setValue("En cours");
      useAuthStore().user = user({ email: "nouvelle@exemple.org" });
      await flushPromises();
      expect(value()).toBe("En cours");
      w.unmount();
    });

    it("à la déconnexion, ne demande rien", async () => {
      const { w, router } = await mountRouted(user());
      await nameInput(w).setValue("En cours");
      useAuthStore().user = null;
      await router.push("/login");
      expect(confirmMessage()).toBeNull();
      expect(router.currentRoute.value.path).toBe("/login");
      w.unmount();
    });
  });
});
