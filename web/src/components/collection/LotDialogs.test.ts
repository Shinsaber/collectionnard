import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import type { CollectionItem, GiftReservation } from "@/api/types";
import type { Schema } from "@/lib/schema";
import LotDialogs from "./LotDialogs.vue";

const api = vi.hoisted(() => ({
  updateLot: vi.fn(),
  list: vi.fn(),
  listLot: vi.fn(),
  friends: vi.fn(),
  decline: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  collectionApi: { updateLot: api.updateLot, list: api.list },
  loanApi: { listLot: api.listLot },
  friendApi: { list: api.friends },
  giftApi: { decline: api.decline },
  uploadApi: {},
  extractApiError: () => ({ message: "" }),
}));

const schema = (name: string) =>
  fixtures.find((f) => f.name === name)!.schema as Schema;
const lot = {
  id: "l1",
  collection_id: "c1",
  item_id: "e1",
  quantity: 3,
  attributes: { condition: "good" },
  item: {
    id: "e1",
    item_type_id: "b1",
    attributes: { number: 5, title: "Les Cigares du pharaon" },
    tags: [],
    item_type: {
      id: "b1",
      name: "Volume",
      attributes_schema: schema("Volume"),
    },
  },
} as unknown as CollectionItem;
const gift = {
  id: "g1",
  quantity: 1,
  status: "given",
  giver: { username: "cam", display_name: "Camille" },
} as GiftReservation;
const empty = { data: [], total: 0, page: 1, per_page: 20, total_pages: 0 };

type Exposed = {
  open: (
    kind: "edit" | "split" | "merge" | "lend" | "loans" | "receive",
    ci: CollectionItem,
    g?: GiftReservation,
  ) => void;
  decline: (ci: CollectionItem, g: GiftReservation) => Promise<void>;
};

async function mountDialogs() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(LotDialogs, {
    props: { collectionId: "c1", schema: schema("Ownership") },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, vm: w.vm as unknown as Exposed };
}
const body = () => document.body;
const titles = () =>
  [...body().querySelectorAll(".el-dialog")]
    .filter(
      (d) =>
        (d.closest(".el-overlay") as HTMLElement)?.style.display !== "none",
    )
    .map((d) => d.querySelector(".el-dialog__title")?.textContent);
const confirmBox = async (accept: boolean) => {
  await flushPromises();
  const btns = [
    ...body().querySelectorAll(".el-message-box__btns button"),
  ] as HTMLButtonElement[];
  (accept ? btns[btns.length - 1] : btns[0])!.click();
  await flushPromises();
};

enableAutoUnmount(afterEach);

describe("LotDialogs", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    api.listLot.mockResolvedValue(empty);
    api.friends.mockResolvedValue(empty);
    api.list.mockResolvedValue({ data: [], total: 0 });
  });

  it("n'ouvre rien d'office", async () => {
    await mountDialogs();
    expect(titles()).toEqual([]);
  });

  it("ouvre la modification du lot demandé, et prévient la page une fois enregistré", async () => {
    api.updateLot.mockResolvedValue({});
    const { w, vm } = await mountDialogs();
    vm.open("edit", lot);
    await flushPromises();
    expect(titles()).toEqual(["Modifier les attributs"]);
    const qty = body().querySelector(
      '[data-test="lot-quantity"] input',
    ) as HTMLInputElement;
    expect(qty.value).toBe("3");
    qty.value = "4";
    qty.dispatchEvent(new Event("input"));
    qty.dispatchEvent(new Event("change"));
    await flushPromises();
    (body().querySelector('[data-test="lot-save"]') as HTMLElement).click();
    await flushPromises();
    expect(api.updateLot).toHaveBeenCalledWith("c1", "l1", {
      attributes: { condition: "good" },
      quantity: 4,
    });
    expect(w.emitted("changed")).toHaveLength(1);
  });

  it("ouvre la scission avec le lot visé", async () => {
    const { vm } = await mountDialogs();
    vm.open("split", lot);
    await flushPromises();
    expect(titles()).toEqual(["Scinder le lot"]);
    expect(body().textContent).toContain("Ce lot compte 3 exemplaires.");
  });

  it("nomme l'item dans les dialogues de prêt, et charge les prêts du lot", async () => {
    const { vm } = await mountDialogs();
    vm.open("loans", lot);
    await flushPromises();
    expect(titles()).toEqual(["Prêts de « 5. Les Cigares du pharaon »"]);
    expect(api.listLot).toHaveBeenCalledWith("c1", "l1", {
      page: 1,
      per_page: 20,
    });
    vm.open("lend", lot);
    await flushPromises();
    expect(titles()).toContain("Prêter « 5. Les Cigares du pharaon »");
    expect(api.friends).toHaveBeenCalled();
  });

  it("ouvre « Bien reçu » pour le cadeau remis", async () => {
    const { vm } = await mountDialogs();
    vm.open("receive", lot, gift);
    await flushPromises();
    expect(titles()).toEqual(["Bien reçu : « 5. Les Cigares du pharaon »"]);
    expect(api.list).toHaveBeenCalled();
  });

  it("« Pas reçu » demande confirmation en nommant l'offrant, puis prévient la page", async () => {
    api.decline.mockResolvedValue(undefined);
    const { w, vm } = await mountDialogs();
    const done = vm.decline(lot, gift);
    await flushPromises();
    expect(body().querySelector(".el-message-box")?.textContent).toContain(
      "La réservation de Camille sera annulée",
    );
    await confirmBox(true);
    await done;
    expect(api.decline).toHaveBeenCalledWith("c1", "g1");
    expect(w.emitted("changed")).toHaveLength(1);
  });

  it("« Pas reçu » annulé ou refusé par l'API : la page n'est pas dérangée", async () => {
    const { w, vm } = await mountDialogs();
    let done = vm.decline(lot, gift);
    await confirmBox(false);
    await done;
    expect(api.decline).not.toHaveBeenCalled();

    api.decline.mockRejectedValue(new Error("réseau"));
    done = vm.decline(lot, gift);
    await confirmBox(true);
    await done;
    expect(api.decline).toHaveBeenCalledTimes(1);
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("changed")).toBeUndefined();
  });
});
