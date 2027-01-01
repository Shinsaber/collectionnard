import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElOption, ElSelect } from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import { MAX_UNFILTERED } from "@/lib/choices";
import ChoiceSelect from "./ChoiceSelect.vue";

const choices = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ value: i, label: `Choix ${i}` }));
const LONG = [
  { value: "ed", label: "Édition", hint: "Release" },
  ...choices(MAX_UNFILTERED),
];

function mountSelect(props: Record<string, unknown>) {
  return mount(ChoiceSelect, {
    props: { options: LONG, ...props },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}
type Wrapper = ReturnType<typeof mountSelect>;
const labels = (w: Wrapper) =>
  w.findAllComponents(ElOption).map((o) => o.props("label"));

describe("ChoiceSelect", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("ne prend de saisie que si la liste est longue", async () => {
    const w = mountSelect({ options: choices(MAX_UNFILTERED) });
    expect(w.findComponent(ElSelect).props("filterable")).toBe(false);
    expect(w.get("input").attributes("readonly")).toBeDefined();
    await w.setProps({ options: LONG });
    expect(w.findComponent(ElSelect).props("filterable")).toBe(true);
    expect(w.get("input").attributes("readonly")).toBeUndefined();
  });

  it("filtre en tapant, sans accents, le dit quand rien ne convient, puis remontre tout", async () => {
    vi.useFakeTimers();
    try {
      const w = mountSelect({});
      await w.get("input").trigger("click");
      const type = async (text: string) => {
        await w.get("input").setValue(text);
        await vi.advanceTimersByTimeAsync(500);
      };
      await type("edi");
      expect(labels(w)).toEqual(["Édition"]);
      await type("zzz");
      expect(labels(w)).toEqual([]);
      expect(document.body.textContent).toContain("Aucun choix ne correspond");
      w.findComponent(ElSelect).vm.$emit("visible-change", false);
      await vi.advanceTimersByTimeAsync(0);
      expect(labels(w)).toHaveLength(LONG.length);
    } finally {
      vi.useRealTimers();
    }
  });

  it("garde le libellé du choix fait pendant que la liste est filtrée", async () => {
    const w = mountSelect({ modelValue: "ed" });
    await flushPromises();
    const select = w.findComponent(ElSelect);
    (select.props("filterMethod") as (q: string) => void)("choix 3");
    await flushPromises();
    expect(labels(w)).toEqual(["Choix 3"]);
    expect(w.text()).toContain("Édition");
  });

  it("transmet attributs et événements ; choix multiples en étiquettes à retirer ; accessible", async () => {
    const changed = vi.fn();
    const w = mountSelect({
      multiple: true,
      modelValue: ["ed"],
      "aria-label": "Types",
      "onUpdate:modelValue": changed,
    });
    await flushPromises();
    await w.get('button[aria-label*="Édition"]').trigger("click");
    expect(changed).toHaveBeenCalledWith([]);
    await expectAccessible(w, "Choix multiples (ChoiceSelect)");
  });
});
