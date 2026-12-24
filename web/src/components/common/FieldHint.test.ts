import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import type { SchemaField } from "@/lib/formFields";
import FieldHint from "./FieldHint.vue";

const text = (field: Partial<SchemaField>) =>
  mount(FieldHint, {
    props: { id: "h", field: { name: "a", label: "A", ...field } as never },
  });

describe("FieldHint", () => {
  it("montre l'aide, l'exemple et la mention d'un tiers, chacun s'il existe", () => {
    const w = text({ help: "Sans tirets", example: '["…"]', thirdParty: true });
    expect(w.attributes("id")).toBe("h");
    expect(w.findAll("small > span")).toHaveLength(3);
    expect(w.get('[data-test="field-help"]').text()).toBe("Sans tirets");
    expect(w.get("code").text()).toBe('["…"]');
    expect(text({ help: "Seule" }).findAll("small > span")).toHaveLength(1);
  });
});
