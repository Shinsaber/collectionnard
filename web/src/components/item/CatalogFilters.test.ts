import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElSelect } from "element-plus";
import { describe, expect, it } from "vitest";
import type { ItemType } from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import CatalogFilters from "./CatalogFilters.vue";

type Schema = Record<string, unknown>;
type Props = InstanceType<typeof CatalogFilters>["$props"];

function itemType(name: string): ItemType {
  const f = fixtures.find((x) => x.name === name)!;
  return {
    id: f.id,
    name: f.name,
    attributes_schema: f.schema as Schema,
    display_order: 100,
    review_type_id: null,
    created_at: "",
    updated_at: "",
  };
}

const series = itemType("Series");
const volume = itemType("Volume");

async function mountFilters(props: Partial<Props> = {}) {
  const w = mount(CatalogFilters, {
    props: { itemTypes: [series, volume], attrs: {}, ...props },
    global: { plugins: [ElementPlus] },
  });
  // ElInput pose l'id de son champ après le montage.
  await flushPromises();
  return w;
}

/** Champ du tag, retrouvé par son libellé. */
function tagInput(w: Awaited<ReturnType<typeof mountFilters>>) {
  const label = w.findAll("label").find((l) => l.text() === "Tag")!;
  return w.find(`input[id="${label.attributes("for")}"]`);
}

/** Frappe sans validation (`setValue` déclencherait aussi `change`). */
async function type(input: ReturnType<typeof tagInput>, value: string) {
  (input.element as HTMLInputElement).value = value;
  await input.trigger("input");
}

describe("CatalogFilters", () => {
  it("demande un type avant les filtres d'attributs, puis montre ceux du schéma", async () => {
    const w = await mountFilters();
    expect(w.text()).toContain("Choisissez d'abord un type");
    expect(w.findComponent({ name: "ItemSearchFilters" }).exists()).toBe(false);

    await w.setProps({
      itemTypeId: series.id,
      schema: series.attributes_schema,
    });
    expect(w.text()).not.toContain("Choisissez d'abord un type");
    const labels = w.findAll("label").map((l) => l.text());
    expect(labels).toContain("Titre");
    expect(labels).toContain("Année de début");
  });

  it("propose les types par leur titre traduit et émet le type choisi, ou aucun", async () => {
    const w = await mountFilters();
    const select = w.findComponent(ElSelect);
    const options = select
      .findAllComponents({ name: "ElOption" })
      .map((o) => o.props("label"));
    expect(options).toEqual(["Série", "Tome"]);
    await select.vm.$emit("update:modelValue", volume.id);
    await select.vm.$emit("update:modelValue", "");
    expect(w.emitted("update:type")).toEqual([[volume.id], [undefined]]);
  });

  it("n'applique le tag qu'à la validation, rogné", async () => {
    const w = await mountFilters();
    const input = tagInput(w);
    await type(input, "  manga ");
    expect(w.emitted("update:tag")).toBeUndefined();
    await input.trigger("change");
    expect(w.emitted("update:tag")).toEqual([["manga"]]);
  });

  it("n'émet rien si le tag validé n'a pas changé", async () => {
    const w = await mountFilters({ tag: "manga" });
    const input = tagInput(w);
    expect((input.element as HTMLInputElement).value).toBe("manga");
    await type(input, "manga  ");
    await input.trigger("change");
    expect(w.emitted("update:tag")).toBeUndefined();
  });

  it("retire le tag quand le champ est vidé, et suit le tag venu du parent", async () => {
    const w = await mountFilters({ tag: "manga" });
    const input = tagInput(w);
    await type(input, "   ");
    await input.trigger("change");
    expect(w.emitted("update:tag")).toEqual([[undefined]]);

    await w.setProps({ tag: "seinen" });
    expect((input.element as HTMLInputElement).value).toBe("seinen");
  });

  it("transmet les filtres d'attributs au parent", async () => {
    const w = await mountFilters({
      itemTypeId: series.id,
      schema: series.attributes_schema,
    });
    await w
      .findComponent({ name: "ItemSearchFilters" })
      .vm.$emit("update:modelValue", { "attr.start_year.gte": ["2008"] });
    expect(w.emitted("update:attrs")).toEqual([
      [{ "attr.start_year.gte": ["2008"] }],
    ]);
  });
});
