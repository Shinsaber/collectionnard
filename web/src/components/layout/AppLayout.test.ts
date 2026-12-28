import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { openSession } from "@/api/session";
import { useAuthStore } from "@/stores/auth";
import type { OfflineSnapshot, Role } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import AppLayout from "./AppLayout.vue";

const api = vi.hoisted(() => ({
  notifications: vi.fn(),
  reviewCount: vi.fn(),
  moderationCount: vi.fn(),
  snapshot: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  notificationApi: { list: api.notifications, read: vi.fn() },
  proposalApi: { reviewCount: api.reviewCount },
  moderationApi: { count: api.moderationCount },
  offlineApi: { snapshot: api.snapshot },
  authApi: { logout: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

const page = (name: string) =>
  defineComponent({ render: () => h("p", { "data-test": "page" }, name) });

async function open(role: Role, path = "/", offlineCopy = true) {
  // Session ouverte sur l'appareil, et copie hors ligne demandée (audit C-029).
  openSession("jeton", "u1");
  useAuthStore().user = {
    offline_copy: offlineCopy,
    id: "u1",
    username: "dominique",
    email: "",
    role,
    created_at: "",
    updated_at: "",
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/",
        component: AppLayout,
        children: [
          { path: "", component: page("Accueil") },
          { path: "offline", name: "offline", component: page("Copie") },
          { path: ":any(.*)*", component: page("Autre page") },
        ],
      },
    ],
  });
  await router.push(path);
  const w = mount(RouterView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}

const body = () => document.body;
const banner = () => body().querySelector('main [role="status"]');
const bells = () =>
  [...body().querySelectorAll('[data-test="notification-bell"]')].map((b) =>
    b.querySelector(".sr-only")?.textContent?.trim(),
  );
/** Erreur réseau d'axios : pas de réponse du serveur. */
const networkError = () =>
  Object.assign(new Error("Network Error"), { isAxiosError: true });

enableAutoUnmount(afterEach);

describe("AppLayout", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    api.notifications.mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      per_page: 10,
      unread: 2,
    });
    api.reviewCount.mockResolvedValue(1);
    api.moderationCount.mockResolvedValue({
      count: 3,
      pending_articles: 0,
      open_notices: 0,
      open_appeals: 0,
    });
    api.snapshot.mockResolvedValue({
      user: { id: "u1" },
    } as unknown as OfflineSnapshot);
  });

  it("encadre la page courante, avec un lien d'évitement vers le contenu", async () => {
    await open("user", "/collections");
    const skip = body().querySelector('a[href="#contenu"]')!;
    expect(skip.textContent).toBe("Aller au contenu");
    expect(body().querySelector("main#contenu")?.textContent).toContain(
      "Autre page",
    );
    // Copie hors ligne synchronisée à l'entrée dans l'application.
    expect(api.snapshot).toHaveBeenCalledTimes(1);
    expect(banner()).toBeNull();
    // Coquille entière : menu latéral, barre du haut, barre d’onglets (décision 2 de l’audit UX).
    await expectAccessible(body(), "AppLayout");
  });

  // Audit C-029 : la politique de confidentialité la dit demandée ; elle se téléchargeait dans tout navigateur.
  it("copie hors ligne non demandée : rien n'est téléchargé, jusqu'à ce que le membre la demande", async () => {
    await open("user", "/collections", false);
    expect(api.snapshot).not.toHaveBeenCalled();
    useAuthStore().user!.offline_copy = true;
    await flushPromises();
    expect(api.snapshot).toHaveBeenCalledTimes(1);
  });

  it("un membre n'a de lien d'administration nulle part : menu, onglets ni feuille « Plus »", async () => {
    await open("user");
    (
      body().querySelector(
        'header button[aria-label="Compte et réglages"]',
      ) as HTMLElement
    ).click();
    await flushPromises();
    expect(body().querySelector(".app-sheet")).not.toBeNull();
    expect(body().querySelector('a[href^="/admin"]')).toBeNull();
    expect(body().querySelector('a[href="/moderation"]')).toBeNull();
    expect(body().textContent).not.toContain("Administration");
    // Mais bien sa navigation : menu latéral et barre d'onglets.
    expect(body().querySelectorAll('a[href="/collections"]')).toHaveLength(2);
  });

  it("un administrateur retrouve l'administration dans le menu latéral et dans la feuille", async () => {
    await open("admin");
    expect(body().querySelectorAll('a[href="/admin/users"]')).toHaveLength(1);
    const more = [...body().querySelectorAll("nav button")].find(
      (b) => b.textContent?.trim() === "Plus",
    ) as HTMLElement;
    expect(more.getAttribute("aria-expanded")).toBe("false");
    more.click();
    await flushPromises();
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(body().querySelectorAll('a[href="/admin/users"]')).toHaveLength(2);
  });

  it("les deux cloches partagent une requête, relue à chaque changement de page", async () => {
    const { router } = await open("moderator");
    expect(api.notifications).toHaveBeenCalledTimes(1);
    expect(api.moderationCount).toHaveBeenCalledTimes(1);
    // 2 non lues + 3 contenus signalés.
    expect(bells()).toEqual([
      "Notifications (5 non lues)",
      "Notifications (5 non lues)",
    ]);
    await router.push("/stats");
    await flushPromises();
    expect(api.notifications).toHaveBeenCalledTimes(2);
  });

  it("réseau perdu : un bandeau mène à la copie hors ligne, et s'efface au retour du réseau", async () => {
    api.snapshot.mockRejectedValue(networkError());
    const { router } = await open("user", "/items");
    expect(banner()?.textContent).toContain(
      "Pas de réseau : seule la copie de vos collections est consultable.",
    );
    const link = banner()!.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/offline");
    link.click();
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/offline");
    // Déjà sur la copie : le bandeau n'a plus lieu d'être.
    expect(banner()).toBeNull();

    await router.push("/items");
    await flushPromises();
    expect(banner()).not.toBeNull();
    api.snapshot.mockResolvedValue({ user: { id: "u1" } });
    window.dispatchEvent(new Event("online"));
    await flushPromises();
    expect(banner()).toBeNull();
  });

  it("une erreur du serveur à la synchronisation ne passe pas pour une coupure de réseau", async () => {
    api.snapshot.mockRejectedValue(
      Object.assign(new Error("500"), {
        isAxiosError: true,
        response: { status: 500 },
      }),
    );
    await open("user", "/items");
    expect(banner()).toBeNull();
    expect(body().querySelector("main#contenu")?.textContent).toContain(
      "Autre page",
    );
  });
});
