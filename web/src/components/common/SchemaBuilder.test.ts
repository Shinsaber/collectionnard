import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { answerConfirm } from "../../../tests/messageBox";
import SchemaBuilder from "./SchemaBuilder.vue";
import {
  buildProperty,
  parseSchema,
  rootKeywords,
} from "./schemaBuilderConvert";

type Schema = Record<string, unknown>;
type Props = Record<string, Record<string, unknown>>;

/** Monte le builder sur un schéma et renvoie le schéma qu'il ré-émet. */
async function roundTrip(
  schema: Schema,
  features: Record<string, boolean> = {},
): Promise<Schema> {
  const w = mount(SchemaBuilder, {
    props: { modelValue: schema, features },
    global: { plugins: [ElementPlus] },
  });
  await w.vm.$nextTick();
  await w.vm.$nextTick();
  const emitted = w.emitted("update:modelValue");
  expect(emitted, "le builder doit ré-émettre le schéma").toBeTruthy();
  return emitted![emitted!.length - 1]![0] as Schema;
}

/** Options de l'éditeur selon la sorte du type (préfixe d'UUID), comme TypeEditorView. */
function featuresOf(id: string): Record<string, boolean> {
  return {
    completeness: id.startsWith("c"),
    unlisted: id.startsWith("b"),
    lendable: id.startsWith("d"),
    private: id.startsWith("d"),
    identifier: id.startsWith("b"),
    thirdParty: id.startsWith("b"),
    criteria: id.startsWith("f1"),
  };
}

// Audit C-019 : l'éditeur ne perd rien. Chaque schéma des paquets, types d'avis compris, ressort
// identique, tous mots-clés compris (contraintes, enum et leurs libellés, widgets, x-private,
// x-identifier, x-third-party, extensions racine).
describe("SchemaBuilder — aller-retour sur les schémas des paquets", () => {
  it("lit les 58 schémas des paquets", () => {
    expect(fixtures).toHaveLength(58);
  });

  for (const f of fixtures) {
    it(`${f.name} : rendu à l'identique`, async () => {
      const out = await roundTrip(f.schema as Schema, featuresOf(f.id));
      expect(out).toEqual(f.schema);
    });
  }

  it("conserve la description des propriétés", async () => {
    const out = await roundTrip({
      type: "object",
      properties: { a: { type: "string", description: "Un champ" } },
    });
    expect(
      ((out.properties as Props).a as Record<string, unknown>).description,
    ).toBe("Un champ");
  });

  // Audit C-019 : cas qu'aucun paquet ne porte, mais qu'un admin peut écrire.
  it("conserve l'enum d'un entier et ses libellés", async () => {
    const schema = {
      type: "object",
      additionalProperties: false,
      "x-order": ["size"],
      properties: {
        size: {
          type: "integer",
          enum: [3, 7, 12],
          "x-enum-labels": { fr: { "3": "Petit", "12": "Grand" } },
        },
      },
    };
    expect(await roundTrip(schema)).toEqual(schema);
  });

  // Version 1.0, lot 8c.
  it("écrit une langue et une liste de langues, garde le widget d'un autre type", () => {
    const base = { labels: {}, required: false };
    expect(buildProperty({ ...base, key: "l", type: "language" })).toEqual({
      type: "string",
      pattern: "^[a-z]{2,3}$",
      "x-widget": "language",
    });
    expect(
      buildProperty({ ...base, key: "l", type: "language-list", minItems: 1 }),
    ).toEqual({
      type: "array",
      uniqueItems: true,
      items: { type: "string", pattern: "^[a-z]{2,3}$" },
      "x-widget": "language",
      minItems: 1,
    });
    const odd = { type: "integer", "x-widget": "language" };
    const [field] = parseSchema({ properties: { n: odd } });
    expect(buildProperty(field!)).toEqual(odd);
  });

  it("conserve un x-widget qu'il ne connaît pas", async () => {
    const schema = {
      type: "object",
      additionalProperties: false,
      "x-order": ["shade"],
      properties: { shade: { type: "string", "x-widget": "color" } },
    };
    expect(await roundTrip(schema)).toEqual(schema);
  });

  it("un « au moins un de ces champs » suit les champs retirés ou renommés", () => {
    const branch = (k: string) => ({ required: [k] });
    const extra = { title: "T", anyOf: ["a", "b", "c"].map(branch) };
    const fields = (...keys: string[]) =>
      parseSchema({
        properties: Object.fromEntries(keys.map((k) => [k, {}])),
      });
    expect(rootKeywords(extra, fields("a", "b", "c", "d"))).toEqual(extra);
    expect(rootKeywords(extra, fields("a", "c"))).toEqual({
      title: "T",
      anyOf: ["a", "c"].map(branch),
    });
    expect(rootKeywords(extra, fields("a"))).toEqual({ title: "T" });
  });

  it("conserve x-lendable, x-reservable et x-sort sous leurs options", async () => {
    const collection = {
      type: "object",
      additionalProperties: false,
      "x-order": [],
      properties: {},
      "x-lendable": true,
      "x-reservable": true,
    };
    const out = await roundTrip(collection, featuresOf("d0"));
    expect(out["x-lendable"]).toBe(true);
    expect(out["x-reservable"]).toBe(true);
    const relation = {
      type: "object",
      additionalProperties: false,
      "x-order": ["rank"],
      properties: { rank: { type: "number" } },
      "x-sort": ["rank"],
    };
    expect(await roundTrip(relation, featuresOf("c0"))).toEqual(relation);
  });
});

