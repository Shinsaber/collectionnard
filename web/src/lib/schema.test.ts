import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import shared from "../../tests/fixtures/label-cases.json";
import {
  categoryLabel,
  checkImage,
  defaultImage,
  galleryUrls,
  displayValue,
  enumLabel,
  fieldLabel,
  fieldValue,
  i18nText,
  imageCategories,
  isImageGallery,
  isThirdParty,
  isLinks,
  itemLabel,
  nextRank,
  linkText,
  linksOf,
  linksProperty,
  orderedKeys,
  parseRatio,
  renderLabel,
  safeURL,
  isUnlisted,
  requiredOneOf,
  sortKeys,
  sortRank,
  thirdPartyKeys,
  compareRank,
  typeDescription,
  typeTitle,
  type Lang,
  type Schema,
} from "./schema";

const series = fixtures.find((f) => f.name === "Series")!.schema as Schema;
const numbered: Schema = { "x-label": "{number}. {title}" };

describe("renderLabel / itemLabel", () => {
  it("applique le gabarit x-label", () => {
    expect(renderLabel(numbered, { number: 1, title: "Pilot" })).toBe(
      "1. Pilot",
    );
    expect(
      renderLabel(
        { "x-label": "{last_name} {first_name}" },
        { first_name: "Akira", last_name: "Toriyama" },
      ),
    ).toBe("Toriyama Akira");
  });
  it("réduit les espaces quand un placeholder manque", () => {
    expect(renderLabel(numbered, { title: "Pilot" })).toBe(". Pilot");
  });
  it("choisit la langue d'un objet i18n", () => {
    const schema = { "x-label": "{title}" };
    expect(
      renderLabel(schema, { title: { fr: "Le Pilote", en: "Pilot" } }, "en"),
    ).toBe("Pilot");
    expect(renderLabel(schema, { title: { fr: "Le Pilote" } }, "en")).toBe(
      "Le Pilote",
    );
  });
  it("retombe sur les clés usuelles sans x-label", () => {
    expect(renderLabel({ type: "object" }, { name: "AMC" })).toBe("AMC");
    expect(renderLabel(undefined, { titre: "Breaking Bad" })).toBe(
      "Breaking Bad",
    );
    expect(renderLabel({}, { foo: "bar" })).toBe("");
  });
  it("itemLabel retombe sur l'id", () => {
    expect(
      itemLabel({ id: "abcdef12-0000", attributes: {}, item_type: null }),
    ).toBe("abcdef12");
    expect(itemLabel(null)).toBe("?");
    expect(
      itemLabel({
        id: "x",
        attributes: { title: "Breaking Bad" },
        item_type: { attributes_schema: series },
      }),
    ).toBe("Breaking Bad");
  });
});

describe("fieldLabel / displayValue / orderedKeys", () => {
  it("lit x-labels dans la langue demandée avec repli", () => {
    expect(fieldLabel(series, "start_year", "fr")).toBe("Année de début");
    expect(fieldLabel(series, "start_year", "en")).toBe("Start Year");
    expect(fieldLabel({ "x-labels": { en: { a: "A!" } } }, "a", "fr")).toBe(
      "A!",
    );
    expect(fieldLabel(series, "unknown_key")).toBe("unknown_key");
    expect(fieldLabel(series, "unknown_key", "fr", "pretty")).toBe(
      "Unknown Key",
    );
  });
  it("displayValue gère i18n, tableaux et scalaires", () => {
    expect(displayValue({ fr: "Bonjour", en: "Hello" }, "en")).toBe("Hello");
    expect(displayValue({ en: "Hello" }, "fr")).toBe("Hello");
    expect(displayValue(["a", "b"])).toBe("a, b");
    expect(displayValue(12.5)).toBe("12.5");
    expect(displayValue(null)).toBe("");
  });
  it("orderedKeys suit x-order puis le schéma puis les données", () => {
    expect(
      orderedKeys(series, { end_year: 2013, extra: 1, title: "BB" }),
    ).toEqual([
      "title",
      "description",
      "start_year",
      "end_year",
      "status",
      "original_title",
      "countries",
      "original_language",
      "genres",
      "season_count",
      "episode_count",
      "images",
      "links",
      "external_ids",
      "sources",
      "extra",
    ]);
    expect(
      orderedKeys({
        "x-order": ["b", "a"],
        properties: { a: {}, b: {}, c: {} },
      }),
    ).toEqual(["b", "a", "c"]);
  });
});

