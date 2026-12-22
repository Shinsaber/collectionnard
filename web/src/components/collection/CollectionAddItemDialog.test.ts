import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElMessageBox } from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { expectAccessible } from "../../../tests/a11y";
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
const noDetails: Schema = { type: "object", properties: {} };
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

async function openDialog(
  opts: {
    schema?: Schema;
    allowedTypeIds?: string[];
    transitions?: boolean;
  } = {},
) {
  const w = mount(CollectionAddItemDialog, {
    props: {
      collectionId: "c1",
      schema: opts.schema ?? ownership,
      allowedTypeIds: opts.allowedTypeIds,
      visible: false,
      "onUpdate:visible": (v: boolean) => w.setProps({ visible: v }),
    },
    global: {
      plugins: [ElementPlus],
      // Transitions réelles : `opened`, qui place le focus, vient à la fin de la sienne.
      ...(opts.transitions ? { stubs: { transition: false } } : {}),
    },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}
const body = () => document.body;
const searchInput = () =>
  body().querySelector('input[placeholder="Rechercher…"]') as HTMLInputElement;
async function search(text: string) {
  const input = searchInput();
  input.value = text;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter" }));
  await flushPromises();
}
const radios = () => [
  ...body().querySelectorAll<HTMLInputElement>(
    '[data-test="search-result"] input',
  ),
];
/** Au clavier : la flèche coche le radio (le navigateur émet `change`), Entrée valide. */
async function chooseAndConfirm(index: number) {
  const radio = radios()[index]!;
  radio.checked = true;
  radio.dispatchEvent(new Event("change"));
  await flushPromises();
  radio.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  await flushPromises();
}
const stepTitle = () =>
  body().querySelector('[data-test="add-step"]')!.textContent?.trim();
const nextButton = () =>
  body().querySelector<HTMLButtonElement>('[data-test="step-next"]')!;
async function clickNext() {
  nextButton().click();
  await flushPromises();
}
const lotOptions = () => body().querySelectorAll('[data-test="lot-option"]');
const footerButton = (text: string) =>
  [
    ...body().querySelectorAll<HTMLButtonElement>(".el-dialog__footer button"),
  ].find((b) => b.textContent?.trim() === text);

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
  afterEach(() => ElMessageBox.close());

  // Audit U-003 : un résultat ne se choisissait qu'à la souris (ligne d'ElTable) ; le parcours se fait au clavier.
  it("ajoute un item absent de la collection au clavier, étape par étape, focus sur chaque titre", async () => {
    api.addItem.mockResolvedValue({});
    const w = await openDialog();
    expect(stepTitle()).toBe("Étape 1 sur 3 · Trouver");
    expect(nextButton().disabled).toBe(true);
    await search("tintin");
    await expectAccessible(body(), "CollectionAddItemDialog");

    await chooseAndConfirm(1);
    expect(api.collections).toHaveBeenCalledWith("e2");
    expect(stepTitle()).toBe("Étape 2 sur 3 · Exemplaires");
    expect(document.activeElement).toBe(
      body().querySelector('[data-test="add-step"]'),
    );
    expect(
      body().querySelector('[data-test="chosen-item"]')?.textContent,
    ).toContain("4. Les Cigares du pharaon");
    expect(lotOptions()).toHaveLength(0);
    await expectAccessible(body(), "CollectionAddItemDialog");

    await clickNext();
    expect(stepTitle()).toBe("Étape 3 sur 3 · Détails");
    expect(body().textContent).toContain("État physique");
    expect(nextButton().textContent?.trim()).toBe("Ajouter");
    await expectAccessible(body(), "CollectionAddItemDialog");

    await clickNext();
    expect(api.addItem).toHaveBeenCalledWith("c1", {
      item_id: "e2",
      attributes: {},
      quantity: 1,
    });
    expect(api.updateLot).not.toHaveBeenCalled();
    expect(w.emitted("added")).toHaveLength(1);
    expect(w.emitted("update:visible")?.slice(-1)[0]).toEqual([false]);
  });

  it("à l'ouverture, le focus est dans la recherche", async () => {
    await openDialog({ transitions: true });
    // Le focus suit la transition d'ouverture : attendu, sans durée fixe (audit Q-034).
    await vi.waitFor(() => expect(document.activeElement).toBe(searchInput()));
  });

  it("item déjà présent : choisir le lot à augmenter fait de l'étape 2 la dernière", async () => {
    api.collections.mockResolvedValue([
      membership("c1", "l1", 2, { condition: "good" }),
      membership("c2", "l9", 1),
    ]);
    api.updateLot.mockResolvedValue({});
    const w = await openDialog();
    await search("lotus");
    await chooseAndConfirm(0);
    const options = lotOptions();
    expect(options).toHaveLength(1);
    expect(options[0]!.textContent).toContain("État physique : Bon");
    // Rien n'est choisi d'office.
    expect(nextButton().disabled).toBe(true);
    (options[0]!.querySelector("input") as HTMLInputElement).click();
    await flushPromises();
    expect(stepTitle()).toBe("Étape 2 sur 2 · Exemplaires");
    expect(nextButton().textContent?.trim()).toBe("Ajouter");
    await clickNext();
    expect(api.updateLot).toHaveBeenCalledWith("c1", "l1", {
      attributes: { condition: "good" },
      quantity: 3,
    });
    expect(api.addItem).not.toHaveBeenCalled();
    expect(w.emitted("added")).toHaveLength(1);
  });

  it("item déjà présent : un nouveau lot garde l'étape des détails", async () => {
    api.collections.mockResolvedValue([membership("c1", "l1", 2)]);
    api.addItem.mockResolvedValue({});
    await openDialog();
    await search("lotus");
    await chooseAndConfirm(0);
    (
      body().querySelector(
        '[data-test="lot-option-new"] input',
      ) as HTMLInputElement
    ).click();
    await flushPromises();
    expect(stepTitle()).toBe("Étape 2 sur 3 · Exemplaires");
    await clickNext();
    expect(stepTitle()).toBe("Étape 3 sur 3 · Détails");
    await clickNext();
    expect(api.addItem).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ item_id: "e1", quantity: 1 }),
    );
  });

  it("type de collection sans attributs : deux étapes, on ajoute depuis la deuxième", async () => {
    api.addItem.mockResolvedValue({});
    await openDialog({ schema: noDetails });
    expect(stepTitle()).toBe("Étape 1 sur 2 · Trouver");
    await search("tintin");
    await chooseAndConfirm(0);
    expect(stepTitle()).toBe("Étape 2 sur 2 · Exemplaires");
    await clickNext();
    expect(api.addItem).toHaveBeenCalledWith("c1", {
      item_id: "e1",
      attributes: {},
      quantity: 1,
    });
  });

  it("« Changer » revient à la recherche sans la perdre ; « Retour » recule d'une étape", async () => {
    await openDialog();
    await search("tintin");
    await chooseAndConfirm(1);
    await clickNext();
    expect(stepTitle()).toBe("Étape 3 sur 3 · Détails");
    footerButton("Retour")!.click();
    await flushPromises();
    expect(stepTitle()).toBe("Étape 2 sur 3 · Exemplaires");

    (
      body().querySelector('[data-test="change-item"]') as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(stepTitle()).toBe("Étape 1 sur 3 · Trouver");
    expect(searchInput().value).toBe("tintin");
    expect(radios()).toHaveLength(2);
    expect(radios()[1]!.checked).toBe(true);
    expect(footerButton("Retour")).toBeUndefined();
  });

  // Audit U-004 : une recherche sans résultat laissait actif le choix précédent, pour un item que plus rien
  // n'affichait.
  it("une recherche sans résultat efface le choix précédent et le dit", async () => {
    await openDialog();
    await search("tintin");
    const radio = radios()[1]!;
    radio.checked = true;
    radio.dispatchEvent(new Event("change"));
    await flushPromises();
    expect(nextButton().disabled).toBe(false);
    api.list.mockResolvedValue({ data: [], total: 0 });
    await search("aieauie");
    expect(radios()).toHaveLength(0);
    expect(nextButton().disabled).toBe(true);
    expect(
      body().querySelector('[data-test="search-status"]')?.textContent?.trim(),
    ).toBe("Aucun item ne correspond à « aieauie »");
  });

  it("type de collection limité : la recherche ne porte que sur les types permis", async () => {
    await openDialog({ allowedTypeIds: [volume.id] });
    expect(
      body().querySelector(".el-dialog__body .el-select")?.textContent,
    ).toContain("Tome");
    await search("tintin");
    expect(api.list).toHaveBeenCalledWith({
      search: "tintin",
      per_page: 10,
      item_type_id: volume.id,
    });
  });

  it("fermer après un choix demande confirmation ; sans choix, « Annuler » ferme", async () => {
    const w = await openDialog();
    await search("tintin");
    await chooseAndConfirm(0);
    footerButton("Annuler")!.click();
    await flushPromises();
    const box = body().querySelector(".el-message-box")!;
    expect(box.textContent).toContain("Fermer sans terminer ?");
    box
      .querySelector<HTMLButtonElement>(
        ".el-message-box__btns button:first-child",
      )!
      .click();
    await flushPromises();
    expect(w.emitted("update:visible")).toBeUndefined();

    footerButton("Annuler")!.click();
    await flushPromises();
    // La première boîte peut encore être là, en train de se fermer : on répond à la dernière ouverte.
    [
      ...body().querySelectorAll<HTMLButtonElement>(
        ".el-message-box__btns .el-button--danger",
      ),
    ]
      .slice(-1)[0]!
      .click();
    await flushPromises();
    expect(w.emitted("update:visible")?.slice(-1)[0]).toEqual([false]);

    // Rouvert : plus de choix, « Annuler » ferme sans rien demander.
    await w.setProps({ visible: true });
    await flushPromises();
    expect(stepTitle()).toBe("Étape 1 sur 3 · Trouver");
    const closes = w.emitted("update:visible")!.length;
    footerButton("Annuler")!.click();
    await flushPromises();
    expect(w.emitted("update:visible")).toHaveLength(closes + 1);
  });

  it("signale l'échec de l'ajout et garde le dialogue ouvert", async () => {
    api.addItem.mockRejectedValue(new Error("refusé"));
    const w = await openDialog({ schema: noDetails });
    await search("tintin");
    await chooseAndConfirm(0);
    await clickNext();
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("added")).toBeUndefined();
    expect(w.emitted("update:visible")).toBeUndefined();
  });

  it("signale l'échec du chargement des lots et reste sur la recherche", async () => {
    api.collections.mockRejectedValue(new Error("réseau"));
    await openDialog();
    await search("tintin");
    await chooseAndConfirm(0);
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(stepTitle()).toBe("Étape 1 sur 3 · Trouver");
  });
});