import { it as itTop } from "vitest";

// Les mots-clés inconnus du builder (futurs `x-*`, `default` sur un objet…) et le
// gabarit racine `x-label` sont conservés à la reconstruction (lot 8).
itTop("conserve une extension x-* inconnue du builder", async () => {
  const out = await roundTrip({
    type: "object",
    properties: { a: { type: "string", "x-custom": 42 } },
  });
  expect(
    ((out.properties as Props).a as Record<string, unknown>)["x-custom"],
  ).toBe(42);
});

itTop(
  "conserve le gabarit racine x-label et les clés racine inconnues",
  async () => {
    const out = await roundTrip({
      type: "object",
      "x-label": "{number}. {title}",
      "x-future": { a: 1 },
      properties: { number: { type: "integer" }, title: { type: "string" } },
    });
    expect(out["x-label"]).toBe("{number}. {title}");
    expect(out["x-future"]).toEqual({ a: 1 });
  },
);

// Internationalisation : nom/description du type par langue, libellés d'enum, libellés
// de langues que l'interface ne supporte pas encore (conservés), objet i18n-text extensible.
itTop(
  "conserve x-title, x-description, x-enum-labels et les langues inconnues",
  async () => {
    const out = await roundTrip({
      type: "object",
      "x-title": { fr: "Série", en: "Series", de: "Serie" },
      "x-description": { fr: "Série télévisée" },
      "x-labels": { fr: { kind: "Genre" }, de: { kind: "Art" } },
      properties: {
        kind: {
          type: "string",
          enum: ["tv", "web"],
          "x-enum-labels": { fr: { tv: "Télévision" }, en: { tv: "TV" } },
        },
      },
    });
    expect(out["x-title"]).toEqual({ fr: "Série", en: "Series", de: "Serie" });
    expect(out["x-description"]).toEqual({ fr: "Série télévisée" });
    expect(out["x-labels"]).toEqual({
      fr: { kind: "Genre" },
      de: { kind: "Art" },
    });
    expect(
      ((out.properties as Props).kind as Record<string, unknown>)[
        "x-enum-labels"
      ],
    ).toEqual({ fr: { tv: "Télévision" }, en: { tv: "TV" } });
  },
);