describe("galeries", () => {
  it("lit les contrôles d'une catégorie et ignore les valeurs mal typées", () => {
    const schema = {
      properties: {
        g: {
          "x-image-categories": {
            cover: {
              ratio: "2/3",
              tolerance: 10,
              strict: true,
              min_width: 300,
            },
            back: { ratio: "2/3", tolerance: "10", strict: "yes" },
          },
        },
      },
    } as Schema;
    expect(imageCategories(schema, "g")).toEqual([
      {
        name: "cover",
        ratio: "2/3",
        tolerance: 10,
        strict: true,
        min_width: 300,
      },
      { name: "back", ratio: "2/3" },
    ]);
  });

  // Audit C-021 : libellé facultatif par langue, repli sur la clé.
  it("lit le libellé d'une catégorie et retombe sur sa clé", () => {
    const [back, spine] = imageCategories(
      {
        properties: {
          g: {
            "x-image-categories": {
              back: { label: { fr: "Dos", en: "Back" }, ratio: "2/3" },
              spine: { label: { fr: "", en: 3 }, ratio: "1/6" },
            },
          },
        },
      } as Schema,
      "g",
    );
    expect(back).toEqual({
      name: "back",
      ratio: "2/3",
      label: { fr: "Dos", en: "Back" },
    });
    expect(categoryLabel(back!, "fr")).toBe("Dos");
    expect(categoryLabel(back!, "en")).toBe("Back");
    expect(spine!.label).toBeUndefined();
    expect(categoryLabel(spine!, "fr")).toBe("spine");
  });

  it("contrôle ratio et taille minimale d'une image", () => {
    expect(parseRatio("2/3")).toBeCloseTo(0.667, 3);
    expect(parseRatio("16 / 9")).toBeCloseTo(1.778, 3);
    expect(parseRatio("1.5")).toBe(1.5);
    expect(parseRatio("abc")).toBeNaN();

    const cover = { name: "cover", ratio: "2/3", tolerance: 10 };
    // 700 × 963 : ratio 0,727, écart 9 % → toléré à 10 %, refusé à 5 %.
    expect(checkImage(cover, 700, 963)).toEqual({ issues: [], block: false });
    const off = checkImage({ ...cover, tolerance: 5 }, 700, 963);
    expect(off.block).toBe(false);
    expect(off.issues).toMatchObject([{ kind: "ratio", expected: "2/3" }]);
    // Sans tolérance, le ratio n'est pas contrôlé.
    expect(checkImage({ name: "c", ratio: "2/3" }, 1000, 100).issues).toEqual(
      [],
    );
    // Taille minimale, et refus quand la catégorie est stricte.
    const small = checkImage(
      { name: "c", ratio: "1/1", min_width: 500, strict: true },
      400,
      400,
    );
    expect(small).toEqual({
      issues: [{ kind: "size", minWidth: 500, minHeight: 0 }],
      block: true,
    });
  });

  it("détecte le widget image-gallery et l'image par défaut", () => {
    expect(isImageGallery(series, "images")).toBe(true);
    expect(isImageGallery(series, "title")).toBe(false);
    expect(
      defaultImage(series, {
        images: { default_image: "/x.jpg", poster: ["/p.jpg"] },
      }),
    ).toBe("/x.jpg");
    expect(
      defaultImage(series, {
        images: { default_image: "", poster: ["/p.jpg"] },
      }),
    ).toBe("/p.jpg");
    expect(defaultImage(series, { images: { poster: [] } })).toBe("");
  });
});

