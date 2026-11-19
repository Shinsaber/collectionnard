import { describe, expect, it } from "vitest";
import { focusItem } from "./focus";

function list(n: number): HTMLElement[] {
  document.body.innerHTML = "";
  return Array.from({ length: n }, (_, i) => {
    const el = document.createElement("section");
    el.tabIndex = -1;
    el.id = `c${i}`;
    document.body.append(el);
    return el;
  });
}

describe("focusItem", () => {
  it("focalise l'élément qui prend la place du retiré, ou le dernier", () => {
    const items = list(3);
    expect(focusItem(items, 1)).toBe(items[1]);
    expect(document.activeElement).toBe(items[1]);
    expect(focusItem(items, 5)).toBe(items[2]);
  });

  it("liste vide : l'élément de repli, s'il y en a un", () => {
    list(0);
    const empty = document.createElement("p");
    empty.tabIndex = -1;
    document.body.append(empty);
    expect(focusItem([], 0, empty)).toBe(empty);
    expect(document.activeElement).toBe(empty);
    expect(focusItem([], 0)).toBeNull();
  });
});
