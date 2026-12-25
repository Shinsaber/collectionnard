import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import {
  activeAttrCount,
  filterFields,
  fromQuery,
  isPlainList,
  sortFields,
  toParams,
  toQuery,
} from "./itemSearch";
import type { Schema } from "./schema";

const schemaOf = (name: string) =>
  fixtures.find((f) => f.name === name)!.schema as Schema;

describe("champs filtrables et triables", () => {
  it("dérive les contrôles du schéma, dans l'ordre x-order, sans la galerie", () => {
    expect(filterFields(schemaOf("Series"))).toEqual([
      { key: "title", control: "i18nText" },
      { key: "description", control: "i18nText" },
      {
        key: "start_year",
        control: "numberRange",
        integer: true,
        minimum: 1900,
        maximum: undefined,
      },
      {
        key: "end_year",
        control: "numberRange",
        integer: true,
        minimum: 1900,
        maximum: undefined,
      },
      {
        key: "status",
        control: "enum",
        options: ["ongoing", "completed", "on_hold", "cancelled"],
      },
      { key: "original_title", control: "text" },
      { key: "original_language", control: "language" },
      {
        key: "genres",
        control: "enum",
        options: expect.arrayContaining(["drama", "sitcom"]) as string[],
      },
      {
        key: "season_count",
        control: "numberRange",
        integer: true,
        minimum: 1,
        maximum: undefined,
      },
      {
        key: "episode_count",
        control: "numberRange",
        integer: true,
        minimum: 1,
        maximum: undefined,
      },
    ]);
    expect(filterFields(schemaOf("Broadcaster"))).toContainEqual({
      key: "kind",
      control: "enum",
      options: ["tv", "cable", "streaming", "web"],
    });
  });

  it("gère dates, booléens et tableaux d'enum", () => {
    const fields = filterFields({
      type: "object",
      properties: {
        aired: { type: "string", format: "date" },
        owned: { type: "boolean" },
        genres: { type: "array", items: { type: "string", enum: ["a", "b"] } },
        free: { type: "array", items: { type: "string" } },
      },
    });
    // Sans x-order : ordre alphabétique, comme le Go (audit C-022).
    expect(fields.map((f) => [f.key, f.control])).toEqual([
      ["aired", "dateRange"],
      ["genres", "enum"],
      ["owned", "boolean"],
    ]);
  });

  it("ne propose au tri que les scalaires", () => {
    expect(sortFields(schemaOf("Series"))).toEqual([
      { key: "title", numeric: false },
      { key: "start_year", numeric: true },
      { key: "end_year", numeric: true },
      { key: "status", numeric: false },
      { key: "original_title", numeric: false },
      { key: "original_language", numeric: false },
      { key: "season_count", numeric: true },
      { key: "episode_count", numeric: true },
    ]);
  });
});

describe("état ↔ query", () => {
  it("aller-retour, valeurs vides omises, filtres répétés", () => {
    const query = toQuery({
      item_type_id: "b1",
      search: "  breaking ",
      tag: "",
      sort: "-attr.start_year",
      page: 2,
      attrs: {
        "attr.type": ["tv", "cable"],
        "attr.start_year.gte": ["2008"],
        "attr.end_year.lte": [""],
      },
    });
    expect(query).toEqual({
      item_type_id: "b1",
      search: "breaking",
      sort: "-attr.start_year",
      page: "2",
      "attr.type": ["tv", "cable"],
      "attr.start_year.gte": "2008",
    });
    const back = fromQuery(query);
    expect(back).toEqual({
      item_type_id: "b1",
      search: "breaking",
      tag: undefined,
      sort: "-attr.start_year",
      related_to: undefined,
      relation_type_id: undefined,
      page: 2,
      attrs: { "attr.type": ["tv", "cable"], "attr.start_year.gte": ["2008"] },
    });
    expect(activeAttrCount(back)).toBe(2);
  });

  it("masque des types dans la seule liste sans recherche ni filtre", () => {
    expect(toParams({ attrs: {}, page: 3, sort: "created_at" })).toEqual({
      sort: "created_at",
      listed: "true",
    });
    const shown = fromQuery({ all: "1" });
    expect(toQuery(shown)).toEqual({ all: "1" });
    expect(toParams(shown)).toEqual({});
    for (const s of [
      { search: "ozymandias" },
      { item_type_id: "b1" },
      { tag: "drame" },
      { related_to: "e1" },
    ]) {
      expect(isPlainList({ attrs: {}, ...s })).toBe(false);
      expect(toParams({ attrs: {}, ...s })).toEqual(s);
    }
  });

  it("ignore une page invalide et les paramètres inconnus", () => {
    const s = fromQuery({ page: "abc", foo: "bar", "attr.x": null });
    expect(s.page).toBeUndefined();
    expect(s.attrs).toEqual({});
  });
});
