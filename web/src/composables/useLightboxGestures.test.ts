import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { Offset } from "@/lib/lightbox";
import { useLightboxGestures } from "./useLightboxGestures";

/** Scène de 200 × 200 px : les coordonnées des gestes partent de son centre, à (100, 100) dans la fenêtre. */
function setup(over: { zoom?: number; offset?: Offset; count?: number } = {}) {
  const stage = document.createElement("div");
  stage.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
  stage.setPointerCapture = vi.fn();
  const host = {
    stage: ref<HTMLElement | null>(stage),
    zoom: ref(over.zoom ?? 1),
    offset: ref<Offset>(over.offset ?? { x: 0, y: 0 }),
    swipeX: ref(0),
    gesturing: ref(false),
    count: () => over.count ?? 3,
    settle: vi.fn(),
    step: vi.fn(),
    toggleZoom: vi.fn(),
    close: vi.fn(),
  };
  const gestures = useLightboxGestures(host);
  const event = (x: number, y: number, id: number, more: object = {}) =>
    ({
      clientX: 100 + x,
      clientY: 100 + y,
      pointerId: id,
      pointerType: "touch",
      button: 0,
      ...more,
    }) as PointerEvent;
  return {
    host,
    capture: stage.setPointerCapture,
    down: (x: number, y: number, id = 1, more = {}) =>
      gestures.onDown(event(x, y, id, more)),
    move: (x: number, y: number, id = 1) => gestures.onMove(event(x, y, id)),
    up: (x: number, y: number, id = 1) => gestures.onUp(event(x, y, id)),
    click: () => gestures.onBackdropClick(),
  };
}

// Audit Q-059 : le module n'était couvert que par le montage de la visionneuse, sans aucun geste.
describe("useLightboxGestures", () => {
  let now = 1000;
  beforeEach(() => {
    now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  it("un doigt déplace l'image agrandie depuis sa place", () => {
    const g = setup({ zoom: 2, offset: { x: 10, y: 5 } });
    g.down(0, 0);
    expect(g.capture).toHaveBeenCalledWith(1);
    expect(g.host.gesturing.value).toBe(true);
    g.move(30, -20);
    expect(g.host.offset.value).toEqual({ x: 40, y: -15 });
    expect(g.host.settle).toHaveBeenCalled(); // jamais hors de l'écran
    g.up(30, -20);
    expect(g.host.gesturing.value).toBe(false);
    expect(g.host.step).not.toHaveBeenCalled();
    expect(g.host.toggleZoom).not.toHaveBeenCalled();
  });

  it("balayer vers la gauche montre l'image suivante, vers la droite la précédente", () => {
    const g = setup();
    g.down(50, 0);
    g.move(-40, 5);
    expect(g.host.swipeX.value).toBe(-90);
    g.up(-40, 5);
    expect(g.host.step).toHaveBeenLastCalledWith(1);
    expect(g.host.swipeX.value).toBe(0);
    g.down(-50, 0);
    g.move(40, 5);
    g.up(40, 5);
    expect(g.host.step).toHaveBeenLastCalledWith(-1);
    expect(g.host.step).toHaveBeenCalledTimes(2);
  });

  it("un balayage trop court, trop oblique ou sans autre image ne change rien", () => {
    const g = setup();
    g.down(0, 0);
    g.move(-40, 0);
    g.up(-40, 0);
    g.down(0, 0);
    g.move(-70, 0);
    g.move(-70, 65);
    g.up(-70, 65);
    expect(g.host.step).not.toHaveBeenCalled();
    expect(g.host.swipeX.value).toBe(0);

    const alone = setup({ count: 1 });
    alone.down(0, 0);
    alone.move(-90, 0);
    expect(alone.host.swipeX.value).toBe(0);
    alone.up(-90, 0);
    expect(alone.host.step).not.toHaveBeenCalled();
  });

  it("deux doigts pincent autour de leur centre, puis le doigt resté déplace sans à-coup", () => {
    const g = setup();
    g.down(-20, 0, 1);
    g.down(20, 0, 2);
    g.move(-40, 0, 1);
    g.move(40, 0, 2);
    expect(g.host.zoom.value).toBe(2); // écart doublé
    expect(g.host.offset.value.x).toBeCloseTo(0);
    // Le centre des doigts glisse : l'image le suit.
    g.move(-20, 10, 1);
    g.move(60, 10, 2);
    expect(g.host.zoom.value).toBe(2);
    expect(g.host.offset.value.x).toBeCloseTo(20);
    expect(g.host.offset.value.y).toBeCloseTo(10);

    g.up(60, 10, 2);
    expect(g.host.gesturing.value).toBe(true);
    expect(g.host.offset.value.x).toBeCloseTo(20);
    g.move(-15, 10, 1);
    expect(g.host.offset.value.x).toBeCloseTo(25);
    g.up(-15, 10, 1);
    expect(g.host.gesturing.value).toBe(false);
    // Ni balayage ni appui : le pincement ne se prend pas pour l'un d'eux.
    expect(g.host.step).not.toHaveBeenCalled();
    now += 50;
    g.down(-15, 10);
    g.up(-15, 10);
    expect(g.host.toggleZoom).not.toHaveBeenCalled();
  });

  it("deux appuis proches et rapides alternent ajusté / agrandi, au point touché", () => {
    const g = setup();
    const tap = (x: number, y: number) => {
      g.down(x, y);
      g.up(x, y);
    };
    tap(10, 10);
    now += 299;
    tap(15, 12);
    expect(g.host.toggleZoom).toHaveBeenCalledExactlyOnceWith({ x: 15, y: 12 });
    // Le troisième appui ouvre une nouvelle paire.
    now += 100;
    tap(15, 12);
    expect(g.host.toggleZoom).toHaveBeenCalledTimes(1);
    // Trop tard, puis trop loin.
    now += 300;
    tap(15, 12);
    now += 100;
    tap(50, 12);
    expect(g.host.toggleZoom).toHaveBeenCalledTimes(1);
  });

  it("ignore un autre bouton de la souris, et un pointeur qui n'a pas commencé ici", () => {
    const g = setup({ zoom: 2 });
    g.down(0, 0, 1, { pointerType: "mouse", button: 2 });
    expect(g.capture).not.toHaveBeenCalled();
    g.move(30, 0);
    g.up(30, 0);
    expect(g.host.offset.value).toEqual({ x: 0, y: 0 });
    expect(g.host.gesturing.value).toBe(false);
    g.down(0, 0, 1, { pointerType: "mouse", button: 0 });
    expect(g.host.gesturing.value).toBe(true);
  });

  it("un clic sur le fond ferme, sauf celui qui finit un glissement", () => {
    const g = setup({ zoom: 2 });
    g.down(0, 0);
    g.move(30, 0);
    g.up(30, 0);
    g.click();
    expect(g.host.close).not.toHaveBeenCalled();
    g.click();
    expect(g.host.close).toHaveBeenCalledTimes(1);
  });

  it("sans scène montée, un geste ne casse rien", () => {
    const g = setup();
    g.host.stage.value = null;
    g.down(10, 10);
    g.up(10, 10);
    expect(g.host.gesturing.value).toBe(false);
  });
});
