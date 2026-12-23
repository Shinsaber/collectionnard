import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import type { Collection } from "@/api/types";
import CollectionRadioList from "./CollectionRadioList.vue";

describe("CollectionRadioList", () => {
  it("une carte radio par collection, avec son type ; le choix est émis", async () => {
    const w = mount(CollectionRadioList, {
      attachTo: document.body,
      props: {
        modelValue: null,
        collections: [
          {
            id: "c1",
            name: "Mes BD",
            collection_type: {
              name: "Ownership",
              attributes_schema: { "x-title": { fr: "Possession" } },
            },
          },
          { id: "c2", name: "Envies" },
        ] as unknown as Collection[],
      },
    });
    expect(w.findAll("label").map((l) => l.text())).toEqual([
      "Mes BDPossession",
      "Envies?",
    ]);
    await w.find('input[value="c2"]').setValue();
    expect(w.emitted("update:modelValue")).toEqual([["c2"]]);
    await expectAccessible(w, "CollectionRadioList");
    w.unmount();
  });
});
