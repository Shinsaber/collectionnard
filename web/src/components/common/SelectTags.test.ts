import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import DynamicForm from "./DynamicForm.vue";
import SelectTags from "./SelectTags.vue";

// Version 1.0, lot 8c : retirer un choix d'une sélection multiple, par un bouton qui le nomme.
describe("SelectTags", () => {
  it.each([
    [
      "un enum",
      { items: { type: "string", enum: ["a", "b"] }, "x-enum-labels": { fr: { a: "Auteur", b: "Encreur" } } }, // prettier-ignore
      ["a", "b"],
      "Encreur",
    ],
    ["des langues", { items: { type: "string" }, "x-widget": "language" }, ["fr", "en"], "Anglais"], // prettier-ignore
  ])("nomme et retire un choix : %s", async (_nom, prop, value, label) => {
    const w = mount(DynamicForm, {
      props: {
        schema: { properties: { k: { type: "array", ...prop } } },
        modelValue: { k: value },
      },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    await flushPromises();
    expect(w.findComponent(SelectTags).text()).toContain(label);
    await w.get(`[aria-label="Retirer ${label}"]`).trigger("click");
    expect(w.emitted("update:modelValue")!.slice(-1)[0]).toEqual([
      { k: [value[0]] },
    ]);
    w.unmount();
  });
});
