import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import {
  MAX_QUANTITY,
  type Collection,
  type ItemCollectionMembership,
} from "@/api/types";
import type { LotTarget } from "@/lib/lots";
import type { Schema } from "@/lib/schema";
import LotTargetPicker from "./LotTargetPicker.vue";

const ownership = fixtures.find((f) => f.name === "Ownership")!
  .schema as Schema;
const collection = { id: "c1", name: "Mes BD" } as Collection;
const membership = (
  lot_id: string,
  quantity: number,
  attributes: Record<string, unknown> = {},
): ItemCollectionMembership => ({
  collection,
  lot_id,
  quantity,
  attributes,
});

function mountPicker(
  lots: ItemCollectionMembership[],
  target: LotTarget = "",
  quantity = 1,
) {
  const w = mount(LotTargetPicker, {
    props: {
      lots,
      schema: ownership,
      target,
      quantity,
      "onUpdate:target": (v: LotTarget) => w.setProps({ target: v }),
      "onUpdate:quantity": (v: number) => w.setProps({ quantity: v }),
    },
    global: { plugins: [ElementPlus] },
  });
  return w;
}

describe("LotTargetPicker", () => {
  it("item absent de la collection : seulement le nombre d'exemplaires", () => {
    const w = mountPicker([], "new");
    expect(w.find("fieldset").exists()).toBe(false);
    expect(w.find('[data-test="lot-option"]').exists()).toBe(false);
    expect(w.find('[data-test="lot-option-new"]').exists()).toBe(false);
    expect(w.text()).toContain("Exemplaires à ajouter");
  });

  it("item déjà présent : un choix par lot, résumé de ses attributs, et un nouveau lot", () => {
    const w = mountPicker([
      membership("l1", 2, { condition: "good", photos: { condition: [] } }),
      membership("l2", 1),
    ]);
    expect(w.find("legend").text()).toBe(
      "Déjà dans cette collection, en 2 lots",
    );
    const options = w.findAll('[data-test="lot-option"]');
    expect(options).toHaveLength(2);
    expect(options[0]!.text()).toContain("Ajouter au lot de 2");
    expect(options[0]!.text()).toContain("État physique : Bon");
    // La galerie de photos n'entre pas dans le résumé.
    expect(options[0]!.text()).not.toContain("Photos");
    expect(options[1]!.text()).toContain("Sans détail");
    expect(w.find('[data-test="lot-option-new"]').text()).toContain(
      "Nouveau lot",
    );
  });

  it("émet le lot choisi, puis « new » pour un nouveau lot", async () => {
    const w = mountPicker([membership("l1", 2), membership("l2", 1)]);
    await w.findAll('[data-test="lot-option"] input')[1]!.setValue(true);
    expect(w.emitted("update:target")?.slice(-1)[0]).toEqual(["l2"]);
    await w.find('[data-test="lot-option-new"] input').setValue(true);
    expect(w.emitted("update:target")?.slice(-1)[0]).toEqual(["new"]);
    expect(
      (w.find('[data-test="lot-option-new"] input').element as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it("émet le nombre d'exemplaires saisi, borné de 1 au maximum", async () => {
    const w = mountPicker([], "new");
    const input = w.find("input");
    await input.setValue("4");
    await input.trigger("change");
    expect(w.emitted("update:quantity")?.slice(-1)[0]).toEqual([4]);
    await input.setValue("0");
    await input.trigger("change");
    expect(w.emitted("update:quantity")?.slice(-1)[0]).toEqual([1]);
    await input.setValue(String(MAX_QUANTITY + 1));
    await input.trigger("change");
    expect(w.emitted("update:quantity")?.slice(-1)[0]).toEqual([MAX_QUANTITY]);
  });
});
