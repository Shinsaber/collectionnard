import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { expectAccessible } from "../../../tests/a11y";
import { answerConfirm } from "../../../tests/messageBox";
import type { Collection } from "@/api/types";
import type { BatchCandidate } from "@/lib/batch";
import BatchAddDialog from "./BatchAddDialog.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  addItems: vi.fn(),
  ownedAmong: vi.fn(),
  itemTypes: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemApi: { ownedAmong: api.ownedAmong },
  collectionApi: { list: api.list, addItems: api.addItems },
  itemTypeApi: { list: api.itemTypes },
  uploadApi: {},
  extractApiError: () => ({ message: "" }),
}));

const ownership = fixtures.find((f) => f.name === "Ownership")!.schema;
const collection = (id: string, name: string, item_type_ids: string[] = []) =>
  ({
    id,
    name,
    item_type_ids,
    collection_type_id: "d1",
    collection_type: {
      id: "d1",
      name: "Ownership",
      attributes_schema: ownership,
    },
  }) as unknown as Collection;
const tomes: BatchCandidate[] = Array.from({ length: 15 }, (_, i) => ({
  id: `t${i + 1}`,
  typeId: "volume",
  label: `Tome ${i + 1}`,
  rank: [i + 1],
}));
const person: BatchCandidate = {
  id: "p1",
  typeId: "person",
  label: "Autrice",
  rank: [],
};

const body = () => document.body;
const el = <T extends HTMLElement>(name: string) =>
  body().querySelector<T>(`[data-test="${name}"]`)!;
async function click(target: HTMLElement) {
  target.click();
  await flushPromises();
}
const boxes = () => [
  ...body().querySelectorAll<HTMLInputElement>(
    '[data-test="batch-item"] input',
  ),
];
const checked = () =>
  boxes()
    .filter((b) => b.checked)
    .map((b) => b.value);

