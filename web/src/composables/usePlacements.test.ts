import { describe, expect, it } from "vitest";
import { usePlacements } from "./usePlacements";

const ROUGE = "bnf:cb43537633p";

describe("usePlacements", () => {
  it("n'envoie que les choix faits", () => {
    const p = usePlacements();
    expect(p.request()).toEqual({});
    p.place(ROUGE, { item_id: "i1" });
    p.place(null, {});
    expect(p.request()).toEqual({
      placements: { [ROUGE]: { item_id: "i1" } },
      universe: {},
    });
    p.reset();
    expect(p.request()).toEqual({});
  });

  it("annule le dernier choix seulement", () => {
    const p = usePlacements();
    p.place(ROUGE, { item_id: "i1" });
    p.place(ROUGE, { item_id: "i2" })();
    expect(p.request()).toEqual({ placements: { [ROUGE]: { item_id: "i1" } } });
  });

  it("oublie le choix d'une édition retirée de la sélection", () => {
    const p = usePlacements();
    p.place(ROUGE, {});
    p.place("bnf:cb41332250b", {});
    p.keepFor(["ark:/12148/cb43537633p"]);
    expect(p.request()).toEqual({ placements: { [ROUGE]: {} } });
  });
});
