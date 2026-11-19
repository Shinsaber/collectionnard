import { describe, expect, it } from "vitest";
import { useImageVerdict } from "./useImageVerdict";

const poster = { name: "poster", ratio: "2/3", tolerance: 5 };

describe("useImageVerdict", () => {
  const { verdictOf } = useImageVerdict();

  it("ne dit rien d'une image conforme", () => {
    expect(verdictOf(poster, { width: 400, height: 600 })).toBeUndefined();
  });

  it("décrit un ratio hors tolérance, sans bloquer une catégorie souple", () => {
    expect(verdictOf(poster, { width: 600, height: 600 })).toEqual({
      details: "ratio 1 au lieu de 2/3 (écart 50 %, toléré 5 %)",
      block: false,
    });
  });

  it("joint les défauts et bloque une catégorie stricte", () => {
    const strict = { ...poster, strict: true, min_width: 800 };
    expect(verdictOf(strict, { width: 600, height: 600 })).toEqual({
      details:
        "ratio 1 au lieu de 2/3 (écart 50 %, toléré 5 %) ; 600 × 600 px, minimum 800 × – px",
      block: true,
    });
  });
});
