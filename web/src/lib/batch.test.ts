import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import type {
  ExternalPlan,
  Item,
  ItemRelation,
  ItemType,
  RelationType,
} from "@/api/types";
import {
  candidatesOf,
  commonSchema,
  filledAttributes,
  importedCandidates,
  parseRanks,
  partRelationTypes,
  partsOf,
  rankText,
} from "./batch";
import type { Schema } from "./schema";

const volumeType = {
  id: "volume",
  attributes_schema: { type: "object", "x-label": "{title}" },
} as unknown as ItemType;
const contains = {
  id: "contains",
  source_item_type_ids: ["edition"],
  attributes_schema: { "x-completeness": true, "x-sort": ["number"] },
} as unknown as RelationType;
const credited = {
  id: "credited",
  source_item_type_ids: ["edition"],
  attributes_schema: {},
} as unknown as RelationType;

const item = (id: string, title: string) =>
  ({
    id,
    item_type_id: "volume",
    item_type: volumeType,
    attributes: { title },
  }) as unknown as Item;
const link = (
  source: string,
  target: Item,
  type: RelationType,
  attributes: Record<string, unknown> = {},
) =>
  ({
    source_item_id: source,
    target_item_id: target.id,
    target_item: target,
    relation_type_id: type.id,
    relation_type: type,
    attributes,
  }) as unknown as ItemRelation;

/** Rangs retenus par « text », parmi `ranks`. */
function kept(text: string, ranks: (number | null)[][]) {
  const test = parseRanks(text)!;
  return ranks
    .filter((rank) => test({ rank }))
    .map((rank) => rankText({ rank }));
}
const oneTo = (n: number) => Array.from({ length: n }, (_, i) => [i + 1]);

describe("parts d'un item", () => {
  it("retient les relations de composition sortantes, une fois chacune, avec leur rang", () => {
    const a = item("a", "Un");
    const parts = partsOf(
      [
        link("e", a, contains, { number: 1 }),
        link("e", a, contains, { number: 9 }),
        link("e", item("b", "Hors-série"), contains),
        link("e", item("p", "Autrice"), credited),
        link("autre", item("c", "Trois"), contains, { number: 3 }),
      ],
      "e",
      "fr",
    );
    expect(parts).toEqual([
      {
        id: "a",
        typeId: "volume",
        label: "Un",
        rank: [1],
        place: "contains/volume/1",
      },
      {
        id: "b",
        typeId: "volume",
        label: "Hors-série",
        rank: [null],
        place: "b",
      },
    ]);
    expect(parts.map(rankText)).toEqual(["1", ""]);
  });

  it("ne garde que les types de composition qui partent de ce type d'item", () => {
    expect(partRelationTypes([contains, credited], "edition")).toEqual([
      contains,
    ]);
    expect(partRelationTypes([contains], "film")).toEqual([]);
  });

  it("un item scanné deux fois n'est proposé qu'une fois", () => {
    const list = candidatesOf([item("a", "Un"), item("a", "Un")], "fr");
    expect(list).toEqual([
      { id: "a", typeId: "volume", label: "Un", rank: [] },
    ]);
  });
});

describe("items d'un import", () => {
  it("les nœuds sélectionnés et écrits, titre corrigé et rang compris", () => {
    const node = (key: string, title: string) => ({
      key,
      item_type_id: "volume",
      attributes: { title },
    });
    const plan = {
      nodes: [node("n1", "Un"), node("n2", "Deux"), node("n3", "Trois")],
      relations: [
        { relation_type_id: "credited", from: "n9", to: "n1", attributes: {} },
        {
          relation_type_id: "contains",
          from: "ed",
          to: "n1",
          attributes: { number: 1 },
        },
      ],
    } as unknown as ExternalPlan;
    const list = importedCandidates(
      plan,
      ["n1", "n2"],
      { n2: { title: "Deuxième" } },
      { n1: "i1", n2: "i2", n3: "i3" },
      { items: [volumeType], relations: [contains, credited] },
      "fr",
    );
    expect(list).toEqual([
      {
        id: "i1",
        typeId: "volume",
        label: "Un",
        rank: [1],
        place: "contains/volume/1",
      },
      { id: "i2", typeId: "volume", label: "Deuxième", rank: [], place: "i2" },
    ]);
  });
});

describe("parseRanks", () => {
  it("plages et numéros", () => {
    expect(kept("1-3, 5", oneTo(8))).toEqual(["1", "2", "3", "5"]);
    expect(kept(" 1 à 3 ; 5 7", oneTo(8))).toEqual(["1", "2", "3", "5", "7"]);
    expect(kept("2 – 3", oneTo(8))).toEqual(["2", "3"]);
    expect(kept("1 to 2", oneTo(8))).toEqual(["1", "2"]);
    expect(kept("3-1", oneTo(8))).toEqual(["1", "2", "3"]);
  });

  it("un rang à une clé est un nombre : le tome 12.5 est entre 12 et 13", () => {
    const ranks = [[12], [12.5], [13]];
    expect(kept("12-13", ranks)).toEqual(["12", "12.5", "13"]);
    expect(kept("12.5", ranks)).toEqual(["12.5"]);
    expect(kept("1.2.3", ranks)).toEqual([]);
  });

  it("plusieurs clés : tout un disque, ou une plage de pistes", () => {
    const tracks = [
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 1],
      [null, 4],
    ];
    expect(kept("1", tracks)).toEqual(["1.1", "1.2", "1.3"]);
    expect(kept("1.2-2.1", tracks)).toEqual(["1.2", "1.3", "2.1"]);
  });

  it("un item sans rang n'est jamais retenu ; un texte illisible rend null", () => {
    expect(kept("1-99", [[], [null]])).toEqual([]);
    for (const text of ["", "  ", "tome 3", "1-", "-4", "1--3"])
      expect(parseRanks(text), text).toBeNull();
  });
});

describe("attributs communs", () => {
  const ownership = fixtures.find((f) => f.name === "Ownership")!
    .schema as Schema;

  it("sans les photos, qui montrent un seul exemplaire", () => {
    const keys = Object.keys(commonSchema(ownership).properties as object);
    expect(keys).toContain("condition");
    expect(keys).not.toContain("photos");
    expect(commonSchema(undefined).properties).toEqual({});
  });

  it("en modification, rien n'est requis ni prérempli", () => {
    const schema = {
      type: "object",
      required: ["state"],
      anyOf: [{ required: ["state"] }],
      properties: { state: { type: "string", default: "good" } },
    } as Schema;
    expect(commonSchema(schema).required).toEqual(["state"]);
    expect(commonSchema(schema, true)).toEqual({
      type: "object",
      properties: { state: { type: "string" } },
    });
    expect(schema.required).toEqual(["state"]); // le schéma reçu reste intact
  });

  it("seuls les champs saisis sont écrits ; zéro et faux en sont", () => {
    expect(
      filledAttributes({
        a: "",
        b: null,
        c: undefined,
        d: [],
        e: { fr: "" },
        f: 0,
        g: false,
        h: { fr: "x" },
      }),
    ).toEqual({ f: 0, g: false, h: { fr: "x" } });
  });
});