describe("i18n : objets multilingues, enums, noms de types", () => {
  it("i18nText : langue demandée, défaut, langues connues puis autres clés triées", () => {
    expect(i18nText({ fr: "Bonjour", en: "Hello" }, "en")).toBe("Hello");
    expect(i18nText({ fr: "Bonjour", en: "" }, "en")).toBe("Bonjour");
    expect(i18nText({ en: "Hello" }, "fr")).toBe("Hello");
    expect(i18nText({ es: "Hola", de: "Hallo" }, "fr")).toBe("Hallo");
    expect(i18nText({}, "fr")).toBe("");
  });

  const schema: Schema = {
    type: "object",
    properties: {
      type: {
        type: "string",
        enum: ["tv", "web"],
        "x-enum-labels": { fr: { tv: "Télévision" }, en: { tv: "TV" } },
      },
      tags: {
        type: "array",
        "x-enum-labels": { fr: { a: "Un" } },
      },
    },
  };

  // Audit Q-057 : « true » ou « false » s'affichait tel quel, hors des paires et des listes.
  it("fieldValue dit un booléen par Oui ou Non", () => {
    const schema = { properties: { color: { type: "boolean" } } };
    expect(fieldValue(schema, "color", true, "fr")).toBe("Oui");
    expect(fieldValue(schema, "color", false, "fr")).toBe("Non");
    expect(fieldValue(schema, "color", true, "en")).toBe("Yes");
    expect(fieldValue(schema, "color", false, "en")).toBe("No");
    // Un libellé x-label garde la valeur brute, comme pour une date : le serveur fait de même.
    expect(
      renderLabel({ ...schema, "x-label": "{color}" }, { color: true }),
    ).toBe("true");
  });

  it("enumLabel / fieldValue traduisent les valeurs d'enum", () => {
    expect(enumLabel(schema, "type", "tv", "en")).toBe("TV");
    expect(enumLabel(schema, "type", "tv", "fr")).toBe("Télévision");
    expect(enumLabel(schema, "type", "web", "fr")).toBe("web");
    expect(fieldValue(schema, "type", "tv", "fr")).toBe("Télévision");
    expect(fieldValue(schema, "tags", ["a", "b"], "en")).toBe("Un, b");
    expect(fieldValue(schema, "other", { fr: "x" }, "en")).toBe("x");
  });

  it("fieldValue met en forme décimaux et dates selon la langue, pas les entiers", () => {
    const s: Schema = {
      type: "object",
      properties: {
        price: { type: "number" },
        year: { type: "integer" },
        bought: { type: "string", format: "date" },
        note: { type: "string" },
      },
    };
    expect(fieldValue(s, "price", 6.5, "fr")).toBe("6,5");
    expect(fieldValue(s, "price", 6.5, "en")).toBe("6.5");
    expect(fieldValue(s, "price", 1234.567, "fr")).toBe("1234,57");
    expect(fieldValue(s, "year", 2008, "fr")).toBe("2008");
    expect(fieldValue(s, "bought", "2021-03-10", "fr")).toBe("10 mars 2021");
    expect(fieldValue(s, "bought", "2021-03-10", "en")).toBe("Mar 10, 2021");
    expect(fieldValue(s, "bought", "pas une date", "fr")).toBe("pas une date");
    expect(fieldValue(s, "note", "2021-03-10", "fr")).toBe("2021-03-10");
  });

  it("typeTitle / typeDescription lisent x-title / x-description avec repli", () => {
    const t = {
      name: "Series",
      description: "Série télévisée",
      attributes_schema: { "x-title": { fr: "Série", en: "Series" } },
    };
    expect(typeTitle(t, "fr")).toBe("Série");
    expect(typeTitle({ name: "Raw" }, "fr")).toBe("Raw");
    expect(typeDescription(t, "en")).toBe("Série télévisée");
    expect(
      typeDescription(
        { ...t, attributes_schema: { "x-description": { en: "TV series" } } },
        "en",
      ),
    ).toBe("TV series");
  });
});

describe("liens (x-widget: links)", () => {
  const publisher = fixtures.find((f) => f.name === "Publisher")!
    .schema as Schema;

  it("reconnaît le champ et n'affiche que les liens http(s)", () => {
    expect(isLinks(publisher, "links")).toBe(true);
    expect(isLinks(publisher, "website")).toBe(false);
    const links = linksOf([
      { label: "Wikipédia", url: "https://fr.wikipedia.org/wiki/Nintendo" },
      { url: "https://www.nintendo.com/fr-fr/" },
      { label: "piège", url: "javascript:alert(1)" },
      { label: "vide" },
    ]);
    expect(links).toEqual([
      { label: "Wikipédia", url: "https://fr.wikipedia.org/wiki/Nintendo" },
      { url: "https://www.nintendo.com/fr-fr/" },
    ]);
    expect(links.map(linkText)).toEqual(["Wikipédia", "www.nintendo.com"]);
    expect(safeURL("data:text/html,x")).toBe("");
  });

  it("fieldValue : les libellés (ou noms de site), séparés par des virgules", () => {
    expect(
      fieldValue(publisher, "links", [
        { label: "Site", url: "https://a.example" },
        { url: "https://b.example/x" },
      ]),
    ).toBe("Site, b.example");
  });

  it("linksProperty : le schéma écrit par l'éditeur de types", () => {
    expect(linksProperty()).toEqual(
      (publisher.properties as Record<string, unknown>).links,
    );
  });
});

