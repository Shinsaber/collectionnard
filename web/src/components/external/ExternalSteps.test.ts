import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { expectAccessible } from "../../../tests/a11y";
import ExternalSteps from "./ExternalSteps.vue";

describe("ExternalSteps", () => {
  it("dit l'étape, y place le focus à chaque changement, et finit tout au vert", async () => {
    const w = mount(ExternalSteps, {
      props: { step: 0 },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    const title = w.get("h2");
    expect(title.text()).toBe("Étape 1 / 4 · Recherche");
    expect(document.activeElement).not.toBe(title.element);
    await w.setProps({ step: 3 });
    await nextTick();
    expect(title.text()).toBe("Étape 4 / 4 · Terminé");
    expect(document.activeElement).toBe(title.element);
    expect(w.findAll(".el-step__head.is-success")).toHaveLength(4);
    await expectAccessible(w, "Étapes de l'import");
    w.unmount();
  });
});
