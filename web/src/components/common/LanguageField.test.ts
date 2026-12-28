import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElOption, ElSelect } from "element-plus";
import { beforeEach, describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import LanguageField from "./LanguageField.vue";

function mountField(modelValue: unknown, props: Record<string, unknown> = {}) {
  return mount(LanguageField, {
    props: { id: "langue", modelValue, ...props },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}
type Field = ReturnType<typeof mountField>;
const names = (w: Field) =>
  w.findAllComponents(ElOption).map((o) => String(o.props("label")));
const last = (w: Field) => w.emitted("update:modelValue")!.slice(-1)[0]![0];

describe("LanguageField", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("montre les langues choisies par leur nom, la liste complète à l'ouverture", async () => {
    const w = mountField(["fr", "en"], { multiple: true });
    await flushPromises();
    expect(names(w)).toEqual(["Français", "Anglais"]);
    expect(w.text()).toContain("Français");

    await w.get("input").trigger("focus");
    expect(names(w).length).toBeGreaterThan(150);
    expect(names(w)).toContain("Japonais");
    await w.get("input").trigger("blur");
    expect(w.emitted("blur")).toBeTruthy();
  });

  it("cherche sans accents ni casse, puis remontre tout", async () => {
    const w = mountField("ja");
    const select = w.findComponent(ElSelect);
    await select.vm.$emit("visible-change", true);
    (select.props("filterMethod") as (q: string) => void)("NEERL");
    await flushPromises();
    expect(names(w)).toEqual(["Néerlandais"]);
    await select.vm.$emit("visible-change", false);
    expect(names(w).length).toBeGreaterThan(150);
  });

  it("émet un code, une liste, ou rien quand tout est retiré", async () => {
    const one = mountField("ja");
    const select = one.findComponent(ElSelect);
    await select.vm.$emit("update:modelValue", "ko");
    expect(last(one)).toBe("ko");
    await select.vm.$emit("update:modelValue", undefined);
    expect(last(one)).toBeUndefined();

    const many = mountField(["fr"], { multiple: true });
    const list = many.findComponent(ElSelect);
    await list.vm.$emit("update:modelValue", ["fr", "en"]);
    expect(last(many)).toEqual(["fr", "en"]);
    await list.vm.$emit("update:modelValue", []);
    expect(last(many)).toBeUndefined();
  });

  it("annonce l'erreur du champ ; accessible", async () => {
    const w = mountField(undefined, {
      control: { "aria-invalid": "true", "aria-required": "true" },
    });
    const label = document.createElement("label");
    label.htmlFor = "langue";
    label.textContent = "Langue";
    document.body.prepend(label);
    await flushPromises();
    expect(w.get("input").attributes("aria-invalid")).toBe("true");
    await expectAccessible(w, "Langue (LanguageField)");
  });
});
