import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { expectAccessible } from "../../../tests/a11y";
import type { Collection, CollectionItem } from "@/api/types";
import type { Schema } from "@/lib/schema";
import LotBatchEditDialog from "./LotBatchEditDialog.vue";
import LotBatchMoveDialog from "./LotBatchMoveDialog.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  updateLots: vi.fn(),
  moveLots: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  collectionApi: api,
  uploadApi: {},
  extractApiError: () => ({ message: "" }),
}));

const schemaOf = (name: string) =>
  fixtures.find((f) => f.name === name)!.schema as Schema;
const collection = (id: string, type: string, item_type_ids: string[] = []) =>
  ({
    id,
    name: `Collection ${id}`,
    item_type_ids,
    collection_type_id: type,
    collection_type: {
      id: type,
      name: type,
      attributes_schema: schemaOf(type),
    },
  }) as unknown as Collection;
const lot = (id: string, lent = false) =>
  ({
    id,
    item: { id: `i-${id}`, item_type_id: "volume" },
    quantity: 1,
    attributes: {},
    loans: lent ? [{ quantity: 1 }] : undefined,
  }) as unknown as CollectionItem;

const body = () => document.body;
const el = <T extends HTMLElement>(name: string) =>
  body().querySelector<T>(`[data-test="${name}"]`)!;
async function click(target: HTMLElement) {
  target.click();
  await flushPromises();
}

enableAutoUnmount(afterEach);
beforeEach(() => {
  body().innerHTML = "";
  setActivePinia(createPinia());
  Object.values(api).forEach((m) => m.mockReset());
});

describe("LotBatchEditDialog", () => {
  async function open() {
    const w = mount(LotBatchEditDialog, {
      props: {
        visible: false,
        collectionId: "c1",
        schema: schemaOf("Ownership"),
        lots: [lot("l1"), lot("l2")],
        "onUpdate:visible": (v: boolean) => w.setProps({ visible: v }),
      },
      global: { plugins: [ElementPlus] },
      attachTo: body(),
    });
    await w.setProps({ visible: true });
    await flushPromises();
    return w;
  }

  it("n'écrit que les champs remplis, sans proposer les photos", async () => {
    api.updateLots.mockResolvedValue({ count: 2 });
    const w = await open();
    expect(body().textContent).toContain("Modifier 2 lots");
    expect(body().textContent).not.toContain("Photos");
    expect(el<HTMLButtonElement>("batch-edit-save").disabled).toBe(true);
    await expectAccessible(body(), "LotBatchEditDialog");
    const price = body().querySelector<HTMLInputElement>(
      '.el-input-number input[id$="-purchase_price"], [id$="-purchase_price"] input',
    )!;
    price.value = "4";
    price.dispatchEvent(new Event("change"));
    await flushPromises();
    await click(el("batch-edit-save"));
    expect(api.updateLots).toHaveBeenCalledWith("c1", {
      lot_ids: ["l1", "l2"],
      attributes: { purchase_price: 4 },
    });
    expect(w.emitted("done")).toHaveLength(1);
    expect(w.props("visible")).toBe(false);
  });
});

describe("LotBatchMoveDialog", () => {
  async function open(lots = [lot("l1"), lot("l2", true)]) {
    const w = mount(LotBatchMoveDialog, {
      props: {
        visible: false,
        collection: collection("c1", "Ownership"),
        lots,
        "onUpdate:visible": (v: boolean) => w.setProps({ visible: v }),
      },
      global: { plugins: [ElementPlus] },
      attachTo: body(),
    });
    await w.setProps({ visible: true });
    await flushPromises();
    return w;
  }
  const choose = (id: string) =>
    click(
      body().querySelector<HTMLInputElement>(
        `input[type="radio"][value="${id}"]`,
      )!,
    );
  beforeEach(() => {
    api.list.mockResolvedValue({
      data: [
        collection("c1", "Ownership"),
        collection("c2", "Ownership"),
        collection("c3", "Wishlist"),
        collection("c4", "Ownership", ["film"]),
      ],
    });
    api.moveLots.mockResolvedValue({ count: 2 });
  });

  it("vers une collection du même type : les lots partent tels quels, prêts compris", async () => {
    const w = await open();
    // Ni la collection de départ, ni celle qui n'accepte pas ces items.
    expect(
      [...body().querySelectorAll<HTMLInputElement>('input[type="radio"]')].map(
        (r) => r.value,
      ),
    ).toEqual(["c2", "c3"]);
    expect(el<HTMLButtonElement>("batch-move-save").disabled).toBe(true);
    await choose("c2");
    expect(el("move-loses")).toBeNull();
    expect(el("move-staying")).toBeNull();
    await click(el("batch-move-save"));
    expect(api.moveLots).toHaveBeenCalledWith("c1", {
      lot_ids: ["l1", "l2"],
      collection_id: "c2",
    });
    expect(w.emitted("done")).toHaveLength(1);
  });

  it("vers un autre type : dit que les détails sont perdus et que le lot prêté reste", async () => {
    await open();
    await choose("c3");
    expect(el("move-loses").textContent).toContain("seront perdus");
    expect(el("move-staying").textContent).toContain("1 lot prêté reste ici");
    await expectAccessible(body(), "LotBatchMoveDialog");
    await click(el("batch-move-save"));
    expect(api.moveLots).toHaveBeenCalledWith("c1", {
      lot_ids: ["l1"],
      collection_id: "c3",
      attributes: {},
    });
  });

  it("que des lots prêtés : rien ne part vers un type sans prêts", async () => {
    await open([lot("l2", true)]);
    await choose("c3");
    expect(el<HTMLButtonElement>("batch-move-save").disabled).toBe(true);
  });

  it("échecs : du chargement, puis du déplacement, dialogue gardé ouvert", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await open();
    await click(
      [...body().querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Réessayer"),
      )!,
    );
    api.moveLots.mockRejectedValue(new Error("refusé"));
    await choose("c2");
    await click(el("batch-move-save"));
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.props("visible")).toBe(true);
  });

  it("aucune autre collection possible", async () => {
    api.list.mockResolvedValue({ data: [collection("c1", "Ownership")] });
    await open();
    expect(body().textContent).toContain("Aucune autre de vos collections");
  });
});
