import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it, vi } from "vitest";
import CollectionMoreMenu from "./CollectionMoreMenu.vue";

vi.mock("@/api/client", () => ({ extractApiError: () => ({ message: "" }) }));

describe("CollectionMoreMenu", () => {
  // Audit U-048 : le bouton « Plus » s'appelait « Autres actions sur la collection » ; la commande vocale
  // « clique sur Plus » échouait (WCAG 2.5.3, le nom commence par le texte visible).
  it("porte un nom qui commence par son texte visible", () => {
    const w = mount(CollectionMoreMenu, {
      props: { exportRun: vi.fn() },
      global: { plugins: [ElementPlus] },
    });
    const button = w.get('[data-test="collection-more"]');
    expect(button.text()).toContain("Plus");
    expect(button.attributes("aria-label")).toBe(
      "Plus d'actions sur la collection",
    );
  });
});
