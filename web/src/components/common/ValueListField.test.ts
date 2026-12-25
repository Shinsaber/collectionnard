import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { expectAccessible } from "../../../tests/a11y";
import ScanButton from "./ScanButton.vue";
import ValueListField from "./ValueListField.vue";

const ISBN = { type: "string", pattern: "^97[89][0-9]{10}$" };

function mountList(
  modelValue: unknown,
  items: Record<string, unknown> = ISBN,
  props: Record<string, unknown> = {},
) {
  const w = mount(ValueListField, {
    props: {
      id: "isbn",
      label: "ISBN",
      items,
      modelValue,
      "onUpdate:modelValue": (v: unknown) => w.setProps({ modelValue: v }),
      ...props,
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  return w;
}
type List = ReturnType<typeof mountList>;
const values = (w: List) => w.props("modelValue");
async function type(w: List, text: string, end: "keydown.enter" | "blur") {
  await w.get("input").setValue(text);
  await w.get("input").trigger(end);
}

describe("ValueListField", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("ajoute à Entrée et à la sortie du champ, retire par la croix", async () => {
    const w = mountList(undefined);
    expect(w.find('[data-test="value-list"]').exists()).toBe(false);
    await type(w, " 9782723433358 ", "keydown.enter");
    await type(w, "9782723488525", "blur");
    expect(values(w)).toEqual(["9782723433358", "9782723488525"]);
    expect((w.get("input").element as HTMLInputElement).value).toBe("");
    expect(w.emitted("blur")).toHaveLength(1);

    await w.get('[aria-label="Retirer 9782723433358"]').trigger("click");
    expect(values(w)).toEqual(["9782723488525"]);
    expect(document.activeElement).toBe(w.get("input").element);
    await w.get("li button").trigger("click");
    expect(values(w)).toBeUndefined();
  });

  it("ignore une valeur déjà là, en lit plusieurs collées", async () => {
    const w = mountList(["fr"], { type: "string" });
    await type(w, "fr", "keydown.enter");
    expect(w.emitted("update:modelValue")).toBeUndefined();
    await type(w, "en; fr;de", "keydown.enter");
    expect(values(w)).toEqual(["fr", "en", "de"]);
  });

  it("garde et signale une valeur refusée ; Retour arrière la reprend", async () => {
    const w = mountList(["9782723433358"]);
    await type(w, "978", "keydown.enter");
    const tags = w.findAll("li > span");
    expect(tags[0]!.classes()).not.toContain("ring-danger");
    expect(tags[1]!.classes()).toContain("ring-danger");
    await w.get("input").trigger("keydown.backspace");
    expect((w.get("input").element as HTMLInputElement).value).toBe("978");
    expect(values(w)).toEqual(["9782723433358"]);
    // Champ rempli : Retour arrière n'efface que du texte.
    await w.get("input").trigger("keydown.backspace");
    expect(values(w)).toEqual(["9782723433358"]);
  });

  it("lit des nombres, virgule comprise, et garde un texte pour le signaler", async () => {
    const w = mountList(undefined, { type: "number" });
    expect(w.get("input").attributes("inputmode")).toBe("decimal");
    await type(w, "12,5; x", "keydown.enter");
    expect(values(w)).toEqual([12.5, "x"]);
  });

  it("champ vide : Entrée reste au formulaire", async () => {
    const w = mountList(undefined);
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      cancelable: true,
    });
    w.get("input").element.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("un identifiant se scanne ; la saisie annonce son erreur", async () => {
    const w = mountList(["9782723433358"], ISBN, {
      scan: true,
      numeric: true,
      control: { "aria-invalid": "true", "aria-label": "ISBN" },
    });
    expect(w.get("input").attributes("inputmode")).toBe("numeric");
    expect(w.get("input").attributes("aria-invalid")).toBe("true");
    w.getComponent(ScanButton).vm.$emit("detected", "9782723488525");
    await nextTick();
    expect(values(w)).toEqual(["9782723433358", "9782723488525"]);
    await expectAccessible(w, "ValueListField");
  });
});