itTop("génère un i18n-text ouvert aux langues futures", async () => {
  const out = await roundTrip({
    type: "object",
    properties: {
      synopsis: {
        type: "object",
        "x-widget": "i18n-text",
        properties: { fr: { type: "string" } },
        additionalProperties: false,
      },
    },
  });
  const prop = (out.properties as Props).synopsis as Record<string, unknown>;
  expect(Object.keys(prop.properties as object)).toEqual(["fr", "en"]);
  expect(prop.additionalProperties).toEqual({ type: "string" });
  expect(prop.propertyNames).toBeTruthy();
});

// Lot 13 : schémas BD / Manga — objets génériques (`external_ids`), tableaux d'objets
// (`sources`) et tableaux d'enum (`roles`) conservés intégralement.
itTop(
  "conserve external_ids, sources et les rôles (tableau d'enum)",
  async () => {
    const byName = (n: string) =>
      fixtures.find((f) => f.name === n)!.schema as Schema;
    for (const name of ["Manga", "credited"]) {
      const src = byName(name);
      const out = await roundTrip(src);
      const outProps = out.properties as Props;
      const srcProps = src.properties as Props;
      for (const key of Object.keys(srcProps).filter((k) =>
        ["external_ids", "sources", "roles"].includes(k),
      )) {
        expect(outProps[key], `${name}.${key}`).toEqual(srcProps[key]);
      }
    }
  },
);

