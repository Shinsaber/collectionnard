import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeSession, getAccessToken } from "@/api/session";
import { useAuthStore } from "@/stores/auth";
import type { User } from "@/api/types";

const me = vi.hoisted(() => ({ changePassword: vi.fn() }));
vi.mock("@/api/client", () => ({
  meApi: me,
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import PasswordCard from "./PasswordCard.vue";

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
  const w = mount(PasswordCard, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
const passwordForm = (w: VueWrapper) =>
  w
    .findAll("form")
    .find((f) => f.find('[autocomplete="current-password"]').exists())!;
const passwordSubmit = (w: VueWrapper) =>
  passwordForm(w).find('button[type="submit"]');

const errorShown = () =>
  document.querySelector(".el-message--error")?.textContent ?? "";

describe("PasswordCard", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    me.changePassword.mockReset();
  });
  afterEach(() => {
    ElMessage.closeAll();
    closeSession();
    document.body.innerHTML = "";
  });

  it("change le mot de passe une fois le nouveau confirmé, garde la session et vide le formulaire", async () => {
    me.changePassword.mockResolvedValue({
      token: "nouveau-jeton",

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
