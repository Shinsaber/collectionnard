import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { answerConfirm } from "../../../tests/messageBox";
import { expectAccessible } from "../../../tests/a11y";
import LegalAdminView from "./LegalAdminView.vue";

const api = vi.hoisted(() => ({ get: vi.fn(), publish: vi.fn() }));
vi.mock("@/api/client", () => ({
  legalApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e.message ?? "" }),
}));

enableAutoUnmount(afterEach);

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div>accueil</div>" } },
      { path: "/admin/legal", component: LegalAdminView },
    ],
  });
  await router.push(path);
  const wrapper = mount(
    { template: "<RouterView />" },
    { global: { plugins: [ElementPlus, router] }, attachTo: document.body },
  );
  await flushPromises();
  return { wrapper, router };
}

describe("LegalAdminView", () => {
  beforeEach(() => {
    api.get.mockReset().mockImplementation((kind: string) =>
      Promise.resolve({
        kind,
        version: 1,
        body: { fr: `Texte ${kind}` },
        requires_acceptance: false,
        published_at: "2026-11-20T10:00:00Z",
      }),
    );
  });

  it("un onglet par texte, lié à l'URL", async () => {
    const { wrapper, router } = await mountAt("/admin/legal?tab=privacy");
    expect(wrapper.findAll('[role="tab"]').map((t) => t.text())).toEqual([
      "Mentions légales",
      "Conditions d'utilisation",
      "Confidentialité",
      "Sources et licences",
    ]);
    expect(api.get).toHaveBeenCalledWith("privacy");
    await expectAccessible(wrapper, "LegalAdminView");
    await wrapper.findAll('[role="tab"]')[1]!.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.tab).toBe("terms");
  });

  it("demande avant de quitter avec un texte non publié", async () => {
    const { wrapper, router } = await mountAt("/admin/legal");
    await wrapper.get('textarea[data-test="text"]').setValue("Changé");
    void router.push("/");
    expect(await answerConfirm(false)).toContain("Quitter sans publier");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/admin/legal");
    void router.push("/");
    await answerConfirm(true);
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/"));
  });
});
