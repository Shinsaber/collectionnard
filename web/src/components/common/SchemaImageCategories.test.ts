import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import type { ImageCategory } from "@/lib/schema";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { parseImageCategories } from "./schemaBuilderTypes";
import SchemaImageCategories from "./SchemaImageCategories.vue";

// Galerie « images » du type Série (paquet tv) : catégories réelles des paquets.
const series = fixtures.find((f) => f.name === "Series")!.schema
  .properties as unknown as Record<string, Record<string, unknown>>;
const categories = parseImageCategories(series.images!["x-image-categories"])!;

function mountCats(modelValue: ImageCategory[]) {
  return mount(SchemaImageCategories, {
    props: { modelValue },
    global: { plugins: [ElementPlus] },
  });
}

const byLabel = (w: ReturnType<typeof mountCats>, label: string) =>
  w.find(`[aria-label="${label}"]`);

const last = (w: ReturnType<typeof mountCats>) => {
  const all = w.emitted("update:modelValue") as [ImageCategory[]][];
  return all[all.length - 1]![0];
};

describe("SchemaImageCategories", () => {
  it("affiche chaque catégorie avec son nom, son ratio et ses contrôles", () => {
    expect(categories.length).toBeGreaterThan(0);
    const w = mountCats(categories);
    categories.forEach((c, i) => {
      const name = byLabel(w, `Nom de la catégorie ${i + 1}`);
      expect((name.element as HTMLInputElement).value).toBe(c.name);
      const ratio = byLabel(w, `Ratio de la catégorie ${i + 1}`);
      expect((ratio.element as HTMLInputElement).value).toBe(c.ratio);
    });
    expect(w.findAll("fieldset")).toHaveLength(categories.length);
  });

  it("ajoute une catégorie carrée sans nom", async () => {
    const w = mountCats(categories);
    await w
      .findAll("button")
      .find((b) => b.text() === "Ajouter une catégorie")!
      .trigger("click");
    expect(last(w)).toEqual([...categories, { name: "", ratio: "1/1" }]);
  });

  it("renomme une catégorie et change son ratio sans toucher aux autres", async () => {
    const two: ImageCategory[] = [
      { name: "poster", ratio: "2/3" },
      { name: "banner", ratio: "3/1" },
    ];
    const w = mountCats(two);
    await byLabel(w, "Ratio de la catégorie 2").setValue("16/9");
    expect(last(w)).toEqual([two[0], { name: "banner", ratio: "16/9" }]);
    await byLabel(w, "Nom de la catégorie 1").setValue("cover");
    expect(last(w)).toEqual([{ name: "cover", ratio: "2/3" }, two[1]]);
    // La liste reçue n'est pas modifiée en place.
    expect(two[1]!.ratio).toBe("3/1");
  });

  it("règle les contrôles à l'envoi : écart toléré, taille minimale, refus strict", async () => {
    // Le parent applique chaque valeur émise (v-model).
    const w = mount(SchemaImageCategories, {
      props: {
        modelValue: [{ name: "poster", ratio: "2/3" }] as ImageCategory[],
        "onUpdate:modelValue": (v: ImageCategory[]) =>
          w.setProps({ modelValue: v }),
      },
      global: { plugins: [ElementPlus] },
    });
    const numbers = w.findAll("fieldset input:not([type='checkbox'])");
    expect(numbers).toHaveLength(3);
    await numbers[0]!.setValue("5");
    await numbers[2]!.setValue("600");
    await w.find("fieldset input[type='checkbox']").setValue(true);
    expect(w.props("modelValue")).toEqual([
      {
        name: "poster",
        ratio: "2/3",
        tolerance: 5,
        min_height: 600,
        strict: true,
      },
    ]);
  });

  it("décocher « Refuser » retire la clé strict au lieu d'écrire false", async () => {
    const w = mountCats([{ name: "poster", ratio: "2/3", strict: true }]);
    await w.find("fieldset input[type='checkbox']").setValue(false);
    const [cat] = last(w);
    expect(cat!.strict).toBeUndefined();
  });

  it("supprime une catégorie", async () => {
    const two: ImageCategory[] = [
      { name: "poster", ratio: "2/3" },
      { name: "banner", ratio: "3/1" },
    ];
    const w = mountCats(two);
    await byLabel(w, "Supprimer la catégorie 1").trigger("click");
    expect(last(w)).toEqual([two[1]]);
    expect(two).toHaveLength(2);
  });

  // Audit C-021 : libellé par langue ; vidé, la langue part ; vide partout, le libellé part.
  it("saisit le libellé d'une catégorie par langue, et le retire une fois vidé", async () => {
    const back: ImageCategory[] = [
      { name: "back", ratio: "2/3", label: { fr: "Dos", en: "Back" } },
    ];
    const w = mountCats(back);
    const fr = byLabel(w, "Libellé (FR) de la catégorie 1");
    expect((fr.element as HTMLInputElement).value).toBe("Dos");
    await byLabel(w, "Libellé (EN) de la catégorie 1").setValue("Rear");
    expect(last(w)[0]!.label).toEqual({ fr: "Dos", en: "Rear" });
    await w.setProps({ modelValue: [{ ...back[0]!, label: { fr: "Dos" } }] });
    await fr.setValue("");
    expect(last(w)[0]!.label).toBeUndefined();
    expect(last(w)[0]!.name).toBe("back");
  });
});
