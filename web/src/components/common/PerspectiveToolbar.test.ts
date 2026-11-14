import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import PerspectiveToolbar from "./PerspectiveToolbar.vue";

function mountToolbar(props: {
  busy: boolean;
  hasImage: boolean;
  hasSize: boolean;
}) {
  return mount(PerspectiveToolbar, {
    props,
    global: { plugins: [ElementPlus] },
  });
}
type Toolbar = ReturnType<typeof mountToolbar>;

const rotateLeft = (w: Toolbar) =>
  w.find('[data-test="perspective-rotate-left"]');
const rotateRight = (w: Toolbar) =>
  w.find('[data-test="perspective-rotate-right"]');
const detect = (w: Toolbar) =>
  w.find('button[aria-label="Détecter les bords"]');
const whole = (w: Toolbar) =>
  w.findAll("button").find((b) => b.text() === "Image entière")!;
const disabled = (b: { attributes: (k: string) => string | undefined }) =>
  b.attributes("disabled") !== undefined;

describe("PerspectiveToolbar", () => {
  it("émet la rotation dans chaque sens, la détection et l'image entière", async () => {
    const w = mountToolbar({ busy: false, hasImage: true, hasSize: true });
    await rotateLeft(w).trigger("click");
    await rotateRight(w).trigger("click");
    await detect(w).trigger("click");
    await whole(w).trigger("click");
    expect(w.emitted("rotate")).toEqual([[-1], [1]]);
    expect(w.emitted("detect")).toHaveLength(1);
    expect(w.emitted("reset")).toHaveLength(1);
  });

  it("sans image décodée, seule l'image entière reste possible", async () => {
    const w = mountToolbar({ busy: false, hasImage: false, hasSize: true });
    expect(disabled(rotateLeft(w))).toBe(true);
    expect(disabled(rotateRight(w))).toBe(true);
    expect(disabled(detect(w))).toBe(true);
    expect(disabled(whole(w))).toBe(false);
    await rotateLeft(w).trigger("click");
    await detect(w).trigger("click");
    expect(w.emitted("rotate")).toBeUndefined();
    expect(w.emitted("detect")).toBeUndefined();
  });

  it("sans dimensions connues, l'image entière est grisée", () => {
    const w = mountToolbar({ busy: false, hasImage: false, hasSize: false });
    expect(disabled(whole(w))).toBe(true);
  });

  it("grise tous les outils pendant un calcul", async () => {
    const w = mountToolbar({ busy: true, hasImage: true, hasSize: true });
    for (const b of [rotateLeft(w), rotateRight(w), detect(w), whole(w)])
      expect(disabled(b)).toBe(true);
    await whole(w).trigger("click");
    expect(w.emitted("reset")).toBeUndefined();
  });
});
