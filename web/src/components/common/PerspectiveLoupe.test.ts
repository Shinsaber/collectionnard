import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PerspectiveLoupe from "./PerspectiveLoupe.vue";

const loupe = {
  viewBox: "10 20 30 30",
  x: 25,
  y: 35,
  arm: 4,
  stroke: 0.5,
  right: false,
};

function mountLoupe(right = false) {
  return mount(PerspectiveLoupe, {
    props: {
      loupe: { ...loupe, right },
      href: "blob:photo",
      size: { width: 400, height: 600 },
      points: "0,0 400,0 400,600 0,600",
    },
  });
}

describe("PerspectiveLoupe", () => {
  it("montre la fenêtre autour du coin, sa croisée et le contour, hors de l'arbre d'accessibilité", () => {
    const w = mountLoupe();
    expect(w.get("svg").attributes("viewBox")).toBe("10 20 30 30");
    expect(w.get("svg").attributes("aria-hidden")).toBe("true");
    expect(w.get("svg").classes()).toContain("left-2");
    expect(w.get("image").attributes("href")).toBe("blob:photo");
    expect(w.get("polygon").attributes("points")).toBe(
      "0,0 400,0 400,600 0,600",
    );
    const [h, v] = w.findAll("line");
    expect([h!.attributes("x1"), h!.attributes("x2")]).toEqual(["21", "29"]);
    expect([v!.attributes("y1"), v!.attributes("y2")]).toEqual(["31", "39"]);
  });

  it("passe à droite quand le coin est en haut à gauche", () => {
    expect(mountLoupe(true).get("svg").classes()).toContain("right-2");
  });
});
