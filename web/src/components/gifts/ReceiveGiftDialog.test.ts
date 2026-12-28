import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Collection, CollectionItem, GiftReservation } from "@/api/types";
import ReceiveGiftDialog from "./ReceiveGiftDialog.vue";

const api = vi.hoisted(() => ({ list: vi.fn(), receive: vi.fn() }));
vi.mock("@/api/client", () => ({
  collectionApi: { list: api.list },
  giftApi: { receive: api.receive },
  extractApiError: () => ({ message: "" }),
}));

const col = (id: string, over: Record<string, unknown> = {}) =>
  ({
    id,
    name: id,
    item_type_ids: [],
    collection_type: {
      id: "t",
      name: "T",
      attributes_schema: {},
      item_type_ids: [],
    },
    ...over,
  }) as unknown as Collection;
const lot = {
  id: "l1",
  quantity: 2,
  item: { id: "e1", item_type_id: "b1", attributes: {} },
} as unknown as CollectionItem;
const gift = { id: "g1", quantity: 1 } as GiftReservation;

async function open() {
  const w = mount(ReceiveGiftDialog, {
    props: {
      collectionId: "wish",
      itemTypeId: lot.item?.item_type_id,
      gift,
      label: "Tome 1",
      visible: false,
    },
    global: {
      plugins: [ElementPlus],
      stubs: {
        DynamicForm: {
          name: "DynamicForm",
          template: "<div />",
          emits: ["update:modelValue"],
          methods: { validate: () => true },
        },
      },
    },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}
const click = (sel: string) =>
  (document.querySelector(sel) as HTMLElement).click();

describe("ReceiveGiftDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    api.receive.mockReset().mockResolvedValue({});
    api.list.mockReset().mockResolvedValue({
      data: [
        col("wish"),
        col("films", { item_type_ids: ["b9"] }),
        col("autre"),
        col("possession", {
          collection_type: {
            id: "d1",
            name: "Ownership",
            attributes_schema: { type: "object", "x-lendable": true },
            item_type_ids: [],
          },
        }),
      ],
      total: 4,
    });
  });

  it("propose mes autres collections qui acceptent l'item, une possession d'abord", async () => {
    const w = await open();
    const options = [
      ...document.querySelectorAll('[data-test^="receive-into-"]'),
    ].map((e) => e.getAttribute("data-test"));
    expect(options).toEqual(["receive-into-possession", "receive-into-autre"]);
    // Audit U-046 : sous le titre du dialogue (niveau 2), un h3, plus un h4.
    expect(document.querySelector(".el-dialog h3")?.textContent).toContain(
      "Le nouveau lot",
    );
    expect(document.querySelector(".el-dialog h4")).toBeNull();
    click('[data-test="receive-submit"]');
    await flushPromises();
    expect(api.receive).toHaveBeenCalledWith("wish", "g1", {
      collection_id: "possession",
      attributes: {},
    });
    w.unmount();
  });

  it("« le retirer seulement » n'envoie aucune collection", async () => {
    const w = await open();
    (
      document.querySelector(
        '[data-test="receive-remove-only"] input',
      ) as HTMLInputElement
    ).click();
    await flushPromises();
    click('[data-test="receive-submit"]');
    await flushPromises();
    expect(api.receive).toHaveBeenCalledWith("wish", "g1", {});
    w.unmount();
  });

  // Audit U-027 : sans la liste des collections, seul « le retirer » restait, prêt à être validé.
  it("des collections qui ne se chargent pas : l'échec est dit, rien ne se valide, « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await open();
    const submit = () =>
      document.querySelector<HTMLButtonElement>(
        '[data-test="receive-submit"]',
      )!;
    expect(submit().disabled).toBe(true);
    expect(
      document.querySelector('[data-test="receive-remove-only"]'),
    ).toBeNull();
    await expectLoadErrorThenRetry(document.body, "Aucune autre");
    expect(submit().disabled).toBe(false);
    submit().click();
    await flushPromises();
    expect(api.receive).toHaveBeenCalledWith("wish", "g1", {
      collection_id: "possession",
      attributes: {},
    });
    w.unmount();
  });

  // Audit Q-041 : les détails saisis pour une collection partaient avec la suivante, qui les refusait.
  it("changer de type de collection vide les détails saisis", async () => {
    const w = await open();
    w.findComponent({ name: "DynamicForm" }).vm.$emit("update:modelValue", {
      price: 12,
    });
    await flushPromises();
    document
      .querySelector<HTMLInputElement>(
        '[data-test="receive-into-autre"] input',
      )!
      .click();
    await flushPromises();
    click('[data-test="receive-submit"]');
    await flushPromises();
    expect(api.receive).toHaveBeenCalledWith("wish", "g1", {
      collection_id: "autre",
      attributes: {},
    });
    w.unmount();
  });
});
