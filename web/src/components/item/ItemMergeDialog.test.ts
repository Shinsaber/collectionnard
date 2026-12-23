import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { expectAccessible } from "../../../tests/a11y";
import { answerConfirm } from "../../../tests/messageBox";
import type { Item, ItemMergeReport, ItemType } from "@/api/types";
import ItemMergePreview from "./ItemMergePreview.vue";
import ItemMergeDialog from "./ItemMergeDialog.vue";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  list: vi.fn(),
  merge: vi.fn(),
  itemTypes: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemApi: { get: api.get, list: api.list, merge: api.merge },
  itemTypeApi: { list: api.itemTypes },
  extractApiError: () => ({ message: "refusé" }),
}));

const fixture = fixtures.find((f) => f.name === "Volume")!;
const volume = {
  id: fixture.id,
  name: "Volume",
  attributes_schema: fixture.schema,
} as unknown as ItemType;
const tome = (id: string, attributes: Record<string, unknown>) =>
  ({
    id,
    item_type_id: volume.id,
    item_type: volume,
    attributes,
    created_at: "2026-01-02T00:00:00Z",
  }) as unknown as Item;
const open = tome("i1", { title: { fr: "Le Lotus bleu" }, number: 5 });
const found = tome("i2", { title: { fr: "Lotus bleu" }, number: 5 });

const report = (
  kept: string,
  over: Partial<ItemMergeReport> = {},
): ItemMergeReport => ({
  dry_run: true,
  kept_id: kept,
  retired_id: kept === "i1" ? "i2" : "i1",
  attributes: (kept === "i1" ? open : found).attributes,
  conflicts: ["title"],
  relations_moved: 3,
  relations_merged: 0,
  relations_removed: 0,
  lots: 1,
  reviews_moved: 0,
  reviews_removed: 1,
  articles: 0,
  recommendations: 0,
  proposals: 0,
  ...over,
});

const $ = <E extends HTMLElement = HTMLElement>(sel: string) =>
  document.body.querySelector<E>(sel);
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const click = async (el: HTMLElement | null) => {
  el!.click();
  await flushPromises();
};
const radio = (within: string, i: number) =>
  $$(`${within} input[type="radio"]`)[i] as HTMLInputElement;

