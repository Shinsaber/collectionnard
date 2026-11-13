import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import type { CollectionItem } from "@/api/types";
import type { Schema } from "@/lib/schema";
import LotEditDialog from "./LotEditDialog.vue";

// Audit Q-005 : remplacé par un bouchon dans le test de la page, ce dialogue n'était pas testé.
const api = vi.hoisted(() => ({ updateLot: vi.fn() }));
vi.mock("@/api/client", () => ({
  collectionApi: api,
  uploadApi: {},
  extractApiError: () => ({ message: "" }),
}));

const ownership = fixtures.find((f) => f.name === "Ownership")!
  .schema as Schema;
const lot = (attributes: Record<string, unknown> = { condition: "good" }) =>
  ({
    id: "l1",
    collection_id: "c1",
    item_id: "i1",
    quantity: 2,
    attributes,
  }) as CollectionItem;

async function openDialog(l = lot()) {
  const w = mount(LotEditDialog, {
    props: {
      collectionId: "c1",
      schema: ownership,
      lot: l,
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
const quantity = () =>
  body().querySelector('[data-test="lot-quantity"] input') as HTMLInputElement;
const save = () =>
  body().querySelector('[data-test="lot-save"]') as HTMLButtonElement;
async function typeQuantity(v: string) {
  const input = quantity();
  input.value = v;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new Event("change"));
  await flushPromises();
}

enableAutoUnmount(afterEach);

describe("LotEditDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    api.updateLot.mockReset();
  });

  it("reprend la quantité et les attributs du lot ; rien à enregistrer tant que rien ne change", async () => {
    await openDialog();
    expect(quantity().value).toBe("2");
    expect(body().textContent).toContain("État physique");
    expect(save().disabled).toBe(true);
  });

  it("enregistre la nouvelle quantité avec les attributs du lot", async () => {
    api.updateLot.mockResolvedValue({});
    const w = await openDialog();
    await typeQuantity("5");
    expect(save().disabled).toBe(false);
    save().click();
    await flushPromises();
    expect(api.updateLot).toHaveBeenCalledWith("c1", "l1", {
      attributes: { condition: "good" },
      quantity: 5,
    });
    expect(w.emitted("saved")).toHaveLength(1);
    expect(w.emitted("update:visible")?.slice(-1)[0]).toEqual([false]);
    expect(body().querySelector(".el-message--success")?.textContent).toContain(
      "Attributs modifiés",
    );
  });

  it("ramène une quantité nulle à un exemplaire", async () => {
    api.updateLot.mockResolvedValue({});
    await openDialog();
    await typeQuantity("0");
    expect(quantity().value).toBe("1");
    save().click();
    await flushPromises();
    expect(api.updateLot).toHaveBeenCalledWith(
      "c1",
      "l1",
      expect.objectContaining({ quantity: 1 }),
    );
  });

  it("refuse d'enregistrer des attributs invalides", async () => {
    // Valeur hors de l'énumération du type (un état retiré du paquet, par exemple).
    const w = await openDialog(lot({ condition: "broken" }));
    await typeQuantity("3");
    save().click();
    await flushPromises();
    expect(api.updateLot).not.toHaveBeenCalled();
    expect(w.emitted("saved")).toBeUndefined();
  });

  it("signale l'échec de l'API et garde le dialogue ouvert", async () => {
    api.updateLot.mockRejectedValue(new Error("réseau"));
    const w = await openDialog();
    await typeQuantity("3");
    save().click();
    await flushPromises();
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("saved")).toBeUndefined();
    expect(w.emitted("update:visible")).toBeUndefined();
  });

  it("repart du lot à chaque ouverture", async () => {
    const w = await openDialog();
    await typeQuantity("7");
    await w.setProps({ visible: false });
    await flushPromises();
    await w.setProps({
      lot: { ...lot(), id: "l2", quantity: 4 },
      visible: true,
    });
    await flushPromises();
    expect(quantity().value).toBe("4");
    expect(save().disabled).toBe(true);
  });
});
