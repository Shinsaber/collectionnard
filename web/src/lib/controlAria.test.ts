import { describe, expect, it } from "vitest";
import { setControlAria } from "./controlAria";

describe("setControlAria", () => {
  it("pose les attributs sur le contrôle intérieur, pas sur la racine", () => {
    const root = document.createElement("div");
    root.innerHTML = '<input type="file"><span><input id="c"></span>';
    setControlAria(root, { value: { "aria-invalid": "true" } });
    expect(root.hasAttribute("aria-invalid")).toBe(false);
    expect(root.querySelector("#c")!.getAttribute("aria-invalid")).toBe("true");
    expect(
      root.querySelector('[type="file"]')!.hasAttribute("aria-invalid"),
    ).toBe(false);
  });

  it("vise l'élément lui-même quand c'est le contrôle, et retire une valeur absente", () => {
    const area = document.createElement("textarea");
    setControlAria(area, { value: { "aria-describedby": "e" } });
    expect(area.getAttribute("aria-describedby")).toBe("e");
    setControlAria(area, { value: { "aria-describedby": undefined } });
    expect(area.hasAttribute("aria-describedby")).toBe(false);
  });

  it("sans contrôle, ne fait rien", () => {
    const empty = document.createElement("div");
    expect(() =>
      setControlAria(empty, { value: { "aria-invalid": "true" } }),
    ).not.toThrow();
  });
});
