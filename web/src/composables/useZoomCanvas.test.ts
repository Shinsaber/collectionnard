import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, h, ref } from "vue";
import { MAX_SCALE, MIN_SCALE, useZoomCanvas } from "./useZoomCanvas";

// jsdom ne met rien en page : une fenêtre de 400 × 300 et un dessin dont la boîte suit l'échelle et le défilement.
async function mountCanvas(width: number, height: number) {
  let canvas!: ReturnType<typeof useZoomCanvas>;
  const view = { width: 400, height: 300 };
  const w = mount(
    defineComponent({
      setup() {
        const viewport = ref<HTMLElement | null>(null);
        const content = ref<HTMLElement | null>(null);
        const measured = (el: unknown, box: () => DOMRect) => {
          if (el) (el as HTMLElement).getBoundingClientRect = box;
          return el as HTMLElement | null;
        };
        canvas = useZoomCanvas(
          viewport,
          content,
          () => ({ width, height }),
          () => ({ x: width / 2, y: height / 2 }),
        );
        return () =>
          h(
            "div",
            {
              ref: (el) => {
                viewport.value = measured(
                  el,
                  () => new DOMRect(0, 0, view.width, view.height),
                );
                if (!el) return;
                Object.defineProperty(el, "clientWidth", {
                  configurable: true,
                  value: view.width,
                });
                Object.defineProperty(el, "clientHeight", {
                  configurable: true,
                  value: view.height,
                });
              },
            },
            [
              h("p", {
                ref: (el) => {
                  content.value = measured(
                    el,
                    () =>
                      new DOMRect(
                        -viewport.value!.scrollLeft,
                        -viewport.value!.scrollTop,
                        width * canvas.scale.value,
                        height * canvas.scale.value,
                      ),
                  );
                },
              }),
              h("button"),
            ],
          );
      },
    }),
    { attachTo: document.body },
  );
  await flushPromises();
  return { w, canvas, el: w.element as HTMLElement };
}
const pointer = (type: string, x: number, y: number, over = {}) =>
  new PointerEvent(type, {
    clientX: x,
    clientY: y,
    pointerType: "mouse",
    button: 0,
    bubbles: true,
    ...over,
  });

describe("useZoomCanvas", () => {
  it("s'ouvre sur le point de départ, à une échelle lisible ; « tout voir » descend plus bas", async () => {
    const { w, canvas, el } = await mountCanvas(1000, 1000);
    expect(canvas.scale.value).toBe(0.8);
    expect([el.scrollLeft, el.scrollTop]).toEqual([200, 250]);
    await canvas.fit();
    expect(canvas.scale.value).toBe(0.3);
    await canvas.recenter();
    expect(canvas.scale.value).toBe(0.8);
    w.unmount();
  });

  it("n'agrandit pas un petit dessin, et borne le zoom", async () => {
    const { w, canvas } = await mountCanvas(200, 100);
    expect(canvas.scale.value).toBe(1);
    await canvas.zoomBy(10);
    expect(canvas.scale.value).toBe(MAX_SCALE);
    await canvas.zoomBy(0.01);
    expect(canvas.scale.value).toBe(MIN_SCALE);
    w.unmount();
  });

  it("Ctrl + molette agrandit sous le pointeur ; la molette seule reste au défilement", async () => {
    const { w, canvas, el } = await mountCanvas(1000, 1000);
    const plain = new WheelEvent("wheel", { deltaY: -100, cancelable: true });
    el.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(false);
    expect(canvas.scale.value).toBe(0.8);

    const at = () => (el.scrollLeft + 100) / canvas.scale.value;
    const before = at();
    const zoom = new WheelEvent("wheel", {
      deltaY: -100,
      ctrlKey: true,
      clientX: 100,
      clientY: 100,
      cancelable: true,
    });
    el.dispatchEvent(zoom);
    await flushPromises();
    expect(zoom.defaultPrevented).toBe(true);
    expect(canvas.scale.value).toBeGreaterThan(0.8);
    expect(at()).toBeCloseTo(before, 0);
    w.unmount();
  });

  it("se glisse à la souris, pas au doigt ni depuis un bouton", async () => {
    const { w, canvas, el } = await mountCanvas(1000, 1000);
    el.dispatchEvent(
      pointer("pointerdown", 100, 100, { pointerType: "touch" }),
    );
    expect(canvas.dragging.value).toBe(false);
    el.querySelector("button")!.dispatchEvent(pointer("pointerdown", 100, 100));
    expect(canvas.dragging.value).toBe(false);
    // Barre de défilement, hors de la zone utile.
    el.dispatchEvent(pointer("pointerdown", 405, 100));
    expect(canvas.dragging.value).toBe(false);
    el.dispatchEvent(pointer("pointermove", 90, 90));
    expect(el.scrollLeft).toBe(200);

    el.dispatchEvent(pointer("pointerdown", 100, 100));
    expect(canvas.dragging.value).toBe(true);
    el.dispatchEvent(pointer("pointermove", 70, 80));
    expect([el.scrollLeft, el.scrollTop]).toEqual([230, 270]);
    el.dispatchEvent(pointer("pointerup", 70, 80));
    expect(canvas.dragging.value).toBe(false);
    w.unmount();
  });
});
