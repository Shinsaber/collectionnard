import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { LegalDocument, LegalKind } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import LegalView from "./LegalView.vue";

const api = vi.hoisted(() => ({ get: vi.fn(), thirdParty: vi.fn() }));
vi.mock("@/api/client", () => ({
  legalApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e.message ?? "" }),
}));

const doc = (kind: LegalKind): LegalDocument => ({
  kind,
  version: 1,
  body: { fr: `## Texte ${kind}` },
  requires_acceptance: false,
  published_at: "2026-11-20T10:00:00Z",
});

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/legal/:page(notice|terms|privacy|sources)",
        component: LegalView,
      },
    ],
  });
  await router.push(path);
  const wrapper = mount(LegalView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, router };
}

enableAutoUnmount(afterEach);

describe("LegalView", () => {
  beforeEach(() => {
    api.get
      .mockReset()
      .mockImplementation((kind: LegalKind) => Promise.resolve(doc(kind)));
    api.thirdParty
      .mockReset()
      .mockResolvedValue([{ name: "vue", version: "3.5.0", license: "MIT" }]);
  });

  it("montre la politique de confidentialité, suivie des stockages de l'appareil", async () => {
    const { wrapper } = await mountAt("/legal/privacy");
    expect(api.get).toHaveBeenCalledWith("privacy");
    expect(wrapper.get("h1").text()).toBe("Confidentialité");
    expect(wrapper.text()).toContain("Texte privacy");
    expect(wrapper.find('[data-test="storage-list"]').exists()).toBe(true);
    await expectAccessible(wrapper, "LegalView");
  });

  it("recharge en passant d'un texte à l'autre", async () => {
    const { wrapper, router } = await mountAt("/legal/notice");
    expect(wrapper.text()).toContain("Texte legal_notice");
    expect(wrapper.find('[data-test="storage-list"]').exists()).toBe(false);
    await router.push("/legal/terms");
    await flushPromises();
    expect(api.get).toHaveBeenLastCalledWith("terms");
    expect(wrapper.get("h1").text()).toBe("Conditions d'utilisation");
  });

  it("dit qu'un texte n'est pas encore publié", async () => {
    api.get.mockReset().mockRejectedValue({
      isAxiosError: true,
      response: { status: 404 },
    });
    const { wrapper } = await mountAt("/legal/terms");
    expect(wrapper.get('[data-test="not-published"]').text()).toContain(
      "pas encore publié",
    );
  });

  it("une erreur de chargement se réessaie", async () => {
    api.get
      .mockReset()
      .mockRejectedValueOnce(new Error("réseau coupé"))
      .mockResolvedValue(doc("terms"));
    const { wrapper } = await mountAt("/legal/terms");
    expect(wrapper.get('[data-test="load-error"]').text()).toContain(
      "réseau coupé",
    );
    await wrapper.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Texte terms");
  });
});

// Lot 1b : les notices des logiciels accompagnent l'application, que l'admin ait écrit son texte ou non.
describe("LegalView, sources et licences", () => {
  beforeEach(() => {
    api.thirdParty
      .mockReset()
      .mockResolvedValue([{ name: "vue", version: "3.5.0", license: "MIT" }]);
  });

  it("montre le texte de l'instance, puis les logiciels embarqués", async () => {
    api.get.mockReset().mockResolvedValue(doc("sources"));
    const { wrapper } = await mountAt("/legal/sources");
    expect(wrapper.get("h1").text()).toBe("Sources et licences");
    expect(wrapper.text()).toContain("Texte sources");
    expect(wrapper.get('[data-test="third-party-list"]').text()).toContain(
      "vue",
    );
  });

  it("montre les logiciels embarqués même sans texte publié", async () => {
    api.get.mockReset().mockRejectedValue({
      isAxiosError: true,
      response: { status: 404 },
    });
    const { wrapper } = await mountAt("/legal/sources");
    expect(wrapper.find('[data-test="not-published"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="third-party-list"]').exists()).toBe(true);
  });
});