describe("galleryUrls", () => {
  const ownership = fixtures.find((f) => f.name === "Ownership")!
    .schema as Record<string, unknown>;

  it("liste les images de toutes les catégories d'une galerie, sans default_image", () => {
    const attrs = {
      condition: "good",
      photos: {
        condition: ["/api/v1/uploads/a.jpg", "/api/v1/uploads/b.jpg"],
        default_image: "/api/v1/uploads/a.jpg",
      },
    };
    expect(galleryUrls(ownership, attrs)).toEqual([
      "/api/v1/uploads/a.jpg",
      "/api/v1/uploads/b.jpg",
    ]);
    expect(galleryUrls(ownership, attrs, "photos")).toHaveLength(2);
    expect(galleryUrls(ownership, attrs, "condition")).toEqual([]);
  });

  it("ignore les galeries absentes ou mal formées", () => {
    expect(galleryUrls(ownership, { condition: "good" })).toEqual([]);
    expect(galleryUrls(ownership, { photos: "x" })).toEqual([]);
    expect(galleryUrls(ownership, { photos: { condition: [1, ""] } })).toEqual(
      [],
    );
    expect(galleryUrls(ownership, null)).toEqual([]);
  });
});

// Audit C-008 : le rang d'une relation est nommé par l'extension racine `x-sort` de son type.
describe("rang des relations (x-sort)", () => {
  const relation = (name: string) =>
    fixtures.find((f) => f.name === name)!.schema as Schema;
  const includesEpisode = relation("includes_episode"); // ["disc", "track"]
  const containsVolume = relation("contains_volume"); // ["order"]
  const publishedAs = relation("published_as"); // sans x-sort

  it("lit les clés de x-sort, dans l'ordre", () => {
    expect(sortKeys(includesEpisode)).toEqual(["disc", "track"]);
    expect(sortKeys(containsVolume)).toEqual(["order"]);
    expect(sortKeys(publishedAs)).toEqual([]);
    expect(sortKeys({ "x-sort": "disc" })).toEqual([]);
    expect(sortKeys({ "x-sort": ["disc", 2] })).toEqual([]);
    expect(sortKeys(undefined)).toEqual([]);
  });

  it("affiche le rang : les valeurs présentes jointes par un point", () => {
    expect(sortRank(includesEpisode, { disc: 2, track: 3 })).toBe("2.3");
    expect(sortRank(containsVolume, { order: 12 })).toBe("12");
    expect(sortRank(includesEpisode, { track: 3 })).toBe("3");
    expect(sortRank(includesEpisode, { disc: "2" })).toBe("");
    expect(sortRank(publishedAs, { order: 4 })).toBe("");
    expect(sortRank(containsVolume, undefined)).toBe("");
  });

  it("compare deux rangs : croissant, clé par clé, valeur absente en dernier", () => {
    const sorted = [
      { disc: 2, track: 1 },
      {},
      { disc: 1, track: 2 },
      { disc: 1 },
      { disc: 1, track: 1 },
    ].sort((a, b) => compareRank(includesEpisode, a, b));
    expect(sorted).toEqual([
      { disc: 1, track: 1 },
      { disc: 1, track: 2 },
      { disc: 1 },
      { disc: 2, track: 1 },
      {},
    ]);
    expect(compareRank(publishedAs, { order: 2 }, { order: 1 })).toBe(0);
  });
});

// Audit C-022 : mêmes cas que le Go (label.Render, label.PropertyKeys), dans un seul fichier.
describe("cas partagés avec le Go (tests/fixtures/label-cases.json)", () => {
  for (const c of shared.render) {
    it(`x-label : ${c.name}`, () => {
      expect(
        renderLabel(
          c.schema as Schema,
          c.attrs as Record<string, unknown>,
          c.lang as Lang,
        ),
      ).toBe(c.want);
    });
  }
  for (const c of shared.order) {
    it(`ordre des clés : ${c.name}`, () => {
      expect(orderedKeys(c.schema as Schema)).toEqual(c.want);
    });
  }
});

