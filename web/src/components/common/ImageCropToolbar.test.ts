import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import ImageCropToolbar from "./ImageCropToolbar.vue";

function mountToolbar(ready = true) {
  return mount(ImageCropToolbar, {
    props: { ready, hint: "Cadre au format 2/3" },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}
const button = (w: ReturnType<typeof mountToolbar>, label: string) =>
  w.get(`button[aria-label="${label}"]`);

describe("ImageCropToolbar", () => {
  it("émet rotation, ajustement, zoom et déplacement du cadre", async () => {
    const w = mountToolbar();
    expect(w.text()).toContain("Cadre au format 2/3");
    await button(w, "Pivoter d'un quart de tour vers la droite").trigger(
      "click",
    );
    await w
      .findAll("button")
      .find((b) => b.text() === "Ajuster")!
      .trigger("click");
    await button(w, "Réduire le cadre").trigger("click");
    await button(w, "Déplacer le cadre vers le bas").trigger("click");
    expect(w.emitted("rotate")).toEqual([[90]]);
    expect(w.emitted("fit")).toHaveLength(1);
    expect(w.emitted("zoom")).toEqual([[-0.1]]);
    expect(w.emitted("move")).toEqual([[0, 10]]);
    await expectAccessible(w, "ImageCropToolbar");
    w.unmount();
  });

  it("reste inactif tant que l'image n'est pas prête", () => {
    const w = mountToolbar(false);
    expect(
      w.findAll("button").every((b) => b.attributes("disabled") !== undefined),
    ).toBe(true);
    w.unmount();
  });
});
