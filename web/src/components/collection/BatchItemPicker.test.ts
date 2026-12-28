import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RelatedCollection } from "@/api/types";
import BatchItemPicker from "./BatchItemPicker.vue";

vi.mock("@/api/client", () => ({}));

const here = [{ id: "c1", name: "Ici", quantity: 1 }] as RelatedCollection[];
const candidate = (
  id: string,
  typeId: string,
  rank: number[] = [],
  place = id,
) => ({
  id,
  place,
  typeId,
  label: id,
  rank,
});

function mountPicker(
  candidates: ReturnType<typeof candidate>[],
  owned: string[] = [],
) {
  const w = mount(BatchItemPicker, {
    props: {
      candidates,
      owned: new Map(owned.map((id) => [id, here])),
      collectionId: "c1",
      modelValue: [] as string[],
      "onUpdate:modelValue": (v: string[]) => w.setProps({ modelValue: v }),
    },
    global: { plugins: [ElementPlus] },
  });
  return w;
}

describe("BatchItemPicker", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("sans rang, pas de champ de numéros ; une seule sorte, pas de case de groupe", () => {
    const w = mountPicker([candidate("a", "x"), candidate("b", "x")]);
    expect(w.find('[data-test="batch-ranks"]').exists()).toBe(false);
    expect(w.find('[data-test="batch-group"]').exists()).toBe(false);
    expect(w.findAll('[data-test="batch-item"]')).toHaveLength(2);
  });

  it("un groupe entièrement possédé se coche quand même par sa case, sans toucher aux autres", async () => {
    const w = mountPicker(
      [candidate("a", "x"), candidate("b", "y"), candidate("c", "y")],
      ["b", "c"],
    );
    await w.find('[data-test="batch-item"] input').setValue(true);
    const group = w.findAll('[data-test="batch-group"]')[1]!;
    await group.trigger("change");
    expect(w.props("modelValue")).toEqual(["a", "b", "c"]);
    await group.trigger("change");
    expect(w.props("modelValue")).toEqual(["a"]);
  });

  // Version 1.0, lot 8b : un tome et son collector occupent la même place.
  it("ne coche qu'une version par place, et dit les autres", async () => {
    const w = mountPicker(
      [
        candidate("Tome 1", "x", [1], "p1"),
        candidate("Tome 1 collector", "x", [1], "p1"),
        candidate("Tome 2", "x", [2], "p2"),
        candidate("Tome 2 collector", "x", [2], "p2"),
      ],
      ["Tome 2 collector"],
    );
    await w.find('[data-test="batch-missing"]').trigger("click");
    expect(w.props("modelValue")).toEqual(["Tome 1"]);
    expect(w.findAll('[data-test="batch-owned"]').map((n) => n.text())).toEqual(
      [
        "Autre version de « Tome 1 »",
        "Une autre version est déjà dans cette collection",
        "Déjà dans cette collection",
      ],
    );
  });
});
