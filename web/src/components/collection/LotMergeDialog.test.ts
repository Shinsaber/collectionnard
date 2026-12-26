import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import type {
  Collection,
  CollectionItem,
  ItemCollectionMembership,
} from "@/api/types";
import type { Schema } from "@/lib/schema";
import LotMergeDialog from "./LotMergeDialog.vue";

// Audit Q-005 : remplacé par un bouchon dans le test de la page, ce dialogue n'était pas testé.
const api = vi.hoisted(() => ({ mergeLot: vi.fn(), collections: vi.fn() }));
vi.mock("@/api/client", () => ({
  collectionApi: { mergeLot: api.mergeLot },
  itemApi: { collections: api.collections },
  extractApiError: () => ({ message: "" }),
}));

const ownership = fixtures.find((f) => f.name === "Ownership")!
  .schema as Schema;
const lot = {
  id: "l1",
  collection_id: "c1",
  item_id: "i1",
  quantity: 2,
  attributes: { condition: "poor" },
  created_at: "",
  updated_at: "",
} satisfies CollectionItem;
const membership = (
  collectionId: string,
  lot_id: string,
  quantity: number,
  attributes: Record<string, unknown> = {},
): ItemCollectionMembership => ({
  collection: { id: collectionId, name: collectionId } as Collection,
  lot_id,
  quantity,
  attributes,
});

async function openDialog() {
  const w = mount(LotMergeDialog, {
    props: {
      collectionId: "c1",
      schema: ownership,
      lot,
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
const body = () => document.body;
const options = () =>
  [...body().querySelectorAll('[data-test="merge-option"]')] as HTMLElement[];
const submit = () =>
  body().querySelector('[data-test="merge-submit"]') as HTMLButtonElement;

enableAutoUnmount(afterEach);

describe("LotMergeDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    api.mergeLot.mockReset();
    api.collections
      .mockReset()
      .mockResolvedValue([
        membership("c1", "l1", 2, { condition: "poor" }),
        membership("c1", "l2", 3, { condition: "very_good" }),
        membership("c1", "l3", 1),
        membership("c2", "l9", 4),
      ]);
  });

  it("propose les autres lots du même item dans cette collection seulement", async () => {
    await openDialog();
    expect(api.collections).toHaveBeenCalledWith("i1");
    expect(body().textContent).toContain(
      "Les 2 exemplaires de ce lot rejoignent le lot choisi",
    );
    const texts = options().map((o) => o.textContent);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain("3 exemplaires");
    expect(texts[0]).toContain("État physique : Très bon");
    expect(texts[1]).toContain("1 exemplaire");
    expect(texts[1]).toContain("Sans détail");
    // Ni le lot lui-même, ni le lot d'une autre collection.
    expect(texts.join()).not.toContain("Mauvais");
    expect(texts.join()).not.toContain("4 exemplaires");
    expect(submit().disabled).toBe(true);
  });

  it("fusionne dans le lot choisi", async () => {
    api.mergeLot.mockResolvedValue({});
    const w = await openDialog();
    options()[1]!.querySelector("input")!.click();
    await flushPromises();
    expect(submit().disabled).toBe(false);
    submit().click();
    await flushPromises();
    expect(api.mergeLot).toHaveBeenCalledWith("c1", "l1", "l3");
    expect(w.emitted("done")).toHaveLength(1);
    expect(w.emitted("update:visible")?.slice(-1)[0]).toEqual([false]);
    expect(body().querySelector(".el-message--success")?.textContent).toContain(
      "Lots fusionnés",
    );
  });

  it("un lot seul de son item ne se fusionne pas", async () => {
    api.collections.mockResolvedValue([
      membership("c1", "l1", 2),
      membership("c2", "l9", 4),
    ]);
    await openDialog();
    expect(options()).toHaveLength(0);
    expect(body().textContent).toContain(
      "Cet item ne forme aucun autre lot dans cette collection.",
    );
    expect(submit().disabled).toBe(true);
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("des lots qui ne se chargent pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.collections.mockRejectedValueOnce(new Error("réseau"));
    await openDialog();
    expect(submit().disabled).toBe(true);
    await expectLoadErrorThenRetry(body(), "ne forme aucun autre lot");
    expect(options()).toHaveLength(2);
  });

  it("signale le refus de la fusion et garde le dialogue ouvert", async () => {
    api.mergeLot.mockRejectedValue(new Error("lots non fusionnables"));
    const w = await openDialog();
    options()[0]!.querySelector("input")!.click();
    await flushPromises();
    submit().click();
    await flushPromises();
    expect(api.mergeLot).toHaveBeenCalledWith("c1", "l1", "l2");
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("done")).toBeUndefined();
    expect(w.emitted("update:visible")).toBeUndefined();
  });

  it("oublie le choix précédent à la réouverture", async () => {
    const w = await openDialog();
    options()[0]!.querySelector("input")!.click();
    await flushPromises();
    await w.setProps({ visible: false });
    await flushPromises();
    await w.setProps({ visible: true });
    await flushPromises();
    expect(api.collections).toHaveBeenCalledTimes(2);
    expect(submit().disabled).toBe(true);
  });
});
