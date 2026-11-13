import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CollectionItem, GiftReservation } from "@/api/types";
import ReserveDialog from "./ReserveDialog.vue";

const api = vi.hoisted(() => ({
  reserve: vi.fn(),
  update: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  giftApi: api,
  extractApiError: () => ({ message: "" }),
}));

const reservation = (over: Partial<GiftReservation>) =>
  ({
    id: "r1",
    lot_id: "l1",
    item_id: "i1",
    quantity: 1,
    status: "reserved",
    mine: false,
    left_list: false,
    expired: false,
    expires_at: "2026-12-24",
    created_at: "",
    updated_at: "",
    ...over,
  }) as GiftReservation;
// Réservation d'un autre ami : elle compte, mais ni son auteur ni sa note ne regardent l'offrant suivant.
const other = reservation({
  giver: { username: "cam", display_name: "Camille" },
  note: "Note de Camille",
});
const lot = (reservations: GiftReservation[], quantity = 3) =>
  ({
    id: "l1",
    collection_id: "wish",
    item_id: "i1",
    quantity,
    attributes: {},
    reservations,
  }) as CollectionItem;

async function openDialog(l: CollectionItem) {
  const w = mount(ReserveDialog, {
    props: {
      collectionId: "wish",
      lot: l,
      label: "Le Lotus bleu",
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
const field = <T extends HTMLElement = HTMLInputElement>(sel: string) =>
  body().querySelector(sel) as T;
const quantity = () => field('[data-test="reserve-quantity"] input');
const until = () => field('input[data-test="reserve-until"]');
const note = () => field<HTMLTextAreaElement>(".el-dialog textarea");
const submit = () => field<HTMLButtonElement>('[data-test="reserve-submit"]');
async function set(el: HTMLInputElement | HTMLTextAreaElement, v: string) {
  el.value = v;
  el.dispatchEvent(new Event("input"));
  el.dispatchEvent(new Event("change"));
  await flushPromises();
}
const confirmBox = async (accept: boolean) => {
  await flushPromises();
  const btns = [
    ...body().querySelectorAll(".el-message-box__btns button"),
  ] as HTMLButtonElement[];
  (accept ? btns[btns.length - 1] : btns[0])!.click();
  await flushPromises();
};

enableAutoUnmount(afterEach);

describe("ReserveDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    // Seule l'horloge est figée : les minuteries d'Element Plus restent réelles.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 13, 12));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("propose les exemplaires restants, jusqu'à soixante jours, sans rien dire des autres réservations", async () => {
    await openDialog(lot([other]));
    expect(field(".el-dialog__title").textContent).toBe(
      "Réserver « Le Lotus bleu »",
    );
    expect(body().textContent).toContain("2 à réserver");
    expect(quantity().value).toBe("1");
    expect(until().value).toBe("2027-01-12");
    expect(until().min).toBe("2026-11-13");
    expect(until().max).toBe("2027-11-13");
    expect(note().value).toBe("");
    expect(submit().textContent?.trim()).toBe("Réserver");
    expect(body().querySelector('[data-test="reserve-cancel"]')).toBeNull();
    expect(body().textContent).not.toContain("Camille");
    expect(body().textContent).not.toContain("Note de Camille");
  });

  it("réserve avec la quantité, l'échéance et la note saisies", async () => {
    api.reserve.mockResolvedValue({});
    const w = await openDialog(lot([other]));
    await set(quantity(), "2");
    await set(until(), "2026-12-20");
    await set(note(), "  Pour Noël ");
    submit().click();
    await flushPromises();
    expect(api.reserve).toHaveBeenCalledWith("wish", "l1", {
      quantity: 2,
      expires_at: "2026-12-20",
      note: "Pour Noël",
    });
    expect(w.emitted("done")).toHaveLength(1);
    expect(w.emitted("update:visible")?.slice(-1)[0]).toEqual([false]);
    expect(body().querySelector(".el-message--success")?.textContent).toContain(
      "Réservé.",
    );
  });

  it("ne réserve pas plus d'exemplaires qu'il n'en reste", async () => {
    api.reserve.mockResolvedValue({});
    await openDialog(lot([other]));
    await set(quantity(), "5");
    expect(quantity().value).toBe("2");
  });

  it("refuse de réserver sans échéance", async () => {
    await openDialog(lot([]));
    await set(until(), "");
    expect(submit().disabled).toBe(true);
  });

  it("tout réservé par d'autres : rien à réserver", async () => {
    await openDialog(lot([other], 1));
    expect(body().textContent).toContain("aucun à réserver");
    expect(submit().disabled).toBe(true);
  });

  it("modifie ma réservation : ses exemplaires restent à ma portée", async () => {
    api.update.mockResolvedValue({});
    const mine = reservation({
      id: "r2",
      mine: true,
      quantity: 2,
      note: "Pour Noël",
      expires_at: "2026-12-20",
    });
    const w = await openDialog(lot([other, mine]));
    expect(body().textContent).toContain("2 à réserver");
    expect(quantity().value).toBe("2");
    expect(until().value).toBe("2026-12-20");
    expect(note().value).toBe("Pour Noël");
    expect(submit().textContent?.trim()).toBe("Enregistrer");
    await set(quantity(), "1");
    submit().click();
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith("r2", {
      quantity: 1,
      expires_at: "2026-12-20",
      note: "Pour Noël",
    });
    expect(api.reserve).not.toHaveBeenCalled();
    expect(w.emitted("done")).toHaveLength(1);
  });

  it("signale ma réservation échue jusqu'à ce que je la prolonge", async () => {
    const mine = reservation({
      id: "r2",
      mine: true,
      expired: true,
      expires_at: "2026-11-01",
    });
    await openDialog(lot([mine]));
    expect(body().textContent).toContain(
      "Échue le 01/11/2026 : vos amis ne la voient plus.",
    );
    await set(until(), "2026-12-31");
    expect(body().textContent).not.toContain("Échue le");
  });

  it("annule ma réservation après confirmation, et pas sans", async () => {
    api.cancel.mockResolvedValue(undefined);
    const w = await openDialog(lot([reservation({ id: "r2", mine: true })]));
    const cancel = field('[data-test="reserve-cancel"]');
    cancel.click();
    await confirmBox(false);
    expect(api.cancel).not.toHaveBeenCalled();
    cancel.click();
    await confirmBox(true);
    expect(api.cancel).toHaveBeenCalledWith("r2");
    expect(w.emitted("done")).toHaveLength(1);
  });

  it("signale l'échec de la réservation et garde le dialogue ouvert", async () => {
    api.reserve.mockRejectedValue(new Error("déjà réservé"));
    const w = await openDialog(lot([]));
    submit().click();
    await flushPromises();
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("done")).toBeUndefined();
    expect(w.emitted("update:visible")).toBeUndefined();
  });
});
