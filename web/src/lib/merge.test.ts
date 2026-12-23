import { describe, expect, it } from "vitest";
import type { ItemMergeReport } from "@/api/types";
import { conflictText, mergedAttributes } from "./merge";

const schema = {
  type: "object",
  properties: {
    title: { type: "object", "x-widget": "i18n-text" },
    ids: { type: "object", "x-labels": { fr: { bnf: "Notice BnF" } } },
    year: { type: "integer" },
  },
};

describe("conflictText", () => {
  it("montre une valeur simple telle que la fiche la montre", () => {
    expect(conflictText(schema, "year", 1984, 1985, "fr")).toBe("1984");
  });
  it("ne montre d'un texte par langue que les langues en désaccord", () => {
    const [a, b] = [
      { fr: "Akira", en: "Akira 1", de: "A", it: "" },
      { fr: "Akira", en: "Akira I", it: "Akira" },
    ];
    expect(conflictText(schema, "title", a, b, "fr")).toBe("EN : Akira 1");
    expect(conflictText(schema, "title", b, a, "fr")).toBe("EN : Akira I");
  });
  it("nomme les clés d'un objet par leur libellé", () => {
    expect(
      conflictText(
        schema,
        "ids",
        { bnf: "1", other_id: "x" },
        { bnf: "2", other_id: "y" },
        "fr",
      ),
    ).toBe("Notice BnF : 1 · Other Id : x");
  });
});

describe("mergedAttributes", () => {
  const report = {
    attributes: { title: { fr: "A", en: "B" }, year: 1984 },
  } as unknown as ItemMergeReport;
  const retired = { title: { fr: "C", de: "" }, year: 1985 };

  it("laisse le serveur calculer sans choix", () => {
    expect(mergedAttributes(report, retired, [])).toBeUndefined();
  });
  it("prend les valeurs choisies, sans perdre les autres langues", () => {
    expect(mergedAttributes(report, retired, ["title", "year"])).toEqual({
      title: { fr: "C", en: "B" },
      year: 1985,
    });
    expect(report.attributes.year).toBe(1984);
  });
});
