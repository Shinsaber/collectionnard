import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type { Role } from "@/api/types";
import AppTopBar from "./AppTopBar.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  reviewCount: vi.fn(),
  moderationCount: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  notificationApi: { list: api.list, read: vi.fn() },
  proposalApi: { reviewCount: api.reviewCount },
  moderationApi: { count: api.moderationCount },
  extractApiError: () => ({ message: "" }),
}));

async function mountBar(role?: Role) {
  if (role)
    useAuthStore().user = {
      id: "u1",
      username: "dominique",
      email: "",
      role,
      created_at: "",
      updated_at: "",
    };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { render: () => null } }],
  });
  await router.push("/items");
  const w = mount(AppTopBar, { global: { plugins: [ElementPlus, router] } });
  await flushPromises();
  return w;
}

const account = (w: Awaited<ReturnType<typeof mountBar>>) =>
  w.find('button[aria-label="Compte et réglages"]');

enableAutoUnmount(afterEach);

describe("AppTopBar", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      per_page: 10,
      unread: 1,
    });
    api.moderationCount.mockResolvedValue({
      count: 2,
      pending_articles: 0,
      open_notices: 0,
      open_appeals: 0,
    });
  });

  it("montre le logo vers l'accueil et l'initiale du membre sur le bouton du compte", async () => {
    const w = await mountBar("user");
    expect(w.find('a[href="/"]').exists()).toBe(true);
    expect(account(w).text()).toBe("D");
    expect(account(w).attributes("aria-haspopup")).toBe("dialog");
    // La barre du haut ne porte aucune navigation, administration comprise.
    expect(w.findAll("a")).toHaveLength(1);
  });

  it("ouvre la feuille « Plus » au clic sur le compte", async () => {
    const w = await mountBar("user");
    await account(w).trigger("click");
    expect(w.emitted("openMore")).toEqual([[]]);
  });

  it("affiche le nombre à traiter sur la cloche : non-lues et contenus signalés d'un modérateur", async () => {
    const w = await mountBar("moderator");
    expect(api.moderationCount).toHaveBeenCalledTimes(1);
    expect(api.reviewCount).not.toHaveBeenCalled();
    const bell = w.find('[data-test="notification-bell"]');
    expect(bell.find(".sr-only").text()).toBe("Notifications (3 non lues)");
    expect(bell.find("[aria-hidden]:not(i)").text()).toBe("3");
  });

  it("sans profil chargé, le bouton du compte reste utilisable", async () => {
    api.list.mockRejectedValue(new Error("réseau"));
    const w = await mountBar();
    expect(account(w).text()).toBe("?");
    expect(
      w.find('[data-test="notification-bell"] [aria-hidden]:not(i)').exists(),
    ).toBe(false);
    await account(w).trigger("click");
    expect(w.emitted("openMore")).toHaveLength(1);
  });
});
