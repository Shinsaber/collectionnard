import { describe, expect, it } from "vitest";
import { depthReader, widestRoot } from "./graphDepths";

const links = [
  { from: "univers", to: "œuvre" },
  { from: "univers", to: "autre" },
  { from: "œuvre", to: "édition" },
  { from: "édition", to: "tome" },
  { from: "tome", to: "édition" }, // une boucle ne se parcourt qu'une fois
];

describe("graphDepths", () => {
  it("compte vers le bas ce qu'un nœud contient, vers le haut ce qui le contient", () => {
    expect(Object.fromEntries(depthReader(links)("œuvre"))).toEqual({
      œuvre: 0,
      édition: 1,
      tome: 2,
      univers: -1,
    });
    expect([...depthReader(links)("inconnu")]).toEqual([["inconnu", 0]]);
  });

  it("choisit le nœud d'où l'on en voit le plus, le premier à égalité", () => {
    expect(widestRoot(["œuvre", "univers", "autre"], links)).toBe("univers");
    expect(widestRoot(["b", "a"], [{ from: "a", to: "b" }])).toBe("b");
    expect(widestRoot(["seul"], links)).toBeUndefined();
  });
});
