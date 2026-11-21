import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import { clearTokens, getAccessToken } from "@/api/tokens";
import { useAuthStore } from "@/stores/auth";
import type { Item, Review, User } from "@/api/types";

const me = vi.hoisted(() => ({
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
}));
const reviews = vi.hoisted(() => ({ listMine: vi.fn() }));
const uploads = vi.hoisted(() => ({ upload: vi.fn() }));
const invitations = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/api/client", () => ({
  meApi: me,
  reviewApi: reviews,
  uploadApi: uploads,
  invitationApi: invitations,
  blockApi: {
    list: vi.fn().mockResolvedValue({ data: [], total: 0, page: 1 }),
  },
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import ProfileView from "./ProfileView.vue";

const comic = fixtures.find((f) => f.name === "Comic")!;
const review: Review = {
  id: "r1",
  item_id: "i1",
  item: {
    id: "i1",
    item_type_id: comic.id,
    item_type: { attributes_schema: comic.schema },
    attributes: { title: "Blacksad" },
    created_at: "",
    updated_at: "",
  } as unknown as Item,
  rating: 8,
  body: "Superbe dessin.",
  spoiler: false,
  lang: "fr",
  visibility: "friends",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};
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

async function mountAs(u: User) {
  useAuthStore().user = u;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(ProfileView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

const profileForm = (w: VueWrapper) => w.find('[data-test="profile-form"]');
const nameInput = (w: VueWrapper) => profileForm(w).find('input[id$="-name"]');
const bioInput = (w: VueWrapper) => profileForm(w).find("textarea");
const passwordForm = (w: VueWrapper) =>
  w
    .findAll("form")
    .find((f) => f.find('[autocomplete="current-password"]').exists())!;
const passwordSubmit = (w: VueWrapper) =>
  passwordForm(w).find('button[type="submit"]');

const errorShown = () =>
  document.querySelector(".el-message--error")?.textContent ?? "";

describe("ProfileView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(me).forEach((m) => m.mockReset());
    reviews.listMine.mockReset().mockResolvedValue({
      data: [review],
      total: 1,
      page: 1,
      per_page: 10,
      total_pages: 1,
    });
    uploads.upload.mockReset();
    invitations.list.mockReset().mockResolvedValue([]);
  });
  afterEach(() => {
    ElMessage.closeAll();
    clearTokens();
    document.body.innerHTML = "";
  });

  it("présente le compte, pré-remplit le profil et liste mes avis avec leur visibilité", async () => {
    const w = await mountAs(user());
    expect(w.text()).toContain("Compte camille · camille@exemple.org");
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

    expect(reviews.listMine).toHaveBeenCalledWith({ page: 1, per_page: 10 });
    const mine = w.find('[data-test="my-reviews"]');
    expect(mine.find('[data-test="review-item"]').text()).toBe("Blacksad");
    expect(mine.text()).toContain("Amis");
    expect(w.find('[data-test="blocks"]').exists()).toBe(true);
    // Sans droit d'inviter, pas de carte d'invitations.
    expect(w.find('[data-test="invitation-form"]').exists()).toBe(false);
    expect(invitations.list).not.toHaveBeenCalled();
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

  it("montre les invitations à qui peut inviter", async () => {
    const w = await mountAs(user({ can_invite: true }));
    expect(w.find('[data-test="invitation-form"]').exists()).toBe(true);
    expect(invitations.list).toHaveBeenCalled();
    w.unmount();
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
    // La réponse de PUT /me/profile ne porte pas can_invite : la carte d'invitations reste.
    expect(auth.user?.can_invite).toBe(true);
    expect(w.find('[data-test="invitation-form"]').exists()).toBe(true);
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

  it("change le mot de passe une fois le nouveau confirmé, garde la session et vide le formulaire", async () => {
    me.changePassword.mockResolvedValue({
      token: "nouveau-jeton",
      refresh_token: "nouveau-refresh",
      expires_in: 900,
      user: user(),
    });
    const w = await mountAs(user({ can_invite: true }));
    expect(passwordSubmit(w).attributes("disabled")).toBeDefined();
    await passwordForm(w)
      .find('[autocomplete="current-password"]')
      .setValue("ancien-mdp");
    const [next, confirm] = passwordForm(w).findAll(
      '[autocomplete="new-password"]',
    );
    await next!.setValue("nouveau-mdp-1");
    await confirm!.setValue("nouveau-mdp-2");
    // Les deux saisies diffèrent : rien à envoyer.
    expect(passwordSubmit(w).attributes("disabled")).toBeDefined();
    await confirm!.setValue("nouveau-mdp-1");
    expect(passwordSubmit(w).attributes("disabled")).toBeUndefined();
    await passwordForm(w).trigger("submit");
    await flushPromises();
    expect(me.changePassword).toHaveBeenCalledWith({
      current_password: "ancien-mdp",
      new_password: "nouveau-mdp-1",
    });
    expect(getAccessToken()).toBe("nouveau-jeton");
    expect(useAuthStore().user?.can_invite).toBe(true);
    const fields = passwordForm(w).findAll("input");
    expect(fields.map((f) => (f.element as HTMLInputElement).value)).toEqual([
      "",
      "",
      "",
    ]);
    w.unmount();
  });

  it("signale un mot de passe actuel refusé et garde la saisie", async () => {
    me.changePassword.mockRejectedValue(new Error("mot de passe incorrect"));
    const w = await mountAs(user());
    await passwordForm(w)
      .find('[autocomplete="current-password"]')
      .setValue("faux");
    const [next, confirm] = passwordForm(w).findAll(
      '[autocomplete="new-password"]',
    );
    await next!.setValue("nouveau-mdp-1");
    await confirm!.setValue("nouveau-mdp-1");
    await passwordForm(w).trigger("submit");
    await flushPromises();
    expect(errorShown()).toContain("mot de passe incorrect");
    expect(getAccessToken()).toBeNull();
    expect(
      (
        passwordForm(w).find('[autocomplete="current-password"]')
          .element as HTMLInputElement
      ).value,
    ).toBe("faux");
    w.unmount();
  });
});
