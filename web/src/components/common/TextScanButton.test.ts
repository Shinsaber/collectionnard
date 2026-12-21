import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { expectAccessible } from "../../../tests/a11y";
import TextScanButton from "./TextScanButton.vue";

// Lot M6 : le dialogue (moteur de lecture, caméra, recadrage) a son propre test ; ici, un faux qui expose ses props.
vi.mock("./TextScanDialog.vue", () => ({
  __esModule: true, // defineAsyncComponent prend alors `default`
  default: defineComponent({
    name: "TextScanDialog",
    props: {
      visible: { type: Boolean, default: false },
      label: { type: String, default: "" },
      lang: { type: String, default: "" },
      current: { type: String, default: undefined },
      publisherField: { type: String, default: undefined },
    },
    emits: ["insert", "to-publisher", "update:visible"],
    template: '<div data-test="text-scan-dialog" />',
  }),
}));

enableAutoUnmount(afterEach);

function mountButton(props: Record<string, unknown> = {}) {
  return mount(TextScanButton, {
    props: { label: "Synopsis", lang: "en", ...props },
    attachTo: document.body,
    global: { plugins: [ElementPlus] },
  });
}

describe("TextScanButton", () => {
  it("nomme le champ et la langue lus, sans charger le dialogue", async () => {
    const w = mountButton();
    const button = w.find('[data-test="text-scan-button"]');
    expect(button.text()).toBe("Lire un texte");
    expect(button.attributes("aria-label")).toBe(
      "Lire un texte : Synopsis (EN)",
    );
    expect(w.findComponent({ name: "TextScanDialog" }).exists()).toBe(false);
    await expectAccessible(w, "TextScanButton");
  });

  it("ouvre le dialogue au clic et relaie le texte relu", async () => {
    const w = mountButton({
      current: "Début.",
      publisherField: "Texte au dos",
    });
    await w.find('[data-test="text-scan-button"]').trigger("click");
    await flushPromises();
    const dialog = w.findComponent({ name: "TextScanDialog" });
    expect(dialog.props()).toMatchObject({
      visible: true,
      label: "Synopsis",
      lang: "en",
      current: "Début.",
      publisherField: "Texte au dos",
    });
    dialog.vm.$emit("insert", "Lu.", "append");
    dialog.vm.$emit("to-publisher", "Texte de l'éditeur");
    expect(w.emitted("insert")).toEqual([["Lu.", "append"]]);
    expect(w.emitted("to-publisher")).toEqual([["Texte de l'éditeur"]]);

    dialog.vm.$emit("update:visible", false);
    await flushPromises();
    expect(dialog.props("visible")).toBe(false);
    await w.find('[data-test="text-scan-button"]').trigger("click");
    expect(dialog.props("visible")).toBe(true);
  });
});
