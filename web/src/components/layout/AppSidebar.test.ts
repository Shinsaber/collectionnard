import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type { Role } from "@/api/types";
import AppSidebar from "./AppSidebar.vue";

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

const MAIN = [
  "/",
  "/items",
  "/collections",
  "/scan",
  "/stats",
  "/proposals",
  "/members",
  "/loans",
  "/recommendations",
  "/offline",
];
const ADMIN = [
  "/moderation",
  "/admin/users",
  "/admin/domains",
  "/admin/item-types",
  "/admin/import-export",
  "/admin/external-import",
  "/admin/images",
  "/admin/legal",
];

async function mountSidebar(role: Role, path = "/") {
  useAuthStore().user = {
    id: "u1",
    username: "dominique",
    display_name: "Dominique",
    email: "",
    role,
    created_at: "",
    updated_at: "",
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { render: () => null } }],
  });
  await router.push(path);
  const w = mount(AppSidebar, { global: { plugins: [ElementPlus, router] } });
  await flushPromises();
  return { w, router };
}

const hrefs = (w: Awaited<ReturnType<typeof mountSidebar>>["w"], sel: string) =>
  w.findAll(`${sel} a`).map((a) => a.attributes("href"));
const adminNav = "nav[aria-labelledby]";

enableAutoUnmount(afterEach);

describe("AppSidebar", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      per_page: 10,
      unread: 2,
    });
    api.reviewCount.mockResolvedValue(3);
    // Signalements d'avis, articles en attente, signalements de visiteurs et contestations (Phase 8, lot 4) s'additionnent.
    api.moderationCount.mockResolvedValue({
      count: 2,
      pending_articles: 1,
      open_notices: 1,
      open_appeals: 1,
    });
  });

  it("un membre a la navigation principale, sans aucun lien d'administration", async () => {
    const { w } = await mountSidebar("user");
    expect(hrefs(w, 'nav[aria-label="Navigation principale"]')).toEqual(MAIN);
    expect(w.find(adminNav).exists()).toBe(false);
    expect(w.text()).not.toContain("Administration");
    expect(w.find('a[href^="/admin"]').exists()).toBe(false);
    expect(w.find('a[href="/moderation"]').exists()).toBe(false);
    // Ni file à relire ni contenus signalés demandés pour lui.
    expect(api.reviewCount).not.toHaveBeenCalled();
    expect(api.moderationCount).not.toHaveBeenCalled();
  });

  it("un administrateur a toute la section Administration", async () => {
    const { w } = await mountSidebar("admin");
    expect(w.find(adminNav).text()).toContain("Administration");
    expect(hrefs(w, adminNav)).toEqual(ADMIN);
  });

  it("un modérateur n'a que la modération, un contributeur que les sources externes", async () => {
    const moderator = await mountSidebar("moderator");
    expect(hrefs(moderator.w, adminNav)).toEqual(["/moderation"]);

    setActivePinia(createPinia());
    const contributor = await mountSidebar("contributor");
    expect(hrefs(contributor.w, adminNav)).toEqual(["/admin/external-import"]);
  });

  it("compte dans la cloche les non-lues, les propositions à relire et les contenus à modérer", async () => {
    const admin = await mountSidebar("admin");
    const bell = () =>
      admin.w.find('[data-test="notification-bell"]').attributes("aria-label");
    // 2 non lues + 3 à relire + 4 signalements + 1 article en attente.
    expect(bell()).toBe("Notifications (10 non lues)");

    setActivePinia(createPinia());
    const member = await mountSidebar("user");
    expect(
      member.w.find('[data-test="notification-bell"]').attributes("aria-label"),
    ).toBe("Notifications (2 non lues)");
  });

  it("marque le lien de la page courante, sous-pages comprises, et suit la navigation", async () => {
    const { w, router } = await mountSidebar("admin", "/admin/relation-types");
    const link = (to: string) => w.find(`a[href="${to}"]`);
    // Toutes les sortes de types allument le lien « Types ».
    expect(link("/admin/item-types").classes()).toContain("bg-tint");
    expect(link("/").classes()).not.toContain("bg-tint");

    await link("/items").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/items");
    expect(link("/items").classes()).toContain("bg-tint");
    expect(link("/admin/item-types").classes()).not.toContain("bg-tint");

    await router.push("/items/e1");
    await flushPromises();
    expect(link("/items").classes()).toContain("bg-tint");
  });

  it("garde la navigation si la cloche ne peut pas se charger", async () => {
    api.list.mockRejectedValue(new Error("réseau"));
    const { w } = await mountSidebar("user");
    expect(hrefs(w, 'nav[aria-label="Navigation principale"]')).toEqual(MAIN);
    expect(
      w.find('[data-test="notification-bell"]').attributes("aria-label"),
    ).toBe("Notifications (0 non lues)");
    expect(document.body.querySelector(".el-message--error")).toBeNull();
  });
});

// Audit U-047 : `aria-current` ne marquait que la route exacte, pas la section d'une sous-page.
describe("AppSidebar — emplacement courant", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.list.mockResolvedValue({ data: [], total: 0, unread: 0 });
    api.reviewCount.mockResolvedValue(0);
    api.moderationCount.mockResolvedValue({
      count: 0,
      pending_articles: 0,
      open_notices: 0,
      open_appeals: 0,
    });
  });

  it("marque la section d'une sous-page, y compris dans l'administration", async () => {
    const current = ({ w }: Awaited<ReturnType<typeof mountSidebar>>) =>
      w
        .findAll("a[aria-current]")
        .map((a) => [a.attributes("href"), a.attributes("aria-current")]);
    expect(current(await mountSidebar("user", "/collections/c1"))).toEqual([
      ["/collections", "page"],
    ]);
    expect(
      current(await mountSidebar("admin", "/admin/relation-types/c9")),
    ).toEqual([["/admin/item-types", "page"]]);
  });
});
