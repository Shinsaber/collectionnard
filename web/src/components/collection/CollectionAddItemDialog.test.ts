import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import ScanButton from "@/components/common/ScanButton.vue";
import type {
  Collection,
  Item,
  ItemCollectionMembership,
  ItemType,
} from "@/api/types";
import type { Schema } from "@/lib/schema";
import CollectionAddItemDialog from "./CollectionAddItemDialog.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  collections: vi.fn(),
  addItem: vi.fn(),
  updateLot: vi.fn(),
  itemTypes: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemApi: { list: api.list, collections: api.collections },
  collectionApi: { addItem: api.addItem, updateLot: api.updateLot },
  itemTypeApi: { list: api.itemTypes },
  uploadApi: {},
  extractApiError: () => ({ message: "" }),
}));

const fixture = (name: string) => fixtures.find((f) => f.name === name)!;
const itemType = (name: string): ItemType => ({
  id: fixture(name).id,
  name,
  attributes_schema: fixture(name).schema,
  display_order: 100,
  review_type_id: null,
  created_at: "",
  updated_at: "",
});
const volume = itemType("Volume");
const film = itemType("Film");
const ownership = fixture("Ownership").schema as Schema;
const tome = (id: string, number: number, title: string) =>
  ({
    id,
    item_type_id: volume.id,
    item_type: volume,
    attributes: { number, title },
    tags: [],
  }) as unknown as Item;
const lotus = tome("e1", 5, "Le Lotus bleu");
const cigares = tome("e2", 4, "Les Cigares du pharaon");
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

