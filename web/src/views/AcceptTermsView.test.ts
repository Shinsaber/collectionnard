import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { LegalDocument } from "@/api/types";
import { openSession } from "@/api/session";
import { useAuthStore } from "@/stores/auth";
import { expectAccessible } from "../../tests/a11y";
import AcceptTermsView from "./AcceptTermsView.vue";

const legal = vi.hoisted(() => ({ get: vi.fn(), acceptTerms: vi.fn() }));
const auth = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock("@/api/client", () => ({
  legalApi: legal,
  authApi: auth,
  meApi: {},
  extractApiError: (e: { code?: string; message?: string }) => ({
    code: e.code,
    message: e.message ?? "",
  }),
}));

const terms = (version: number): LegalDocument => ({
  kind: "terms",
  version,
  body: { fr: `## Version ${version}` },
  requires_acceptance: true,
  published_at: "2026-11-20T10:00:00Z",
});

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div>accueil</div>" } },
      { path: "/items", component: { template: "<div>catalogue</div>" } },
      { path: "/login", name: "login", component: { template: "<div />" } },
      { path: "/accept-terms", component: AcceptTermsView },
    ],
  });
  await router.push(path);
  const wrapper = mount(AcceptTermsView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, router };
}

enableAutoUnmount(afterEach);

describe("AcceptTermsView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useAuthStore().user = {
      id: "u1",
      username: "camille",
      email: "c@x.org",
      role: "user",
      pending_terms_version: 2,
      created_at: "",
      updated_at: "",
    };
    legal.get.mockReset().mockResolvedValue(terms(2));
    legal.acceptTerms.mockReset().mockResolvedValue(undefined);
    auth.logout.mockReset().mockResolvedValue(undefined);
  });

  it("enregistre l'acceptation de la version lue, puis rouvre la page demandée", async () => {
    const { wrapper, router } = await mountAt("/accept-terms?redirect=/items");
    expect(wrapper.text()).toContain("Version 2");
    await expectAccessible(wrapper, "AcceptTermsView");
    await wrapper.get('[data-test="accept-terms"]').trigger("click");
    await flushPromises();
    expect(legal.acceptTerms).toHaveBeenCalledWith(2);
    expect(useAuthStore().user!.pending_terms_version).toBeUndefined();
    expect(router.currentRoute.value.path).toBe("/items");
  });

  it("ne suit pas un retour vers un autre site", async () => {
    const { wrapper, router } = await mountAt(
      "/accept-terms?redirect=//evil.example",
    );
    await wrapper.get('[data-test="accept-terms"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/");
  });

  it("une version parue pendant la lecture remplace l'ancienne, à relire", async () => {
    legal.acceptTerms.mockReset().mockRejectedValue({ code: "terms_outdated" });
    const { wrapper } = await mountAt("/accept-terms");
    legal.get.mockResolvedValue(terms(3));
    await wrapper.get('[data-test="accept-terms"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-test="terms-changed"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("Version 3");
  });

  // Audit S-026 : les conditions promettent qu'on peut les refuser et supprimer son compte ; le serveur laisse passer
  // l'export et la suppression, la page les propose, sans le changement d'adresse.
  it("refuser, c'est aussi pouvoir partir avec ses données", async () => {
    const { wrapper } = await mountAt("/accept-terms");
    expect(wrapper.find('[data-test="export-account"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="delete-account"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="email-form"]').exists()).toBe(false);
  });

  it("refuser, c'est se déconnecter", async () => {
    const { wrapper, router } = await mountAt("/accept-terms");
    await wrapper.get('[data-test="refuse-terms"]').trigger("click");
    await flushPromises();
    expect(useAuthStore().user).toBeNull();
    expect(router.currentRoute.value.name).toBe("login");
  });

  it("sans réseau, se déconnecte quand même et dit que le serveur reste à prévenir", async () => {
    // Audit S-027.
    auth.logout.mockRejectedValue(new Error("réseau"));
    openSession("access-1", "u1");
    const { wrapper, router } = await mountAt("/accept-terms");
    await wrapper.get('[data-test="refuse-terms"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("login");
    expect(
      document.body.querySelector(".el-message--warning")?.textContent,
    ).toContain("le serveur n'a pas pu être prévenu");
    localStorage.removeItem("colec-logout-pending");
  });
});