async function open(
  candidates: BatchCandidate[] = tomes,
  props: {
    preselect?: boolean;
    into?: Collection;
    wishlists?: boolean;
  } = {},
) {
  const w = mount(BatchAddDialog, {
    props: {
      visible: false,
      candidates,
      ...props,
      "onUpdate:visible": (v: boolean) => w.setProps({ visible: v }),
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}
async function choose(id: string) {
  await click(
    body().querySelector<HTMLInputElement>(
      `input[type="radio"][value="${id}"]`,
    )!,
  );
  await click(el("batch-next"));
}
async function ranks(text: string) {
  const input = body().querySelector<HTMLInputElement>(
    '[data-test="batch-ranks-input"]',
  )!;
  input.value = text;
  input.dispatchEvent(new Event("input"));
  await flushPromises();
  body()
    .querySelector<HTMLFormElement>('[data-test="batch-ranks"]')!
    .dispatchEvent(new Event("submit", { cancelable: true }));
  await flushPromises();
}

enableAutoUnmount(afterEach);

describe("BatchAddDialog", () => {
  beforeEach(() => {
    body().innerHTML = "";
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue({
      data: [
        collection("c1", "Mes mangas"),
        collection("c2", "Films", ["film"]),
      ],
    });
    api.addItems.mockResolvedValue({ count: 12 });
    api.ownedAmong.mockResolvedValue([
      {
        item_id: "t3",
        collections: [{ id: "c1", name: "Mes mangas", quantity: 2 }],
      },
      {
        item_id: "t4",
        collections: [{ id: "c9", name: "Chez mes parents", quantity: 1 }],
      },
    ]);
  });

  it("« 1-12, 15 » coche ce qui manque et l'ajoute avec des détails communs", async () => {
    const w = await open();
    expect(el("batch-step").textContent).toContain("Étape 1 sur 3");
    // Une collection qui n'accepte aucun de ces items n'est pas proposée.
    expect(body().querySelectorAll('input[type="radio"]')).toHaveLength(1);
    expect(el<HTMLButtonElement>("batch-next").disabled).toBe(true);
    await expectAccessible(body(), "BatchAddDialog");

    await choose("c1");
    expect(document.activeElement).toBe(el("batch-step"));
    // Tout ce qui manque est coché d'office ; le tome 3, déjà là, est signalé.
    expect(checked()).toHaveLength(14);
    expect(checked()).not.toContain("t3");
    const notes = [...body().querySelectorAll('[data-test="batch-owned"]')].map(
      (n) => n.textContent?.trim(),
    );
    expect(notes).toEqual([
      "Déjà dans cette collection, en 2 exemplaires",
      "Dans : Chez mes parents",
    ]);
    await expectAccessible(body(), "BatchAddDialog");

    await ranks("1-12, 15");
    expect(checked()).toEqual(
      [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15].map((n) => `t${n}`),
    );
    expect(el("batch-count").textContent).toContain("12 sur 15 cochés");
    // Cocher à la main un item déjà présent : un lot de plus, dans l'ordre affiché.
    await click(boxes()[2]!);
    await click(el("batch-next"));
    expect(el("batch-next").textContent).toContain("Ajouter 13 items");
    await expectAccessible(body(), "BatchAddDialog");
    await click(el("batch-next"));
    expect(api.addItems).toHaveBeenCalledWith("c1", {
      item_ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15].map((n) => `t${n}`),
      attributes: {},
      quantity: 1,
    });
    expect(w.emitted("added")).toHaveLength(1);
    expect(w.props("visible")).toBe(false);
  });

  it("dit un numéro illisible ou absent, sans toucher aux cases", async () => {
    await open();
    await choose("c1");
    await ranks("tome 3");
    expect(el("batch-ranks-hint").textContent).toContain("Numéros illisibles");
    await ranks("40");
    expect(el("batch-ranks-hint").textContent).toContain("Aucun item");
    expect(checked()).toHaveLength(14);
    await click(el("batch-none"));
    expect(checked()).toHaveLength(0);
    expect(el<HTMLButtonElement>("batch-next").disabled).toBe(true);
    await click(el("batch-missing"));
    expect(checked()).toHaveLength(14);
  });

  it("fin d'un import : rien de coché d'office, une case par sorte d'item", async () => {
    await open([person, ...tomes.slice(0, 3)], { preselect: false });
    await choose("c1");
    expect(checked()).toEqual([]);
    expect(el("batch-ranks")).not.toBeNull();
    const groups = body().querySelectorAll<HTMLInputElement>(
      '[data-test="batch-group"]',
    );
    expect(groups).toHaveLength(2);
    await click(groups[1]!);
    expect(checked()).toEqual(["t1", "t2"]); // t3 est déjà dans la collection
    expect(groups[1]!.indeterminate).toBe(true);
    await click(groups[1]!);
    expect(checked()).toEqual([]);
  });

  it("une collection qui choisit ses types écarte les autres items, le dit, et coche le reste", async () => {
    api.list.mockResolvedValue({
      data: [collection("c3", "Tomes seulement", ["volume"])],
    });
    await open([person, ...tomes.slice(0, 2)], { preselect: false });
    await choose("c3");
    expect(el("batch-refused").textContent).toContain("1 item est laissé");
    expect(checked()).toEqual(["t1", "t2"]);
  });

  it("au-delà de 500 cochés, demande d'en décocher", async () => {
    const many = Array.from({ length: 501 }, (_, i) => ({
      ...tomes[0]!,
      id: `m${i}`,
      rank: [],
    }));
    await open(many);
    expect(api.ownedAmong).toHaveBeenCalledTimes(2); // deux paquets
    await choose("c1");
    expect(el("batch-too-many").textContent).toContain("500 au plus");
    expect(el<HTMLButtonElement>("batch-next").disabled).toBe(true);
  });

  it("aucune collection n'accepte ces items", async () => {
    api.list.mockResolvedValue({ data: [collection("c2", "Films", ["film"])] });
    await open();
    expect(el("batch-no-collection")).not.toBeNull();
  });

  it("chargement en échec : « Réessayer » ; ajout refusé : le dialogue reste", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await open();
    const retry = [...body().querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Réessayer"),
    )!;
    await click(retry);
    api.addItems.mockRejectedValue(new Error("refusé"));
    await choose("c1");
    await click(el("batch-next"));
    await click(el("batch-next"));
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.props("visible")).toBe(true);
    expect(w.emitted("added")).toBeUndefined();
  });

  it("« Retour » garde le choix ; fermer après un choix demande confirmation", async () => {
    const w = await open();
    await choose("c1");
    await click(boxes()[0]!);
    await click(el("batch-back"));
    await click(el("batch-next"));
    expect(checked()).toHaveLength(13);
    const cancel = [...body().querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Annuler",
    )!;
    await click(cancel);
    await answerConfirm(true);
    await vi.waitFor(() => expect(w.props("visible")).toBe(false));
  });

  it("complète une collection déjà choisie : l'étape de la collection est passée (lot 6)", async () => {
    const w = await open(tomes, { into: collection("c1", "Mes mangas") });
    expect(api.list).not.toHaveBeenCalled();
    expect(el("batch-step").textContent).toContain("Étape 1 sur 2");
    expect(el("batch-back")).toBeNull();
    expect(checked()).toHaveLength(14);
    await click(el("batch-next"));
    await click(el("batch-next"));
    expect(api.addItems).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ quantity: 1 }),
    );
    expect(w.emitted("added")).toHaveLength(1);
  });

  it("ne propose que mes listes de souhaits quand il s'agit de souhaiter (lot 6)", async () => {
    await open(tomes, { wishlists: true });
    expect(el("batch-no-collection").textContent).toContain(
      "Aucune de vos listes de souhaits",
    );
    body().innerHTML = "";
    const wishes = collection("c3", "Envies");
    wishes.collection_type!.attributes_schema = { "x-reservable": true };
    api.list.mockResolvedValue({
      data: [collection("c1", "Mes mangas"), wishes],
    });
    await open(tomes, { wishlists: true });
    const radios = [...body().querySelectorAll('input[type="radio"]')];
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(["c3"]);
  });
});