async function openDialog(allowedTypeIds?: string[]) {
  const w = mount(CollectionAddItemDialog, {
    props: {
      collectionId: "c1",
      schema: ownership,
      allowedTypeIds,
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
type W = Awaited<ReturnType<typeof openDialog>>;
const body = () => document.body;
async function search(text: string) {
  const input = body().querySelector(
    'input[placeholder="Rechercher…"]',
  ) as HTMLInputElement;
  input.value = text;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter" }));
  await flushPromises();
}
const rows = () =>
  [
    ...body().querySelectorAll(".el-table__body-wrapper .el-table__row"),
  ] as HTMLElement[];
async function choose(index: number) {
  rows()[index]!.querySelector("td")!.click();
  await flushPromises();
}
const addButton = () =>
  [...body().querySelectorAll(".el-dialog__footer button")].find(
    (b) => b.textContent?.trim() === "Ajouter",
  ) as HTMLButtonElement;
const contextForm = () => body().textContent?.includes("Attributs contextuels");

enableAutoUnmount(afterEach);

describe("CollectionAddItemDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue({ data: [lotus, cigares], total: 2 });
    api.collections.mockResolvedValue([]);
    api.itemTypes.mockResolvedValue({
      data: [volume, film],
      total: 2,
      total_pages: 1,
    });
  });

  it("cherche dans le catalogue et liste les résultats avec leur type", async () => {
    await openDialog();
    expect(addButton().disabled).toBe(true);
    await search("tintin");
    expect(api.list).toHaveBeenCalledWith({ search: "tintin", per_page: 10 });
    expect(rows().map((r) => r.textContent)).toEqual([
      "Tome5. Le Lotus bleu",
      "Tome4. Les Cigares du pharaon",
    ]);
  });

  it("ajoute un item absent de la collection dans un nouveau lot, avec ses attributs", async () => {
    api.addItem.mockResolvedValue({});
    const w = await openDialog();
    await search("tintin");
    await choose(1);
    expect(api.collections).toHaveBeenCalledWith("e2");
    expect(body().querySelector('[data-test="lot-option"]')).toBeNull();
    expect(contextForm()).toBe(true);
    expect(addButton().disabled).toBe(false);
    addButton().click();
    await flushPromises();
    expect(api.addItem).toHaveBeenCalledWith("c1", {
      item_id: "e2",
      attributes: {},
      quantity: 1,
    });
    expect(api.updateLot).not.toHaveBeenCalled();
    expect(w.emitted("added")).toHaveLength(1);
    expect(w.emitted("update:visible")?.slice(-1)[0]).toEqual([false]);
  });

  it("item déjà présent : demande quel lot augmenter, puis l'augmente", async () => {
    api.collections.mockResolvedValue([
      membership("c1", "l1", 2, { condition: "good" }),
      membership("c2", "l9", 1),
    ]);
    api.updateLot.mockResolvedValue({});
    const w = await openDialog();
    await search("lotus");
    await choose(0);
    const options = body().querySelectorAll('[data-test="lot-option"]');
    expect(options).toHaveLength(1);
    expect(options[0]!.textContent).toContain("État physique : Bon");
    // Rien n'est choisi d'office, et les attributs d'un nouveau lot n'ont pas lieu d'être.
    expect(addButton().disabled).toBe(true);
    expect(contextForm()).toBe(false);
    (options[0]!.querySelector("input") as HTMLInputElement).click();
    await flushPromises();
    addButton().click();
    await flushPromises();
    expect(api.updateLot).toHaveBeenCalledWith("c1", "l1", {
      attributes: { condition: "good" },
      quantity: 3,
    });
    expect(api.addItem).not.toHaveBeenCalled();
    expect(w.emitted("added")).toHaveLength(1);
  });

  it("item déjà présent : un nouveau lot reste possible, avec ses propres attributs", async () => {
    api.collections.mockResolvedValue([membership("c1", "l1", 2)]);
    api.addItem.mockResolvedValue({});
    await openDialog();
    await search("lotus");
    await choose(0);
    (
      body().querySelector(
        '[data-test="lot-option-new"] input',
      ) as HTMLInputElement
    ).click();
    await flushPromises();
    expect(contextForm()).toBe(true);
    addButton().click();
    await flushPromises();
    expect(api.addItem).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ item_id: "e1", quantity: 1 }),
    );
  });

  it("type de collection limité : la recherche ne porte que sur les types permis", async () => {
    await openDialog([volume.id]);
    const select = body().querySelector(".el-dialog__body .el-select");
    expect(select?.textContent).toContain("Tome");
    await search("tintin");
    expect(api.list).toHaveBeenCalledWith({
      search: "tintin",
      per_page: 10,
      item_type_id: volume.id,
    });
  });

  it("sans limite de type, pas de sélecteur de type", async () => {
    await openDialog([]);
    expect(body().querySelector(".el-dialog__body .el-select")).toBeNull();
    expect(api.itemTypes).not.toHaveBeenCalled();
  });

  it("cherche le code-barres lu par le scanner", async () => {
    const w = await openDialog();
    w.findComponent(ScanButton).vm.$emit("detected", "9782203001169", "ean_13");
    await flushPromises();
    expect(api.list).toHaveBeenCalledWith({
      search: "9782203001169",
      per_page: 10,
    });
    expect(
      (
        body().querySelector(
          'input[placeholder="Rechercher…"]',
        ) as HTMLInputElement
      ).value,
    ).toBe("9782203001169");
  });

  it("signale l'échec de la recherche", async () => {
    api.list.mockRejectedValue(new Error("réseau"));
    await openDialog();
    await search("tintin");
    expect(body().querySelector(".el-message--error")?.textContent).toContain(
      "Recherche impossible",
    );
    expect(rows()).toHaveLength(0);
  });

  // Audit U-004 : une recherche sans résultat retire le tableau sans qu'Element Plus efface
  // la ligne choisie ; « Ajouter » restait actif pour un item que plus rien n'affichait.
  it("une recherche sans résultat efface le choix précédent et le dit", async () => {
    await openDialog();
    await search("tintin");
    await choose(1);
    expect(addButton().disabled).toBe(false);
    api.list.mockResolvedValue({ data: [], total: 0 });
    await search("aieauie");
    expect(rows()).toHaveLength(0);
    expect(addButton().disabled).toBe(true);
    expect(contextForm()).toBe(false);
    expect(body().querySelector('[role="status"]')?.textContent?.trim()).toBe(
      "Aucun item ne correspond à « aieauie »",
    );
  });

  it("signale l'échec de l'ajout et garde le dialogue ouvert", async () => {
    api.addItem.mockRejectedValue(new Error("refusé"));
    const w: W = await openDialog();
    await search("tintin");
    await choose(0);
    addButton().click();
    await flushPromises();
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("added")).toBeUndefined();
    expect(w.emitted("update:visible")).toBeUndefined();
  });
});
