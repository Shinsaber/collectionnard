import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import type { CollectionItem } from "@/api/types";
import type { Schema } from "@/lib/schema";
import LotSplitDialog from "./LotSplitDialog.vue";

// Audit Q-005 : remplacé par un bouchon dans le test de la page, ce dialogue n'était pas testé.
const api = vi.hoisted(() => ({ splitLot: vi.fn() }));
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
    quantity: 3,
    attributes,
  }) as CollectionItem;

async function openDialog(l = lot()) {
  const w = mount(LotSplitDialog, {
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
  body().querySelector(
    '[data-test="split-quantity"] input',
  ) as HTMLInputElement;
const submit = () =>
  (body().querySelector('[data-test="split-submit"]') as HTMLElement).click();
async function typeQuantity(v: string) {
  const input = quantity();
  input.value = v;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new Event("change"));
  await flushPromises();
}

enableAutoUnmount(afterEach);

describe("LotSplitDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    api.splitLot.mockReset();
  });

  it("détache un exemplaire d'office, avec les attributs du lot d'origine", async () => {
    api.splitLot.mockResolvedValue({});
    const w = await openDialog();
    expect(body().textContent).toContain("Ce lot compte 3 exemplaires.");
    expect(body().textContent).toContain("Détails du nouveau lot");
    // Audit U-046 : sous le titre du dialogue (niveau 2), un h3, plus un h4.
    expect(body().querySelector(".el-dialog h3")?.textContent).toContain(
      "Détails du nouveau lot",
    );
    expect(body().querySelector(".el-dialog h4")).toBeNull();
    expect(quantity().value).toBe("1");
    submit();
    await flushPromises();
    expect(api.splitLot).toHaveBeenCalledWith("c1", "l1", {
      quantity: 1,
      attributes: { condition: "good" },
    });
    expect(w.emitted("done")).toHaveLength(1);
    expect(w.emitted("update:visible")?.slice(-1)[0]).toEqual([false]);
  });

  it("garde au moins un exemplaire dans le lot d'origine", async () => {
    api.splitLot.mockResolvedValue({});
    await openDialog();
    await typeQuantity("3");
    expect(quantity().value).toBe("2");
    await typeQuantity("0");
    expect(quantity().value).toBe("1");
    await typeQuantity("2");
    submit();
    await flushPromises();
    expect(api.splitLot).toHaveBeenCalledWith(
      "c1",
      "l1",
      expect.objectContaining({ quantity: 2 }),
    );
  });

  it("modifie les attributs du nouveau lot sans toucher à ceux du lot d'origine", async () => {
    api.splitLot.mockResolvedValue({});
    const origin = lot({ condition: "good", photos: { condition: ["a.jpg"] } });
    await openDialog(origin);
    (body().querySelector(".el-select__wrapper") as HTMLElement).click();
    await flushPromises();
    (
      [...body().querySelectorAll(".el-select-dropdown__item")].find(
        (o) => o.textContent?.trim() === "Mauvais",
      ) as HTMLElement
    ).click();
    await flushPromises();
    submit();
    await flushPromises();
    expect(api.splitLot).toHaveBeenCalledWith("c1", "l1", {
      quantity: 1,
      attributes: { condition: "poor", photos: { condition: ["a.jpg"] } },
    });
    expect(origin.attributes).toEqual({
      condition: "good",
      photos: { condition: ["a.jpg"] },
    });
  });

  it("refuse des attributs invalides pour le nouveau lot", async () => {
    const w = await openDialog(lot({ condition: "broken" }));
    submit();
    await flushPromises();
    expect(api.splitLot).not.toHaveBeenCalled();
    expect(w.emitted("done")).toBeUndefined();
  });

  it("signale l'échec de l'API et garde le dialogue ouvert", async () => {
    api.splitLot.mockRejectedValue(new Error("conflit"));
    const w = await openDialog();
    submit();
    await flushPromises();
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("done")).toBeUndefined();
    expect(w.emitted("update:visible")).toBeUndefined();
  });
});
