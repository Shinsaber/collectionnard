import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import DateField from "./DateField.vue";

function mountField(props: { modelValue: string; required?: boolean }) {
  return mount(DateField, {
    props: { label: "Retour prévu", ...props },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}

describe("DateField", () => {
  // Audit U-021 : un `change` par segment saisi au clavier enregistrait chaque étape.
  it("ne transmet la date qu'à la sortie du champ ou à Entrée, une fois", async () => {
    const w = mountField({ modelValue: "2026-11-05" });
    const input = w.get("input");
    expect(input.attributes("aria-label")).toBe("Retour prévu");
    await input.setValue("0002-11-20");
    await input.setValue("2027-11-20");
    expect(w.emitted("commit")).toBeUndefined();
    await input.trigger("keydown", { key: "Enter" });
    await input.trigger("blur");
    expect(w.emitted("commit")).toEqual([["2027-11-20"]]);
    await expectAccessible(w, "DateField");
    w.unmount();
  });

  it("transmet une date vidée, sauf si elle est requise", async () => {
    const free = mountField({ modelValue: "2026-11-05" });
    await free.get("input").setValue("");
    await free.get("input").trigger("blur");
    expect(free.emitted("commit")).toEqual([[""]]);
    free.unmount();

    const required = mountField({ modelValue: "2026-11-05", required: true });
    await required.get("input").setValue("");
    await required.get("input").trigger("blur");
    expect(required.emitted("commit")).toBeUndefined();
    expect(required.get("input").element.value).toBe("2026-11-05");
    required.unmount();
  });

  it("une date incomplète revient à la date enregistrée, sans rien transmettre", async () => {
    const w = mountField({ modelValue: "2026-11-05" });
    const input = w.get("input");
    await input.setValue("2027-11-20");
    Object.defineProperty(input.element, "validity", {
      value: { badInput: true },
    });
    await input.trigger("blur");
    expect(w.emitted("commit")).toBeUndefined();
    expect(input.element.value).toBe("2026-11-05");
    w.unmount();
  });

  it("une nouvelle date enregistrée remplace la saisie", async () => {
    const w = mountField({ modelValue: "2026-11-05" });
    await w.setProps({ modelValue: "2026-12-01" });
    expect(w.get("input").element.value).toBe("2026-12-01");
    await w.get("input").trigger("blur");
    expect(w.emitted("commit")).toBeUndefined();
    w.unmount();
  });
});
