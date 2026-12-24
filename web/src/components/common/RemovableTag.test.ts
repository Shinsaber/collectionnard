import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import RemovableTag from "./RemovableTag.vue";

describe("RemovableTag", () => {
  // Audit U-062 : le bouton s'appelait « Fermer le tag », quel que soit le choix retiré.
  it("son bouton dit ce qu'il retire, et l'émet", async () => {
    const w = mount(RemovableTag, {
      props: { removeLabel: "Retirer Dragon Ball" },
      slots: { default: "Dragon Ball · Glénat" },
      attachTo: document.body,
    });
    expect(w.text()).toBe("Dragon Ball · Glénat");
    await expectAccessible(w, "RemovableTag");
    await w.get('button[aria-label="Retirer Dragon Ball"]').trigger("click");
    expect(w.emitted("remove")).toHaveLength(1);
  });
});
