import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ItemSearchPicker from "@/components/collection/ItemSearchPicker.vue";
import { useMetaTypes } from "@/stores/metaTypes";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import {
  COMIC,
  FREAKS,
  freaksPlan,
  MANGA,
  NOVEL,
  ROUGE,
  UNIVERSE,
} from "../../../tests/fixtures/freaks-plan";
import { expectAccessible } from "../../../tests/a11y";
import { answerConfirm } from "../../../tests/messageBox";
import type { ExternalNode, ExternalPlan, Item } from "@/api/types";

vi.mock("@/api/client", () => ({
  extractApiError: () => ({ message: "" }),
  itemApi: { list: vi.fn(async () => ({ data: [], total: 0 })) },
  itemTypeApi: {
    list: async () => {
      const data = fixtures
        .filter((f) => f.id.startsWith("b"))
        .map((f) => ({ id: f.id, name: f.name, attributes_schema: f.schema }));
      return { data, total: data.length, page: 1, per_page: 100 };
    },
  },
}));

import ExternalPlacementDialog from "./ExternalPlacementDialog.vue";

const rouge = freaksPlan.nodes[3]!;

async function open(
  edition: ExternalNode | null,
  plan: ExternalPlan = freaksPlan,
) {
  await useMetaTypes().loadItemTypes();
  const w = mount(ExternalPlacementDialog, {
    props: { visible: true, plan, edition },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
const radios = () => [
  ...document.querySelectorAll<HTMLInputElement>(
    '[data-test="placement-option"] input',
  ),
];
const choose = async (value: string) => {
  const r = radios().find((x) => x.value === value)!;
  r.checked = true;
  r.dispatchEvent(new Event("change"));
  await flushPromises();
};
const apply = () =>
  document.querySelector<HTMLButtonElement>('[data-test="placement-apply"]')!;
const titleInput = () =>
  document.querySelector<HTMLInputElement>('input[id$="-title"]')!;
const type = async (text: string) => {
  titleInput().value = text;
  titleInput().dispatchEvent(new Event("input"));
  await flushPromises();
};

describe("ExternalPlacementDialog", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("propose les œuvres de l'aperçu, la nouvelle cochée d'office", async () => {
    const w = await open(rouge);
    expect(radios().map((r) => r.value)).toEqual([
      FREAKS,
      ROUGE,
      "new",
      "catalog",
    ]);
    expect(radios().find((r) => r.checked)!.value).toBe(ROUGE);
    expect(apply().disabled).toBe(true); // rien n'a changé
    await expectAccessible(document.body, "ExternalPlacementDialog");

    // L'œuvre choisie à la recherche : le serveur la connaît, rien à nommer.
    await choose(FREAKS);
    apply().click();
    await flushPromises();
    expect(w.emitted("save")).toEqual([[{}]]);
    expect(w.emitted("update:visible")).toEqual([[false]]);
  });

  it("nomme une nouvelle œuvre, d'un autre type s'il le faut", async () => {
    const w = await open(rouge);
    await choose("new");
    expect(titleInput().value).toBe("Rouge");
    await type("  ");
    expect(apply().disabled).toBe(true);
    await type(" L'étoile du soir ");
    const select = w.findComponent({ name: "ElSelect" });
    expect(select.props("modelValue")).toBe(COMIC);
    select.vm.$emit("update:modelValue", NOVEL);
    await flushPromises();
    apply().click();
    expect(w.emitted("save")).toEqual([
      [{ item_type_id: NOVEL, title: "L'étoile du soir" }],
    ]);
  });

  it("rattache à une œuvre du catalogue, cherchée parmi les seuls types d'œuvre", async () => {
    const w = await open(rouge);
    await choose("catalog");
    expect(apply().disabled).toBe(true);
    const picker = w.findComponent(ItemSearchPicker);
    expect(picker.props("allowedTypeIds")).toEqual([COMIC, MANGA, NOVEL]);
    picker.vm.$emit("update:selected", { id: "i1" } as Item);
    await flushPromises();
    apply().click();
    expect(w.emitted("save")).toEqual([[{ item_id: "i1" }]]);
  });

  it("change l'univers, ou s'en passe", async () => {
    const w = await open(null);
    expect(radios().map((r) => r.value)).toEqual([
      "universe:freaks squeele",
      "new",
      "catalog",
      "none",
    ]);
    await choose("catalog");
    expect(w.findComponent(ItemSearchPicker).props("allowedTypeIds")).toEqual([
      UNIVERSE,
    ]);
    await choose("new");
    await type("Label 619");
    apply().click();
    await choose("none");
    apply().click();
    expect(w.emitted("save")).toEqual([[{ title: "Label 619" }], [{}]]);
  });

  it("sans univers ni œuvre, part du titre de l'édition", async () => {
    const w = await open(null, {
      ...freaksPlan,
      nodes: freaksPlan.nodes.filter((n) => n.role !== "universe"),
    });
    expect(radios().find((r) => r.checked)!.value).toBe("none");
    await choose("new");
    expect(titleInput().value).toBe("Freaks' Squeele");
    w.unmount();

    await open(
      { ...rouge, parent: undefined },
      { ...freaksPlan, nodes: [{ ...rouge, parent: undefined }] },
    );
    expect(radios().some((r) => r.checked)).toBe(false);
    await choose("new");
    expect(titleInput().value).toBe("Rouge");
  });

  it("demande avant de perdre un choix", async () => {
    const w = await open(rouge);
    await choose("new");
    const cancel = [...document.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Annuler",
    )!;
    cancel.click();
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(w.emitted("update:visible")).toEqual([[false]]),
    );
    expect(w.emitted("save")).toBeUndefined();
  });
});