describe("SchemaBuilder — liste repliable des champs", () => {
  const schema: Schema = {
    type: "object",
    properties: { number: { type: "integer" }, title: { type: "string" } },
    "x-order": ["number", "title"],
  };

  function rows(w: ReturnType<typeof mount>) {
    return w.findAll("li > button[aria-expanded]");
  }

  it("un champ déplié le reste quand on le déplace", async () => {
    const w = mount(SchemaBuilder, {
      props: { modelValue: schema },
      global: { plugins: [ElementPlus] },
    });
    expect(rows(w).map((r) => r.attributes("aria-expanded"))).toEqual([
      "false",
      "false",
    ]);

    await rows(w)[0]!.trigger("click");
    expect(rows(w)[0]!.attributes("aria-expanded")).toBe("true");

    await w.find('button[aria-label="Descendre le champ"]').trigger("click");
    const [first, second] = rows(w);
    expect(first!.text()).toContain("title");
    expect(first!.attributes("aria-expanded")).toBe("false");
    expect(second!.text()).toContain("number");
    expect(second!.attributes("aria-expanded")).toBe("true");
  });

  it("un champ ajouté s'ouvre pour être saisi", async () => {
    const w = mount(SchemaBuilder, {
      props: { modelValue: schema },
      global: { plugins: [ElementPlus] },
    });
    const add = w
      .findAll("button")
      .find((b) => b.text().includes("Ajouter un champ"))!;
    await add.trigger("click");
    const all = rows(w);
    expect(all).toHaveLength(3);
    expect(all[2]!.attributes("aria-expanded")).toBe("true");
  });

  // Audit U-039 : un champ sans clé disparaissait du schéma sans message ; une clé en double écrasait l'autre.
  it("signale une clé vide ou en double sous le champ, et le dit au parent", async () => {
    const w = mount(SchemaBuilder, {
      props: { modelValue: schema },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    await w.vm.$nextTick();
    expect(w.emitted("invalid")).toEqual([[false]]);
    await w
      .findAll("button")
      .find((b) => b.text().includes("Ajouter un champ"))!
      .trigger("click");

    const key = () =>
      w
        .findAll<HTMLInputElement>('input[aria-label="Clé du champ"]')
        .slice(-1)[0]!;
    expect(key().attributes("aria-invalid")).toBe("true");
    const error = document.getElementById(
      key().attributes("aria-describedby")!,
    );
    expect(error?.textContent).toContain("Clé requise");
    expect(w.emitted("invalid")!.slice(-1)[0]).toEqual([true]);
    expect(rows(w)[2]!.text()).toContain("À corriger");

    await key().setValue("number");
    expect(
      document.getElementById(key().attributes("aria-describedby")!)
        ?.textContent,
    ).toContain("« number » est déjà la clé d'un autre champ");

    await key().setValue("year");
    expect(key().attributes("aria-invalid")).toBe("false");
    expect(w.emitted("invalid")!.slice(-1)[0]).toEqual([false]);
    w.unmount();
  });
});

itTop("conserve les contrôles d'envoi des catégories d'images", async () => {
  const cats = {
    cover: {
      ratio: "2/3",
      tolerance: 10,
      strict: true,
      min_width: 300,
      min_height: 450,
    },
    back: { ratio: "2/3" },
  };
  const out = await roundTrip({
    type: "object",
    properties: {
      images: {
        type: "object",
        "x-widget": "image-gallery",
        "x-image-categories": cats,
        properties: {
          default_image: { type: "string" },
          cover: { type: "array", items: { type: "string" } },
          back: { type: "array", items: { type: "string" } },
        },
      },
    },
  });
  expect((out.properties as Props).images!["x-image-categories"]).toEqual(cats);
});

// Composition (x-completeness) : case proposée aux seuls types de relation, valeur conservée.
describe("SchemaBuilder — x-completeness", () => {
  it("coche, décoche et conserve la composition d'une relation", async () => {
    const w = mount(SchemaBuilder, {
      props: {
        modelValue: { type: "object", properties: {} },
        features: { completeness: true },
      },
      global: { plugins: [ElementPlus] },
    });
    await w.vm.$nextTick();
    const last = () => {
      const e = w.emitted("update:modelValue")!;
      return e[e.length - 1]![0] as Schema;
    };
    expect(last()["x-completeness"]).toBeUndefined();
    await w.find('[data-test="x-completeness"] input').setValue(true);
    expect(last()["x-completeness"]).toBe(true);
    await w.find('[data-test="x-completeness"] input').setValue(false);
    expect(last()["x-completeness"]).toBeUndefined();
  });

  it("cache la case hors des relations sans perdre une valeur existante", async () => {
    const w = mount(SchemaBuilder, {
      props: { modelValue: { type: "object", "x-completeness": true } },
      global: { plugins: [ElementPlus] },
    });
    await w.vm.$nextTick();
    await w.vm.$nextTick();
    expect(w.find('[data-test="x-completeness"]').exists()).toBe(false);
    const e = w.emitted("update:modelValue")!;
    expect((e[e.length - 1]![0] as Schema)["x-completeness"]).toBe(true);
  });
});

// Audit C-008 : rang des relations (x-sort), saisi pour les types de relation ; une clé qui n'est
// plus une propriété numérique quitte la liste (le serveur la refuserait).
describe("SchemaBuilder — x-sort", () => {
  const includesEpisode = fixtures.find((f) => f.name === "includes_episode")!
    .schema as Schema; // x-sort ["disc", "track"]

  function mountRelation(schema: Schema) {
    const w = mount(SchemaBuilder, {
      props: { modelValue: schema, features: { completeness: true } },
      global: { plugins: [ElementPlus] },
    });
    const last = () => {
      const e = w.emitted("update:modelValue")!;
      return e[e.length - 1]![0] as Schema;
    };
    const card = (key: string) =>
      w
        .findAllComponents({ name: "SchemaFieldCard" })
        .find((c) => (c.props("field") as { key: string }).key === key)!;
    return { w, last, card };
  }

  it("conserve x-sort et le propose sur les champs numériques", async () => {
    const { w, last } = mountRelation(includesEpisode);
    await w.vm.$nextTick();
    await w.vm.$nextTick();
    expect(last()["x-sort"]).toEqual(["disc", "track"]);
    const root = w.findComponent({ name: "SchemaRootCard" });
    expect(root.props("sort")).toEqual(["disc", "track"]);
    expect(
      (root.props("sortOptions") as { value: string }[]).map((o) => o.value),
    ).toEqual(["disc", "track"]);
    root.vm.$emit("update:sort", ["track"]);
    await w.vm.$nextTick();
    expect(last()["x-sort"]).toEqual(["track"]);
  });

  it("retire une clé dont le champ disparaît ou cesse d'être numérique", async () => {
    const { w, last, card } = mountRelation(includesEpisode);
    await w.vm.$nextTick();
    card("track").vm.$emit("update:field", { type: "string" });
    await w.vm.$nextTick();
    expect(last()["x-sort"]).toEqual(["disc"]);
    card("disc").vm.$emit("remove");
    await answerConfirm(true);
    await vi.waitFor(() => expect(last()["x-sort"]).toBeUndefined());
  });
});

// Champ privé (x-private) : case proposée aux seuls types de collection, valeur conservée.
describe("SchemaBuilder — x-private", () => {
  it("marque et démarque un champ privé", async () => {
    const w = mount(SchemaBuilder, {
      props: {
        modelValue: {
          type: "object",
          properties: { purchase_price: { type: "number", "x-private": true } },
        },
        features: { private: true },
      },
      global: { plugins: [ElementPlus] },
    });
    await w.vm.$nextTick();
    const last = () => {
      const e = w.emitted("update:modelValue")!;
      const s = e[e.length - 1]![0] as Schema;
      return (s.properties as Props).purchase_price!;
    };
    expect(last()["x-private"]).toBe(true);
    await w.find("button").trigger("click"); // déplie le champ
    await w.find('[data-test="x-private"] input').setValue(false);
    expect(last()["x-private"]).toBeUndefined();
  });

  it("conserve x-private même sans la case (autres sortes de type)", async () => {
    const out = await roundTrip({
      type: "object",
      properties: { price: { type: "number", "x-private": true } },
    });
    expect(((out.properties as Props).price as Schema)["x-private"]).toBe(true);
  });
});

describe("SchemaBuilder — x-identifier", () => {
  it("conserve x-identifier, y compris dans un objet (external_ids)", async () => {
    const out = await roundTrip({
      type: "object",
      properties: {
        isbn: { type: "string", "x-identifier": true },
        external_ids: {
          type: "object",
          properties: { wikidata: { type: "string", "x-identifier": true } },
        },
      },
    });
    const props = out.properties as Props;
    expect((props.isbn as Schema)["x-identifier"]).toBe(true);
    expect(
      ((props.external_ids as Schema).properties as Props).wikidata![
        "x-identifier"
      ],
    ).toBe(true);
  });
});

// Texte d'un tiers (x-third-party, lot M6) : case proposée aux types d'item, sur un champ de texte seulement.
describe("SchemaBuilder — x-third-party", () => {
  function mountThirdParty(type: Schema) {
    return mount(SchemaBuilder, {
      props: {
        modelValue: {
          type: "object",
          properties: { back_cover: { ...type, "x-third-party": true } },
        },
        features: { thirdParty: true },
      },
      global: { plugins: [ElementPlus] },
    });
  }
  const lastOf = (w: ReturnType<typeof mountThirdParty>) => {
    const e = w.emitted("update:modelValue")!;
    const s = e[e.length - 1]![0] as Schema;
    return (s.properties as Props).back_cover!;
  };

  it("marque et démarque un texte multilingue", async () => {
    const w = mountThirdParty({ type: "object", "x-widget": "i18n-text" });
    await w.vm.$nextTick();
    expect(lastOf(w)["x-third-party"]).toBe(true);
    await w.find("button").trigger("click"); // déplie le champ
    const box = w.find('[data-test="x-third-party"]');
    expect(box.text()).toBe("Texte d'un tiers");
    await box.find("input").setValue(false);
    expect(lastOf(w)["x-third-party"]).toBeUndefined();
    await box.find("input").setValue(true);
    expect(lastOf(w)["x-third-party"]).toBe(true);
  });

  it("ne propose la case que sur un texte, et la retire d'un champ devenu nombre", async () => {
    const w = mountThirdParty({ type: "integer" });
    await w.vm.$nextTick();
    await w.find("button").trigger("click");
    expect(w.find('[data-test="x-third-party"]').exists()).toBe(false);
    expect(lastOf(w)["x-third-party"]).toBeUndefined();
  });

  it("conserve x-third-party même sans la case (autres sortes de type)", async () => {
    const out = await roundTrip({
      type: "object",
      properties: { back_cover: { type: "string", "x-third-party": true } },
    });
    expect(
      ((out.properties as Props).back_cover as Schema)["x-third-party"],
    ).toBe(true);
  });
});

describe("SchemaBuilder en mode critères (types d'avis)", () => {
  it("crée des entiers de 0 à 10, sans choix de type ni contraintes", async () => {
    const w = mount(SchemaBuilder, {
      props: {
        modelValue: { type: "object", properties: {} },
        features: { criteria: true },
      },
      global: { plugins: [ElementPlus] },
    });
    await w.vm.$nextTick();
    const add = w.findAll("button").find((b) => b.text().includes("Ajouter"));
    await add!.trigger("click");
    await w.vm.$nextTick();
    expect(w.findAll(".el-select").length).toBe(0);
    await w.find("input").setValue("story");
    await w.vm.$nextTick();
    await w.vm.$nextTick();
    const emitted = w.emitted("update:modelValue")!;
    const schema = emitted[emitted.length - 1]![0] as Schema;
    expect((schema.properties as Props).story).toMatchObject({
      type: "integer",
      minimum: 0,
      maximum: 10,
    });
  });
});

// Audit U-040 : la corbeille supprimait un champ d'un clic (libellés, enum, catégories perdus) et le focus repartait de
// `body` ; de même quand « Monter » se désactivait en tête de liste.
describe("SchemaBuilder — suppression et déplacement au clavier", () => {
  const schema: Schema = {
    type: "object",
    properties: {
      number: { type: "integer" },
      title: { type: "string" },
      isbn: { type: "string" },
    },
    "x-order": ["number", "title", "isbn"],
  };
  const rows = (w: ReturnType<typeof mount>) =>
    w.findAll("li > button[aria-expanded]");
  function mountBuilder() {
    return mount(SchemaBuilder, {
      props: { modelValue: schema },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
  }

  it("confirme la suppression d'un champ et passe le focus à la carte qui prend sa place", async () => {
    const w = mountBuilder();
    await rows(w)[1]!.trigger("click");
    await w.get('[data-test="field-remove"]').trigger("click");
    expect(await answerConfirm(false)).toBe(
      "Supprimer le champ « title » ? Ses libellés, valeurs et réglages seront perdus.",
    );
    expect(rows(w)).toHaveLength(3);

    await w.get('[data-test="field-remove"]').trigger("click");
    await answerConfirm(true);
    await vi.waitFor(() => expect(rows(w)).toHaveLength(2));
    await flushPromises();
    expect(rows(w)[1]!.text()).toContain("isbn");
    expect(document.activeElement).toBe(rows(w)[1]!.element);
    w.unmount();
  });

  it("garde le focus dans la carte déplacée, sur l'autre flèche quand la sienne se désactive", async () => {
    const w = mountBuilder();
    await rows(w)[1]!.trigger("click");
    const button = (d: string) => w.get(`[data-test="field-move-${d}"]`);
    await button("up").trigger("click");
    await flushPromises();
    expect(rows(w)[0]!.text()).toContain("title");
    expect(document.activeElement).toBe(button("down").element);

    await button("down").trigger("click");
    await flushPromises();
    expect(document.activeElement).toBe(button("down").element);
    await button("down").trigger("click");
    await flushPromises();
    expect(rows(w)[2]!.text()).toContain("title");
    expect(document.activeElement).toBe(button("up").element);
    w.unmount();
  });
});

itTop("rend une liste de gabarits x-label à l'identique", async () => {
  const out = await roundTrip({
    type: "object",
    "x-label": ["{number}. {title}", "{title}", "#{number}"],
    properties: { number: { type: "integer" }, title: { type: "string" } },
  });
  expect(out["x-label"]).toEqual(["{number}. {title}", "{title}", "#{number}"]);
});
