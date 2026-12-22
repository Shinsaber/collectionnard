import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { closeSession, getAccessToken } from "@/api/session";
import { useLang } from "@/composables/useLang";
import LoginView from "./LoginView.vue";

const { loginMock } = vi.hoisted(() => ({ loginMock: vi.fn() }));
vi.mock("@/api/client", () => ({
  authApi: { login: loginMock, logout: vi.fn(), refresh: vi.fn(), me: vi.fn() },
  // Code d'erreur de l'API : porté ici par l'erreur simulée.
  extractApiError: (e: { code?: string; reason?: string }) => ({
    code: e.code,
    reason: e.reason,
    message: "",
  }),
}));

function mountLogin() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div>home</div>" } },
      { path: "/login", component: LoginView },
    ],
  });
  const wrapper = mount(LoginView, {
    global: { plugins: [ElementPlus, router] },
  });
  return { wrapper, router };
}

describe("LoginView", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    loginMock.mockReset();
    localStorage.clear();
    closeSession(); // le jeton d'accès vit en mémoire (Phase 8, lot 5b)
    // jsdom annonce en-US : on fixe la langue de l'interface (textes attendus en français).
    await useLang().setLang("fr");
    await nextTick();
  });

  it("connecte l'utilisateur et redirige vers l'accueil", async () => {
    loginMock.mockResolvedValue({
      token: "access",
      expires_in: 900,
      user: { id: "u1", username: "admin", email: "a@b", role: "admin" },
    });
    const { wrapper, router } = mountLogin();
    const push = vi.spyOn(router, "push");

    await wrapper.find('input[autocomplete="username"]').setValue("admin");
    await wrapper.find('input[type="password"]').setValue("secret");
    await wrapper.find("form").trigger("submit");
    await flushPromises();

    expect(loginMock).toHaveBeenCalledWith({
      username: "admin",
      password: "secret",
    });
    expect(push).toHaveBeenCalledWith("/");
    // Phase 8, lot 5b : le jeton d'accès en mémoire, le compte sur l'appareil, le refresh token dans le cookie.
    expect(getAccessToken()).toBe("access");
    expect(localStorage.getItem("colec-session")).toBe("u1");
    expect(localStorage.getItem("refresh_token")).toBeNull();
  });

  it("revient à la page demandée avant la connexion, interne seulement", async () => {
    loginMock.mockResolvedValue({
      token: "access",
      expires_in: 900,
      user: { id: "u1", username: "admin", email: "a@b", role: "admin" },
    });
    for (const [redirect, want] of [
      ["/items/abc", "/items/abc"],
      // Audit S-010 : la chaîne de requête de la page demandée est gardée (jeton d'un lien d'ami).
      ["/friend?token=abc", "/friend?token=abc"],
      ["//evil.example", "/"],
      ["https://evil.example", "/"],
    ]) {
      const { wrapper, router } = mountLogin();
      await router.push({ path: "/login", query: { redirect } });
      const push = vi.spyOn(router, "push");
      await wrapper.find('input[autocomplete="username"]').setValue("admin");
      await wrapper.find('input[type="password"]').setValue("secret");
      await wrapper.find("form").trigger("submit");
      await flushPromises();
      expect(push).toHaveBeenCalledWith(want);
    }
  });

  it("affiche une erreur quand les identifiants sont refusés", async () => {
    loginMock.mockRejectedValue(new Error("401"));
    const { wrapper } = mountLogin();

    await wrapper.find('input[autocomplete="username"]').setValue("ghost");
    await wrapper.find('input[type="password"]').setValue("x");
    await wrapper.find("form").trigger("submit");
    await flushPromises();

    expect(wrapper.text()).toContain("Identifiants invalides");
    expect(getAccessToken()).toBeNull();
    expect(localStorage.getItem("colec-session")).toBeNull();
  });

  it("signale un compte désactivé", async () => {
    loginMock.mockRejectedValue(
      Object.assign(new Error("401"), { code: "account_disabled" }),
    );
    const { wrapper } = mountLogin();
    await wrapper.find('input[autocomplete="username"]').setValue("parti");
    await wrapper.find('input[type="password"]').setValue("x");
    await wrapper.find("form").trigger("submit");
    await flushPromises();
    expect(wrapper.text()).toContain("Ce compte est désactivé");
  });

  // Phase 8, lot 4b : le mot de passe étant juste, le titulaire apprend pourquoi.
  it("donne le motif d'une désactivation", async () => {
    loginMock.mockRejectedValue(
      Object.assign(new Error("401"), {
        code: "account_disabled",
        reason: "Harcèlement répété.",
      }),
    );
    const { wrapper } = mountLogin();
    await wrapper.find('input[autocomplete="username"]').setValue("parti");
    await wrapper.find('input[type="password"]').setValue("x");
    await wrapper.find("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get('[data-test="login-error"]').text()).toContain(
      "Motif : Harcèlement répété.",
    );

    loginMock.mockRejectedValue(new Error("401"));
    await wrapper.find("form").trigger("submit");
    await flushPromises();
    expect(wrapper.text()).not.toContain("Harcèlement");
  });
});
