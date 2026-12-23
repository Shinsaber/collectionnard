import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import type { ItemType } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import UnlistedToggle from "./UnlistedToggle.vue";

const type = (name: string, unlisted: boolean) =>
  ({
    id: name,
    name,
    attributes_schema: {
      type: "object",
      ...(unlisted ? { "x-unlisted": true } : {}),
    },
  }) as unknown as ItemType;

function mountToggle(itemTypes: ItemType[], modelValue = false) {
  return mount(UnlistedToggle, {
    props: { modelValue, itemTypes },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}

describe("UnlistedToggle", () => {
  it("nomme les types masqués seulement, et émet le choix", async () => {
    const w = mountToggle([
      type("Série", false),
      type("Saison", true),
      type("Épisode", true),
    ]);
    expect(w.text()).toBe("Afficher aussi : Saison, Épisode");
    await expectAccessible(w, "UnlistedToggle");
    await w.find("input").setValue(true);
    expect(w.emitted("update:modelValue")).toEqual([[true]]);
    w.unmount();
  });

  it("abrège une longue liste", () => {
    const w = mountToggle(["A", "B", "C", "D", "E"].map((n) => type(n, true)));
    expect(w.text()).toBe("Afficher aussi : A, B et 3 autres types");
    w.unmount();
  });

  it("disparaît quand aucun type n'est masqué", () => {
    const w = mountToggle([type("Série", false)]);
    expect(w.find("input").exists()).toBe(false);
    w.unmount();
  });
});