// Audit C-022 : un type à deux galeries prend sa couverture dans la première selon x-order.
describe("defaultImage et x-order", () => {
  it("parcourt les galeries dans l'ordre x-order", () => {
    const gallery = {
      type: "object",
      "x-widget": "image-gallery",
      "x-image-categories": { cover: { ratio: "1/1" } },
    };
    const schema = {
      "x-order": ["covers", "artwork"],
      properties: { artwork: gallery, covers: gallery },
    } as Schema;
    const attrs = {
      artwork: { cover: ["/api/v1/uploads/art.jpg"] },
      covers: { cover: ["/api/v1/uploads/cover.jpg"] },
    };
    expect(defaultImage(schema, attrs)).toBe("/api/v1/uploads/cover.jpg");
  });
});

describe("textes d'un tiers (x-third-party, lot M6)", () => {
  const schemaOf = (name: string) =>
    fixtures.find((f) => f.name === name)!.schema as Schema;

  it("marque la quatrième de couverture du tome et le dos des éditions", () => {
    expect(thirdPartyKeys(schemaOf("Volume"))).toEqual(["back_cover"]);
    expect(thirdPartyKeys(schemaOf("VideoRelease"))).toEqual(["back_cover"]);
    expect(thirdPartyKeys(schemaOf("GameRelease"))).toEqual(["back_cover"]);
  });

  it("laisse les textes des membres sous la licence du catalogue", () => {
    expect(thirdPartyKeys(schemaOf("Novel"))).toEqual([]);
    expect(isThirdParty(properties(schemaOf("Novel")).description)).toBe(false);
  });

  it("n'accepte que la valeur true et suit x-order", () => {
    const schema = {
      "x-order": ["b", "a"],
      properties: {
        a: { type: "string", "x-third-party": true },
        b: { type: "string", "x-third-party": true },
        c: { type: "string", "x-third-party": "true" },
      },
    } as Schema;
    expect(thirdPartyKeys(schema)).toEqual(["b", "a"]);
    expect(isThirdParty(undefined)).toBe(false);
    expect(thirdPartyKeys(null)).toEqual([]);
  });
});

function properties(schema: Schema): Record<string, Schema> {
  return (schema.properties ?? {}) as Record<string, Schema>;
}

describe("nextRank", () => {
  const disc = { "x-sort": ["disc", "track"] };
  it("augmente la dernière clé présente et garde les précédentes", () => {
    expect(nextRank(disc, { disc: 2, track: 5 })).toEqual({
      disc: 2,
      track: 6,
    });
    expect(nextRank(disc, { disc: 2 })).toEqual({ disc: 3 });
    expect(nextRank(disc, { track: 5 })).toEqual({ track: 6 });
  });
  it("passe à l'entier suivant d'un rang décimal, rien sans rang", () => {
    expect(nextRank({ "x-sort": ["order"] }, { order: 10.5 })).toEqual({
      order: 11,
    });
    expect(nextRank(disc, {})).toEqual({});
    expect(nextRank({}, { order: 1 })).toEqual({});
  });
});

describe("isUnlisted", () => {
  it("masque les parties et les objets, pas les œuvres", () => {
    const of = (name: string) =>
      isUnlisted(fixtures.find((f) => f.name === name)!.schema);
    expect(["Season", "Episode", "Volume", "Person"].map(of)).toEqual(
      Array(4).fill(true),
    );
    expect(["Series", "Manga", "Saga", "Artist"].map(of)).toEqual(
      Array(4).fill(false),
    );
    expect(isUnlisted(null)).toBe(false);
  });
});

describe("requiredOneOf", () => {
  it("lit un anyOf de champs requis, et laisse toute autre forme au serveur", () => {
    const volume = fixtures.find((f) => f.name === "Volume")!.schema;
    expect(requiredOneOf(volume)).toEqual(["number", "title"]);
    expect(requiredOneOf({ type: "object" })).toEqual([]);
    expect(requiredOneOf(null)).toEqual([]);
    const a = { required: ["a"] };
    expect(requiredOneOf({ anyOf: [a, { required: ["b", "c"] }] })).toEqual([]);
    expect(
      requiredOneOf({ anyOf: [a, { required: ["b"], properties: {} }] }),
    ).toEqual([]);
  });
});
