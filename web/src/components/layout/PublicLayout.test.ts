import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { useLang } from "@/composables/useLang";
import { useTheme } from "@/composables/useTheme";
import { useAuthStore } from "@/stores/auth";
import PublicLayout from "./PublicLayout.vue";

const api = vi.hoisted(() => ({ notifications: vi.fn(), snapshot: vi.fn() }));
vi.mock("@/api/client", () => ({
  notificationApi: { list: api.notifications },
  offlineApi: { snapshot: api.snapshot },
  extractApiError: () => ({ message: "" }),
}));

const page = (testId: string, text = "") =>
  defineComponent({ render: () => h("p", { "data-test": testId }, text) });
const Child = page("public-child", "Profil de Camille");
const Other = page("other-page");

async function open(signedIn = false) {
  if (signedIn) useAuthStore().token = "jeton";
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/u/:username",
        component: PublicLayout,
        children: [{ path: "", component: Child }],
      },
      { path: "/:any(.*)*", component: Other },
    ],
  });
  await router.push("/u/camille");
  const w = mount(RouterView, { global: { plugins: [ElementPlus, router] } });
  await flushPromises();
  return { w, router };
}

const { theme } = useTheme();

enableAutoUnmount(afterEach);

describe("PublicLayout", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    // Aucune session ouverte sur l'appareil (Phase 8, lot 5b : la session elle-même est un cookie).
    localStorage.removeItem("colec-session");
    Object.values(api).forEach((m) => m.mockReset());
    theme.value = "light";
    await nextTick();
    document.documentElement.classList.remove("dark");
  });
  afterEach(async () => {
    await useLang().setLang("fr");
    theme.value = "light";
    await nextTick();
  });

  it("encadre la page publique, sans menu ni administration de l'application", async () => {
    const { w } = await open();
    expect(w.find("main [data-test='public-child']").text()).toBe(
      "Profil de Camille",
    );
    expect(
      w.find('a[aria-label="Collectionnard, Mon espace"]').attributes("href"),
    ).toBe("/");
    expect(w.find('[data-test="theme-toggle"]').exists()).toBe(true);
    expect(w.find('[role="group"][aria-label="Langue"]').exists()).toBe(true);
    // Pour seule navigation, les textes légaux (Phase 8).
    expect(w.findAll("nav").map((n) => n.attributes("aria-label"))).toEqual([
      "Informations légales",
    ]);
    expect(w.find('a[href^="/admin"]').exists()).toBe(false);
    expect(w.find('[data-test="notification-bell"]').exists()).toBe(false);
    // Lecteur sans compte : ni notifications ni copie hors ligne demandées.
    expect(api.notifications).not.toHaveBeenCalled();
    expect(api.snapshot).not.toHaveBeenCalled();
  });

  // Audit U-012 : l'en-tête faisait 472 px de large sur un téléphone de 375 px.
  it("sur téléphone, le logo perd son nom ; il le retrouve à partir de sm", async () => {
    const narrow = await open();
    expect(narrow.w.get('[data-test="public-logo"]').text()).toBe("");
    narrow.w.unmount();

    const spy = vi.spyOn(window, "matchMedia").mockImplementation(
      (q: string) =>
        ({
          matches: q === "(min-width: 640px)",
          media: q,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    const wide = await open();
    expect(wide.w.get('[data-test="public-logo"]').text()).toBe(
      "collectionnard",
    );
    spy.mockRestore();
  });

  it("propose la connexion à un lecteur anonyme, et y mène", async () => {
    const { w, router } = await open();
    const account = w.find('[data-test="public-account"]');
    expect(account.text()).toBe("Se connecter");
    expect(account.attributes("href")).toBe("/login");
    await account.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/login");
    expect(w.find('[data-test="other-page"]').exists()).toBe(true);
  });

  it("ramène un membre connecté à son espace", async () => {
    const { w } = await open(true);
    const account = w.find('[data-test="public-account"]');
    expect(account.text()).toBe("Mon espace");
    expect(account.attributes("href")).toBe("/");
  });

  it("change la langue et le thème sans quitter la page", async () => {
    const { w, router } = await open();
    await w.find('button[aria-label="EN, English"]').trigger("click");
    await nextTick();
    expect(w.find('[data-test="public-account"]').text()).toBe("Sign in");
    expect(
      w.find('button[aria-label="EN, English"]').attributes("aria-pressed"),
    ).toBe("true");

    await w.find('[data-test="theme-toggle"]').trigger("click");
    await nextTick();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(router.currentRoute.value.path).toBe("/u/camille");
  });
});
