import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import SchemaEnumLabels from "./SchemaEnumLabels.vue";

type EnumLabels = Record<string, Record<string, string>>;

// Valeurs du canal de diffusion (paquet tv) et leurs libellés.
const broadcaster = fixtures.find((f) => f.name === "Broadcaster")!.schema
  .properties as unknown as Record<
  string,
  { enum: string[]; "x-enum-labels": EnumLabels }
>;
const values = broadcaster.kind!.enum;
const labels = broadcaster.kind!["x-enum-labels"];

function mountTable(modelValue: EnumLabels) {
  return mount(SchemaEnumLabels, {
    props: { values, modelValue },
    global: { plugins: [ElementPlus] },
  });
}

const input = (w: ReturnType<typeof mountTable>, value: string, l: string) =>
  w.find(`input[aria-label="Libellé de « ${value} » en ${l}"]`);

describe("SchemaEnumLabels", () => {
  it("affiche une ligne par valeur et une colonne par langue", () => {
    const w = mountTable(labels);
    expect(w.findAll("tbody tr")).toHaveLength(values.length);
    expect(w.findAll("thead th").map((th) => th.text())).toEqual([
      "Valeur",
      "fr",
      "en",
    ]);
    expect((input(w, "cable", "fr").element as HTMLInputElement).value).toBe(
      "Câble",
    );
    expect((input(w, "cable", "en").element as HTMLInputElement).value).toBe(
      "Cable",
    );
  });

  it("laisse vide une valeur sans libellé, la valeur servant d'indication", () => {
    const w = mountTable({});
    const field = input(w, "streaming", "fr");
    expect((field.element as HTMLInputElement).value).toBe("");
    expect(field.attributes("placeholder")).toBe("streaming");
  });

  it("émet la table complète quand un libellé change", async () => {
    const w = mountTable(labels);
    await input(w, "tv", "fr").setValue("Télé");
    expect(w.emitted("update:modelValue")).toEqual([
      [{ ...labels, fr: { ...labels.fr, tv: "Télé" } }],
    ]);
  });

  it("retire la clé d'un libellé vidé", async () => {
    const w = mountTable(labels);
    await input(w, "web", "en").setValue("");
    const [[next]] = w.emitted("update:modelValue") as [[EnumLabels]];
    expect("web" in next.en!).toBe(false);
    expect(next.en).toEqual({
      tv: "TV",
      cable: "Cable",
      streaming: "Streaming",
    });
    expect(next.fr).toEqual(labels.fr);
  });

  it("conserve les langues hors du registre sans les afficher", async () => {
    const w = mountTable({ ...labels, de: { tv: "Fernsehen" } });
    expect(w.find('input[aria-label="Libellé de « tv » en de"]').exists()).toBe(
      false,
    );
    await input(w, "tv", "en").setValue("Television");
    const [[next]] = w.emitted("update:modelValue") as [[EnumLabels]];
    expect(next.de).toEqual({ tv: "Fernsehen" });
    expect(next.en!.tv).toBe("Television");
  });
});
