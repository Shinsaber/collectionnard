import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import SliderField from "./SliderField.vue";

function mountSlider(props: Record<string, unknown> = {}) {
  return mount(SliderField, {
    props: {
      id: "f",
      name: "progress",
      label: "Avancement",
      min: 0,
      max: 10,
      integer: true,
      clearable: true,
      ...props,
    },
    global: { plugins: [ElementPlus] },
  });
}

describe("SliderField", () => {
  it("sans valeur : « — », rien à effacer, et la borne basse se choisit", async () => {
    const w = mountSlider();
    expect(w.get("output").text()).toBe("—");
    expect(w.find('[data-test="clear-progress"]').exists()).toBe(false);
    expect(w.get('[role="slider"]').attributes("aria-valuetext")).toBe(
      "Non renseigné",
    );
    await w.get('[role="slider"]').trigger("keydown.home");
    await nextTick();
    expect(w.emitted("update:modelValue")).toContainEqual([0]);
  });

  it("montre la valeur et l'efface, sauf un champ requis", async () => {
    const w = mountSlider({ modelValue: 4 });
    expect(w.get("output").text()).toBe("4");
    await w.get('[data-test="clear-progress"]').trigger("click");
    expect(w.emitted("update:modelValue")?.slice(-1)[0]).toEqual([undefined]);
    await w.setProps({ clearable: false });
    expect(w.find('[data-test="clear-progress"]').exists()).toBe(false);
  });
});
