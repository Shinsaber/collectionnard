import { mount } from "@vue/test-utils";
import ElementPlus, { ElSelect } from "element-plus";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import {
  defaultFeatures,
  emptyField,
  type SchemaField,
} from "./schemaBuilderTypes";
import SchemaListConstraints from "./SchemaListConstraints.vue";

async function mountList(field: Partial<SchemaField> = {}) {
  const w = mount(SchemaListConstraints, {
    props: {
      field: { ...emptyField(), key: "isbn", type: "array", ...field },
      features: defaultFeatures,
    },
    global: { plugins: [ElementPlus] },
  });
  await nextTick();
  return w;
}
type List = Awaited<ReturnType<typeof mountList>>;
const last = (w: List) => w.emitted("update:field")?.slice(-1)[0]?.[0];
const input = (w: List, label: string) =>
  w.get(
    `#${w
      .findAll("label")
      .find((l) => l.text() === label)!
      .attributes("for")}`,
  );

describe("SchemaListConstraints", () => {
  it("règle le motif d'une valeur, le nombre de valeurs et les doublons", async () => {
    const w = await mountList({ itemsExtra: { minLength: 2 } });
    await input(w, "Motif d'une valeur (regex)").setValue("^[0-9]+$");
    expect(last(w)).toEqual({
      itemsExtra: { minLength: 2, pattern: "^[0-9]+$" },
    });
    await w.setProps({
      field: {
        ...w.props("field"),
        itemsExtra: { minLength: 2, pattern: "^[0-9]+$" },
      },
    });
    await input(w, "Motif d'une valeur (regex)").setValue("");
    expect(last(w)).toEqual({ itemsExtra: { minLength: 2 } });
    await input(w, "Nombre min. de valeurs").setValue("1");
    expect(last(w)).toEqual({ minItems: 1 });
    await input(w, "Nombre max. de valeurs").setValue("3");
    expect(last(w)).toEqual({ maxItems: 3 });
    await w.get('[data-test="unique-items"] input').setValue(true);
    expect(last(w)).toEqual({ uniqueItems: true });
  });

  it("une autre nature de valeur perd les choix, le motif et l'identifiant d'un texte", async () => {
    const w = await mountList({ enum: ["a"], identifier: true });
    w.getComponent(ElSelect).vm.$emit("update:modelValue", "integer");
    expect(last(w)).toEqual({
      itemsType: "integer",
      enum: null,
      enumLabels: null,
      itemsExtra: {},
      identifier: false,
    });
    const numbers = await mountList({ itemsType: "integer" });
    expect(numbers.text()).not.toContain("Motif d'une valeur");
  });

  it("une liste d'objets garde sa nature, sous son nom", async () => {
    const w = await mountList({ itemsType: "object" });
    expect(w.getComponent(ElSelect).text()).toContain("Objet");
  });
});
