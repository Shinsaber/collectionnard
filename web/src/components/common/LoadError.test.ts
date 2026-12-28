import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { expectAccessible } from "../../../tests/a11y";
import LoadError from "./LoadError.vue";

vi.mock("@/api/client", () => ({
  extractApiError: (e: { code?: string; message?: string }) => ({
    code: e.code,
    message: e.message ?? "",
  }),
}));

function mountError(props: Record<string, unknown>) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  return mount(LoadError, {
    props: props as never,
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
}

describe("LoadError", () => {
  // Audit U-027 : un échec de chargement se confondait avec un état vide ou « introuvable ».
  it("dit l'échec avec le message de l'API, et « Réessayer » le relance", async () => {
    const w = mountError({ error: { message: "Serveur injoignable" } });
    const alert = w.get('[data-test="load-error"]');
    expect(alert.attributes("role")).toBe("alert");
    expect(alert.text()).toContain("Chargement impossible");
    expect(alert.text()).toContain("Serveur injoignable");
    await w.get('[data-test="load-retry"]').trigger("click");
    expect(w.emitted("retry")).toHaveLength(1);
    await expectAccessible(w, "LoadError");
    w.unmount();
  });

  it("un 404 reste « introuvable », sans rien à réessayer, avec son lien de retour", () => {
    const w = mountError({
      error: { code: "not_found", message: "resource not found" },
      notFoundText: "Collection introuvable",
      back: { to: "/collections", label: "Mes collections" },
    });
    expect(w.text()).toContain("Collection introuvable");
    expect(w.text()).not.toContain("resource not found");
    expect(w.find('[data-test="load-retry"]').exists()).toBe(false);
    expect(w.get("a").attributes("href")).toBe("/collections");
    w.unmount();
  });

  it("un 404 sans texte propre dit « Introuvable »", () => {
    const w = mountError({ error: { code: "not_found" } });
    expect(w.text()).toContain("Introuvable");
    w.unmount();
  });

  it("dans une carte ou un dialogue (« inset »), n'ajoute ni fond ni ombre", () => {
    const w = mountError({ error: {}, inset: true });
    expect(w.classes()).not.toContain("bg-surface");
    expect(w.classes()).not.toContain("shadow-card");
    w.unmount();
  });
});
