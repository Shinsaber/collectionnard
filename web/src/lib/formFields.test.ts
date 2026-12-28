import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import {
  formFields,
  isNumericPattern,
  isWideField,
  jsonExample,
  type SchemaField,
} from "./formFields";
import type { Schema } from "./schema";

const serie = fixtures.find((f) => f.name === "Series")!.schema as Schema;

describe("formFields", () => {
  it("lit chaque propriété dans l'ordre de x-order, avec son libellé et ses contraintes", () => {
    const fields = formFields(
      {
        type: "object",
        "x-order": ["b", "a"],
        required: ["a"],
        "x-labels": { fr: { a: "Ancien" } },
        properties: {
          a: { type: "integer", minimum: 1, maximum: 5 },
          b: { type: "string", format: "uri" },
          roles: { type: "array", items: { enum: ["writer", "artist"] } },
        },
      },
      "fr",
    );
    expect(fields.map((f) => [f.name, f.label, f.required])).toEqual([
      ["b", "B", false],
      ["a", "Ancien", true],
      ["roles", "Roles", false],
    ]);
    expect(fields[1]).toMatchObject({ minimum: 1, maximum: 5 });
    expect(fields[2]).toMatchObject({
      enum: ["writer", "artist"],
      multiple: true,
    });
  });

  it("sans propriétés, aucun champ", () => {
    expect(formFields({ type: "object" }, "fr")).toEqual([]);
    expect(formFields(undefined, "fr")).toEqual([]);
  });

  // Audit U-054 : les EAN et ISBN ouvraient le clavier alphabétique du téléphone.
  it("marque numériques les identifiants dont le motif n'accepte que des chiffres", () => {
    const byName = Object.fromEntries(
      formFields(
        fixtures.find((f) => f.name === "Volume")!.schema as Schema,
        "fr",
      ).map((f) => [f.name, f]),
    );
    expect(byName.isbn?.numeric).toBe(true);
    expect(byName.isbn?.items).toBeDefined();
    expect(byName.title?.numeric).toBe(false);
  });

  // Audit U-053 : un champ JSON se saisissait sans exemple.
  it("donne un exemple aux seuls champs saisis en JSON", () => {
    const byName = Object.fromEntries(
      formFields(serie, "fr").map((f) => [f.name, f]),
    );
    expect(byName.external_ids?.example).toBe(
      '{"bnf_ark":"…","imdb":"…","tvmaze":"…","wikidata":"…"}',
    );
    expect(byName.sources?.example).toMatch(/^\[\{.*"source":"wikidata"/);
    // Une liste de valeurs se saisit par étiquettes (version 1.0, lot 8b), une liste de choix par un sélecteur.
    expect(byName.countries).toMatchObject({
      items: { pattern: "^[A-Z]{2}$" },
      example: undefined,
    });
    expect(byName.genres?.items).toBeUndefined();
    expect(byName.images?.example).toBeUndefined();
    expect(byName.links?.example).toBeUndefined();
    expect(byName.description?.example).toBeUndefined();
    expect(byName.title?.example).toBeUndefined();
  });

  it("marque le texte d'un tiers (x-third-party, lot M6)", () => {
    const byName = Object.fromEntries(
      formFields(
        fixtures.find((f) => f.name === "Volume")!.schema as Schema,
        "fr",
      ).map((f) => [f.name, f]),
    );
    expect(byName.back_cover?.thirdParty).toBe(true);
    expect(byName.title?.thirdParty).toBe(false);
  });

  it("rappelle le champ du texte d'un éditeur aux autres textes multilingues (lot M6)", () => {
    const fieldsOf = (name: string) =>
      Object.fromEntries(
        formFields(
          fixtures.find((f) => f.name === name)!.schema as Schema,
          "fr",
        ).map((f) => [f.name, f]),
      );
    const volume = fieldsOf("Volume");
    expect(volume.title?.publisherField).toEqual({
      name: "back_cover",
      label: "Quatrième de couverture",
    });
    // Ni le champ lui-même, ni un texte simple.
    expect(volume.back_cover?.publisherField).toBeUndefined();
    expect(volume.isbn?.publisherField).toBeUndefined();
    // Un type sans texte d'un tiers ne rappelle rien.
    expect(fieldsOf("Series").description?.publisherField).toBeUndefined();
  });
});

describe("isWideField", () => {
  const field = (f: Partial<SchemaField>): SchemaField => ({
    name: "x",
    label: "X",
    type: "string",
    required: false,
    ...f,
  });
  it.each([
    [{ widget: "image-gallery", type: "object" }, true],
    [{ enum: ["a"] }, false],
    [{ enum: ["a"], multiple: true, type: "array" }, true],
    [{ type: "integer" }, false],
    [{ type: "integer", minimum: 0, maximum: 10 }, true],
    [{ type: "boolean" }, false],
    [{ type: "string" }, true],
    [{ type: "string", format: "date" }, false],
    [{ type: "object" }, true],
  ])("%o → %s", (f, wide) => {
    expect(isWideField(field(f as Partial<SchemaField>))).toBe(wide);
  });
});

describe("isNumericPattern", () => {
  it.each([
    ["^[0-9]{8,14}$", true],
    ["^97[89][0-9]{10}$", true],
    ["^[0-9]+$", true],
    ["^\\d{13}$", true],
    ["^(?:\\d{10}|\\d{13})$", true],
    ["^Q[1-9][0-9]*$", false],
    ["^tt[0-9]{7,9}$", false],
    ["^\\d{9}[\\dX]$", false],
    ["^[0-9a-f]{8}$", false],
    ["^[A-Z]{2}$", false],
    ["^$", false],
    ["", false],
    [undefined, false],
  ])("%s → %s", (pattern, numeric) => {
    expect(isNumericPattern(pattern)).toBe(numeric);
  });
});

describe("jsonExample", () => {
  it.each<[Schema, string | undefined]>([
    [
      {
        type: "object",
        properties: {
          n: { type: "integer", minimum: 3 },
          ok: { type: "boolean" },
          at: { type: "string", format: "date" },
          url: { type: "string", format: "uri" },
          kind: { type: "string", enum: ["a", "b"] },
        },
      },
      '{"at":"2026-01-31","kind":"a","n":3,"ok":false,"url":"https://…"}',
    ],
    [
      {
        type: "array",
        items: { type: "object", properties: { x: { type: "number" } } },
      },
      '[{"x":0}]',
    ],
    [
      { type: "object", properties: { deep: { type: "object" } } },
      '{"deep":{}}',
    ],
    [{ type: "object" }, undefined],
    [{ type: "array" }, undefined],
    [{ type: "string" }, '"…"'],
    [{}, undefined],
  ])("%o → %s", (prop, example) => {
    expect(jsonExample(prop)).toBe(example);
  });
});