async function openDialog() {
  const w = mount(ItemMergeDialog, {
    props: {
      itemId: "i1",
      visible: false,
      "onUpdate:visible": (v: boolean) => w.setProps({ visible: v }),
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}

/** Jusqu'à l'étape « Vérifier », l'autre fiche choisie. */
async function toPreview() {
  const w = await openDialog();
  await click(radio('[data-test="search-result"]', 0));
  await click($('[data-test="merge-next"]'));
  return w;
}

enableAutoUnmount(afterEach);

describe("ItemMergeDialog", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    api.get.mockResolvedValue(open);
    api.itemTypes.mockResolvedValue({ data: [volume], total: 1 });
    api.list.mockResolvedValue({ data: [open, found], total: 2 });
    api.merge.mockImplementation((id: string) => Promise.resolve(report(id)));
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("cherche d'office l'autre fiche, du même type, sans la fiche ouverte", async () => {
    await openDialog();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(api.list.mock.calls[0]![0]).toMatchObject({
      item_type_id: volume.id,
      search: expect.stringContaining("Le Lotus bleu"),
    });
    expect($$('[data-test="search-result"]')).toHaveLength(1);
    expect($('[data-test="search-status"]')?.textContent).toContain("1");
    expect($<HTMLButtonElement>('[data-test="merge-next"]')!.disabled).toBe(
      true,
    );
    await expectAccessible(document.body, "ItemMergeDialog, trouver");
  });

  it("montre ce qui change avant de fusionner, puis fusionne", async () => {
    const w = await toPreview();
    expect(api.merge).toHaveBeenCalledWith("i1", {
      item_id: "i2",
      dry_run: true,
    });
    expect(document.activeElement).toBe($('[data-test="merge-step"]'));
    const effects = $('[data-test="merge-effects"]')!.textContent!;
    expect(effects).toContain("3 relations");
    expect(effects).toContain("1 lot dans");
    expect(effects).toContain("1 avis supprimé");
    expect(effects).not.toContain("article");
    await expectAccessible(document.body, "ItemMergeDialog, vérifier");

    await click($('[data-test="merge-submit"]'));
    expect(api.merge).toHaveBeenLastCalledWith("i1", {
      item_id: "i2",
      attributes: undefined,
    });
    expect(w.emitted("merged")).toEqual([["i1"]]);
    expect(w.props("visible")).toBe(false);
  });

  it("envoie la valeur choisie d'un champ en désaccord", async () => {
    await toPreview();
    const field = '[data-test="conflict-title"]';
    expect($(field)!.textContent).toContain("FR : Le Lotus bleu");
    expect(radio(field, 0).checked).toBe(true);
    radio(field, 1).dispatchEvent(new Event("change"));
    await flushPromises();
    await click($('[data-test="merge-submit"]'));
    expect(api.merge.mock.calls.slice(-1)[0]![1].attributes).toEqual({
      title: { fr: "Lotus bleu" },
      number: 5,
    });
  });

  it("revient sur un choix sans rien envoyer de trop", async () => {
    await toPreview();
    const field = '[data-test="conflict-title"]';
    for (const i of [1, 0]) {
      radio(field, i).dispatchEvent(new Event("change"));
      await flushPromises();
    }
    await click($('[data-test="merge-submit"]'));
    expect(api.merge.mock.calls.slice(-1)[0]![1].attributes).toBeUndefined();
  });

  it("garde l'autre fiche : nouvel aperçu, et c'est elle qui reste", async () => {
    const w = await toPreview();
    await click(radio('[data-test="merge-keep"]', 1));
    expect(api.merge).toHaveBeenLastCalledWith("i2", {
      item_id: "i1",
      dry_run: true,
    });
    await click($('[data-test="merge-submit"]'));
    expect(w.emitted("merged")).toEqual([["i2"]]);
  });

  it("ignore un aperçu dépassé par un autre choix", async () => {
    await toPreview();
    let late!: (r: ItemMergeReport) => void;
    api.merge.mockImplementationOnce(
      () => new Promise<ItemMergeReport>((resolve) => (late = resolve)),
    );
    await click(radio('[data-test="merge-keep"]', 1));
    expect($<HTMLButtonElement>('[data-test="merge-submit"]')!.disabled).toBe(
      true,
    );
    await click(radio('[data-test="merge-keep"]', 0));
    late(report("i2", { conflicts: [], lots: 99 }));
    await flushPromises();
    expect($('[data-test="merge-effects"]')!.textContent).not.toContain("99");
    expect($<HTMLButtonElement>('[data-test="merge-submit"]')!.disabled).toBe(
      false,
    );
  });

  it("en échec, garde l'aperçu affiché et le dialogue ouvert", async () => {
    const w = await toPreview();
    api.merge.mockRejectedValue(new Error("x"));
    await click(radio('[data-test="merge-keep"]', 1));
    expect(radio('[data-test="merge-keep"]', 0).checked).toBe(true);
    await click($('[data-test="merge-submit"]'));
    expect(w.emitted("merged")).toBeUndefined();
    expect(w.props("visible")).toBe(true);
  });

  it("reste à la recherche si l'aperçu échoue, et la retrouve au retour", async () => {
    api.merge.mockRejectedValueOnce(new Error("x"));
    await toPreview();
    expect($('[data-test="merge-effects"]')).toBeNull();
    await click($('[data-test="merge-next"]'));
    expect($('[data-test="merge-effects"]')).not.toBeNull();
    await click($('[data-test="merge-back"]'));
    expect(radio('[data-test="search-result"]', 0).checked).toBe(true);
  });

  it("propose de réessayer quand la fiche ne se charge pas", async () => {
    api.get.mockRejectedValueOnce(new Error("x"));
    await openDialog();
    const alert = $('[role="alert"]')!;
    await click(alert.querySelector("button"));
    expect($$('[data-test="search-result"]')).toHaveLength(1);
  });

  it("demande confirmation avant de perdre le choix", async () => {
    const w = await toPreview();
    await click($$(".el-dialog__footer button")[0] as HTMLElement);
    await answerConfirm(true);
    await vi.waitFor(() => expect(w.props("visible")).toBe(false));
  });
});

describe("ItemMergePreview", () => {
  it("dit qu'il n'y a ni désaccord ni rien à déplacer", () => {
    const w = mount(ItemMergePreview, {
      props: {
        current: open,
        duplicate: found,
        keep: "i1",
        fromRetired: [],
        report: report("i1", {
          conflicts: [],
          relations_moved: 0,
          lots: 0,
          reviews_removed: 0,
        }),
      },
      global: { plugins: [ElementPlus] },
    });
    expect(w.get('[data-test="merge-conflicts"]').text()).toContain(
      "Aucune information contradictoire",
    );
    expect(w.get('[data-test="merge-effects"]').text()).toContain(
      "Rien d'autre",
    );
  });
});
