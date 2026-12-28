import { mount } from "@vue/test-utils";
import ElementPlus, { ElOption, ElSelect } from "element-plus";
import { describe, expect, it } from "vitest";
import type { ItemType } from "@/api/types";
import GroupBySelect from "./GroupBySelect.vue";

const edition = {
  id: "edition",
  name: "Edition",
  attributes_schema: { "x-title": { fr: "Édition" } },
} as unknown as ItemType;

function mountSelect(options: ItemType[]) {
  return mount(GroupBySelect, {
    props: { options, modelValue: "none" },
    global: { plugins: [ElementPlus] },
  });
}

describe("GroupBySelect", () => {
  it("propose la liste simple et un choix par type de parent", () => {
    const w = mountSelect([edition]);
    expect(w.findAllComponents(ElOption).map((o) => o.props("label"))).toEqual([
      "Sans regroupement",
      "Par : Édition",
    ]);
    w.findComponent(ElSelect).vm.$emit("update:modelValue", "edition");
    expect(w.emitted("update:modelValue")).toEqual([["edition"]]);
  });

  it("ne montre rien quand rien ne regroupe la collection", () => {
    expect(mountSelect([]).findComponent(ElSelect).exists()).toBe(false);
  });
});
