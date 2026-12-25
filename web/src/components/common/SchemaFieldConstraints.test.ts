import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { parseSchema } from "./schemaBuilderConvert";
import {
  defaultFeatures,
  emptyField,
  type SchemaBuilderFeatures,
  type SchemaField,
} from "./schemaBuilderTypes";
import SchemaFieldConstraints from "./SchemaFieldConstraints.vue";

/** Champ d'un type des paquets, tel que SchemaBuilder le passe à la carte. */
function fieldOf(type: string, key: string): SchemaField {
  const schema = fixtures.find((f) => f.name === type)!.schema;
  const field = parseSchema(schema as Record<string, unknown>).find(
    (f) => f.key === key,
  );
  if (!field) throw new Error(`no field ${type}.${key}`);
  return field;
}

/** L'ISBN d'un tome, en un seul texte. */
const isbnText = (): SchemaField => ({
  ...fieldOf("Volume", "isbn"),
  type: "string",
  pattern: "^97[89][0-9]{10}$",
});

// ElInput pose l'`id` du champ natif au montage : un tour de rendu de plus.
async function mountConstraints(
  field: SchemaField,
  features: Partial<SchemaBuilderFeatures> = {},
) {
  const w = mount(SchemaFieldConstraints, {
    props: { field, features: { ...defaultFeatures, ...features } },
    global: { plugins: [ElementPlus] },
  });
  await nextTick();
  return w;
}
type Card = Awaited<ReturnType<typeof mountConstraints>>;

const labelTexts = (w: Card) => w.findAll("label").map((l) => l.text());

/** Champ désigné par le texte exact de son <label for>. */
function input(w: Card, label: string) {
  const l = w.findAll("label").find((x) => x.text() === label);
  if (!l) throw new Error(`no label « ${label} »`);
  return w.find(`#${l.attributes("for")}`);
}
const valueOf = (w: Card, label: string) =>
  (input(w, label).element as HTMLInputElement).value;
const patches = (w: Card) =>
  (w.emitted("update:field") ?? []).map(([p]) => p as Partial<SchemaField>);

describe("SchemaFieldConstraints", () => {
  it("chaîne avec motif (ISBN d'un tome) : libellés, aide et contraintes de texte", async () => {
    const w = await mountConstraints(isbnText());
    expect(valueOf(w, "Libellé FR")).toBe("ISBN");
    expect(valueOf(w, "Aide FR")).toBe(fieldOf("Volume", "isbn").help!.fr);
    expect(valueOf(w, "Aide EN")).toBe(fieldOf("Volume", "isbn").help!.en);
    expect(valueOf(w, "Motif (regex)")).toBe("^97[89][0-9]{10}$");
    expect(labelTexts(w)).toEqual(
      expect.arrayContaining(["Min. caractères", "Max. caractères", "Format"]),
    );
    // Rien des nombres ni des tableaux.
    expect(labelTexts(w)).not.toContain("Min");
    expect(labelTexts(w)).not.toContain("Type d'une valeur");
  });

  it("cache ce que les options du builder désactivent", async () => {
    const w = await mountConstraints(isbnText(), {
      labels: false,
      help: false,
      pattern: false,
      enum: false,
    });
    expect(labelTexts(w)).not.toContain("Libellé FR");
    expect(labelTexts(w)).not.toContain("Aide FR");
    expect(labelTexts(w)).not.toContain("Motif (regex)");
    expect(labelTexts(w)).not.toContain(
      "Valeurs (enum, séparées par des virgules)",
    );
  });

  it("émet le libellé saisi, et retire la langue d'un libellé vidé", async () => {
    const w = await mountConstraints(fieldOf("Ownership", "condition"));
    await input(w, "Libellé EN").setValue("Condition");
    await input(w, "Libellé FR").setValue("");
    expect(patches(w)).toEqual([
      { labels: { fr: "État physique", en: "Condition" } },
      { labels: { en: "Physical Condition" } },
    ]);
  });

  it("enum : valeurs séparées par des virgules, et leurs libellés par langue", async () => {
    const w = await mountConstraints(fieldOf("Ownership", "condition"));
    const values = "Valeurs (enum, séparées par des virgules)";
    expect(valueOf(w, values)).toBe("new, very_good, good, fair, poor");
    expect(w.find("table").text()).toContain("very_good");
    await input(w, values).setValue("new, used ,");
    await input(w, values).setValue(" ");
    expect(patches(w)).toEqual([{ enum: ["new", "used"] }, { enum: null }]);
  });

  it("une aide vidée quitte sa langue", async () => {
    const w = await mountConstraints(isbnText());
    await input(w, "Aide FR").setValue("");
    expect(patches(w)).toEqual([
      { help: { en: expect.stringContaining("13 digits") } },
    ]);
  });

  it("nombre (prix d'achat) : bornes, sans contraintes de texte", async () => {
    const w = await mountConstraints(fieldOf("Ownership", "purchase_price"));
    expect(valueOf(w, "Min")).toBe("0");
    expect(labelTexts(w)).not.toContain("Motif (regex)");
    expect(labelTexts(w)).not.toContain("Min exclusif");
    await input(w, "Max").setValue("500");
    expect(patches(w)).toContainEqual({ maximum: 500 });
  });

  it("liste de textes (pays d'origine) : type d'une valeur, doublons, choix possibles", async () => {
    const w = await mountConstraints(fieldOf("Series", "countries"));
    expect(labelTexts(w)).toEqual(
      expect.arrayContaining([
        "Type d'une valeur",
        "Motif d'une valeur (regex)",
        "Refuser les doublons",
        "Nombre min. de valeurs",
        "Valeurs (enum, séparées par des virgules)",
      ]),
    );
    const unique = w.get('[data-test="unique-items"] input');
    expect((unique.element as HTMLInputElement).checked).toBe(true);
    await unique.setValue(false);
    expect(patches(w)).toEqual([{ uniqueItems: false }]);
  });

  it("galerie d'images : ses catégories, ajout compris", async () => {
    const w = await mountConstraints(fieldOf("Series", "images"));
    expect(w.text()).toContain("Catégories d'images");
    await w
      .findAll("button")
      .find((b) => b.text() === "Ajouter une catégorie")!
      .trigger("click");
    const [patch] = patches(w);
    expect(patch!.imageCategories!.map((c) => c.name)).toEqual([
      "banner",
      "poster",
      "screenshot",
      "",
    ]);
  });

  it("texte multilingue et liens : une aide à la place des contraintes", async () => {
    const title = await mountConstraints(fieldOf("Edition", "title"));
    expect(title.text()).toContain("une chaîne par langue (fr, en)");
    expect(labelTexts(title)).not.toContain("Motif (regex)");

    const links = await mountConstraints(fieldOf("Series", "links"));
    expect(links.text()).toContain("Liste de liens");
    expect(labelTexts(links)).not.toContain("Type d'une valeur");
  });

  // Aucun type des paquets n'a de booléen : champ construit pour l'occasion.
  it("booléen : valeur par défaut au choix quand l'option est active", async () => {
    const field = { ...emptyField(), key: "signed", type: "boolean" };
    const off = await mountConstraints(field);
    expect(labelTexts(off)).not.toContain("Valeur par défaut");
    const on = await mountConstraints(field, { default: true });
    expect(labelTexts(on)).toContain("Valeur par défaut");
  });
});
