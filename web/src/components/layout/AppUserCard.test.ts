import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { useLang } from "@/composables/useLang";
import { useTheme } from "@/composables/useTheme";
import { useAuthStore } from "@/stores/auth";
import { useOfflineStore } from "@/stores/offline";
import { getAccessToken, openSession } from "@/api/session";
import type { OfflineSnapshot, Role } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import AppUserCard from "./AppUserCard.vue";

const api = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock("@/api/client", () => ({
  authApi: { logout: api.logout },
  extractApiError: () => ({ message: "" }),
}));

const { theme } = useTheme();
const html = () => document.documentElement;

async function mountCard(role: Role = "user", displayName = "Dominique") {
  const auth = useAuthStore();
  auth.token = "access-1";
  auth.user = {
    id: "u1",
    username: "dominique",
    display_name: displayName,
    email: "",
    role,
    created_at: "",
    updated_at: "",
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { render: () => null } }],
  });
  await router.push("/collections");
  const w = mount(AppUserCard, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}

const button = (w: Awaited<ReturnType<typeof mountCard>>["w"], label: string) =>
  w.find(`button[aria-label="${label}"]`);

enableAutoUnmount(afterEach);

describe("AppUserCard", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    api.logout.mockReset().mockResolvedValue(undefined);
    document.body.innerHTML = "";
    theme.value = "light";
    await nextTick();
    html().classList.remove("dark");
    localStorage.removeItem("colec-theme");
  });
  afterEach(async () => {
    ElMessage.closeAll();
    await useLang().setLang("fr");
    theme.value = "light";
    await nextTick();
  });

  it("présente le membre, son rôle et mène à son profil", async () => {
    const { w } = await mountCard("moderator");
    const profile = w.find('[data-test="user-card-profile"]');
    expect(profile.attributes("href")).toBe("/profile");
    expect(profile.text()).toContain("Dominique");
    expect(profile.text()).toContain("Modérateur");
  });

  // Retour d'utilisateurs du 2026-12-30 : rien ne disait que le pseudo mène aux réglages du compte.
  it("un engrenage et une infobulle disent que le nom mène aux réglages", async () => {
    const { w } = await mountCard();
    const profile = w.get('[data-test="user-card-profile"]');
    expect(profile.attributes("title")).toBe("Compte et réglages");
    expect(profile.find('[data-test="user-card-settings"]').exists()).toBe(
      true,
    );
    await expectAccessible(w, "Carte du compte");
  });

  it("sans nom affiché, montre le nom d'utilisateur ; un membre est dit « Membre »", async () => {
    const { w } = await mountCard("user", "");
    const profile = w.find('[data-test="user-card-profile"]');
    expect(profile.text()).toContain("dominique");
    expect(profile.text()).toContain("Membre");
    expect(profile.text()).not.toContain("Admin");
  });

  it("bascule le thème sombre sur html et le mémorise", async () => {
    const { w } = await mountCard();
    expect(html().classList.contains("dark")).toBe(false);
    await button(w, "Mode sombre").trigger("click");
    await nextTick();
    expect(html().classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("colec-theme")).toBe("dark");
    expect(button(w, "Mode sombre").exists()).toBe(false);

    await button(w, "Mode clair").trigger("click");
    await nextTick();
    expect(html().classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("colec-theme")).toBe("light");
  });

  it("change la langue de l'interface depuis la liste des langues", async () => {
    const { w } = await mountCard();
    await button(w, "FR, Langue : Français").trigger("click");
    await flushPromises();
    const english = [
      ...document.body.querySelectorAll<HTMLElement>(".el-dropdown-menu__item"),
    ].find((li) => li.textContent?.includes("English"))!;
    english.click();
    await flushPromises();
    expect(useLang().lang.value).toBe("en");
    expect(button(w, "EN, Language: English").exists()).toBe(true);
    expect(w.find('[data-test="user-card-profile"]').text()).toContain(
      "Member",
    );
  });

  // Audit U-015 : la déconnexion n'était qu'une icône collée au choix du thème, et effaçait sans prévenir la copie
  // hors ligne, seule consultable sans réseau.
  it("la déconnexion est un bouton libellé, à part des réglages ; sans réseau, elle prévient", async () => {
    const { w, router } = await mountCard();
    const logout = w.get('[data-test="logout"]');
    expect(logout.text()).toBe("Se déconnecter");
    expect(
      w.get('[data-test="user-settings"]').element.contains(logout.element),
    ).toBe(false);

    useOfflineStore().reachable = false;
    await logout.trigger("click");
    await flushPromises();
    const box = document.querySelector(".el-message-box")!;
    expect(box.textContent).toContain("copie hors ligne");
    box
      .querySelector<HTMLButtonElement>(
        ".el-message-box__btns button:first-child",
      )!
      .click();
    await flushPromises();
    expect(api.logout).not.toHaveBeenCalled();
    expect(useAuthStore().isAuthenticated).toBe(true);
    expect(router.currentRoute.value.path).toBe("/collections");
  });

  it("se déconnecte : quitte la page, révoque la session et efface la copie hors ligne", async () => {
    // Session ouverte sur l'appareil (Phase 8, lot 5b : le refresh token est dans un cookie que le script ne lit pas).
    openSession("access-1", "u1");
    const { w, router } = await mountCard();
    const offline = useOfflineStore();
    offline.snapshot = { user: { id: "u1" } } as OfflineSnapshot;
    // Audit U-030 : la liste du scanner, gardée pour la session de l'onglet, appartient au compte.
    sessionStorage.setItem(
      "colec-scan-entries",
      '[{"code":"1","format":"ean_13","status":"missing","items":[]}]',
    );
    // La page est quittée avant la fin de la session : ses requêtes ne partent pas sans jeton.
    let pathAtLogout = "";
    api.logout.mockImplementation(() => {
      pathAtLogout = router.currentRoute.value.path;
      return Promise.resolve();
    });
    await w.get('[data-test="logout"]').trigger("click");
    await flushPromises();
    expect(pathAtLogout).toBe("/login");
    expect(router.currentRoute.value.path).toBe("/login");
    expect(api.logout).toHaveBeenCalledOnce();
    const auth = useAuthStore();
    expect(auth.user).toBeNull();
    expect(auth.isAuthenticated).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(localStorage.getItem("colec-session")).toBeNull();
    expect(sessionStorage.getItem("colec-scan-entries")).toBeNull();
    expect(offline.snapshot).toBeNull();
  });

  // Une saisie non enregistrée retient la page (useLeaveGuard) : la session se fermait quand même derrière elle.
  it("départ refusé : la session reste ouverte", async () => {
    const { w, router } = await mountCard();
    router.beforeEach(() => false);
    await w.get('[data-test="logout"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/collections");
    expect(api.logout).not.toHaveBeenCalled();
  });

  it("se déconnecte localement même si le serveur ne répond pas", async () => {
    api.logout.mockRejectedValue(new Error("réseau"));
    openSession("access-1", "u1");
    const { w, router } = await mountCard();
    await w.get('[data-test="logout"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/login");
    expect(useAuthStore().isAuthenticated).toBe(false);
    expect(localStorage.getItem("colec-session")).toBeNull();
    expect(document.body.querySelector(".el-message--error")).toBeNull();
    // Audit S-027 : la session reste à fermer sur le serveur ; le membre le sait, et l'appareil s'en souvient.
    expect(
      document.body.querySelector(".el-message--warning")?.textContent,
    ).toContain("le serveur n'a pas pu être prévenu");
    expect(localStorage.getItem("colec-logout-pending")).toBe("1");
    localStorage.removeItem("colec-logout-pending");
  });

  it("ne prévient de rien quand le serveur a fermé la session", async () => {
    openSession("access-1", "u1");
    const { w } = await mountCard();
    await w.get('[data-test="logout"]').trigger("click");
    await flushPromises();
    expect(api.logout).toHaveBeenCalledOnce();
    expect(document.body.querySelector(".el-message--warning")).toBeNull();
    expect(localStorage.getItem("colec-logout-pending")).toBeNull();
  });
});
