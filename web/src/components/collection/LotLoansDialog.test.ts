import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { CollectionItem, Loan } from "@/api/types";
import { today } from "@/lib/loans";

const api = vi.hoisted(() => ({
  listLot: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  loanApi: api,
  extractApiError: () => ({ message: "" }),
}));

import { answerConfirm } from "../../../tests/messageBox";
import LotLoansDialog from "./LotLoansDialog.vue";

const lot = {
  id: "l1",
  collection_id: "c1",
  item_id: "i1",
  quantity: 3,
  attributes: {},
} as CollectionItem;

function loans(n: number, from = 1, over: Partial<Loan> = {}): Loan[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${from + i}`,
    lot_id: "l1",
    collection_id: "c1",
    quantity: 1,
    borrower_name: `Emprunteur ${from + i}`,
    lent_at: "2026-11-01",
    overdue: false,
    note: "",
    created_at: "",
    updated_at: "",
    ...over,
  }));
}
const page = (data: Loan[], total: number, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

async function openDialog() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(LotLoansDialog, {
    props: { collectionId: "c1", lot, label: "Astérix", visible: false },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}
const body = () => document.body;
const cards = () =>
  [...body().querySelectorAll('[data-test="loan"]')] as HTMLElement[];

describe("LotLoansDialog", () => {
  beforeEach(() => {
    Object.values(api).forEach((m) => m.mockReset());
    document.body.innerHTML = "";
  });

  it("sépare les prêts en cours de l'historique", async () => {
    api.listLot.mockResolvedValue(
      page([...loans(1), ...loans(1, 2, { returned_at: "2026-11-03" })], 2),
    );
    const w = await openDialog();
    expect(api.listLot).toHaveBeenCalledWith("c1", "l1", {
      page: 1,
      per_page: 20,
    });
    const text = body().textContent ?? "";
    expect(text).toContain("Prêts de « Astérix »");
    expect(text).toContain("En cours");
    expect(text).toContain("Historique");
    expect(cards()).toHaveLength(2);
    expect(body().querySelector('[data-test="lot-loans-pager"]')).toBeNull();
    w.unmount();
  });

  it("dit qu'un lot n'a aucun prêt, et ne dérange pas le parent si rien n'a changé", async () => {
    api.listLot.mockResolvedValue(page([], 0));
    const w = await openDialog();
    expect(body().textContent).toContain("Aucun prêt pour ce lot.");
    w.findComponent({ name: "ElDialog" }).vm.$emit("closed");
    expect(w.emitted("changed")).toBeUndefined();
    w.unmount();
  });

  // Audit Q-020 : la liste arrivait d'un bloc, sans limite ; elle est paginée par le serveur.
  it("pagine l'historique : au-delà d'une page, la suivante se charge", async () => {
    api.listLot.mockImplementation(
      (_c: string, _l: string, { page: p }: { page?: number } = {}) =>
        Promise.resolve(
          p === 2
            ? page(loans(5, 21, { returned_at: "2026-10-01" }), 25, 2)
            : page(loans(20), 25, 1),
        ),
    );
    const w = await openDialog();
    expect(cards()).toHaveLength(20);
    const pager = body().querySelector('[data-test="lot-loans-pager"]');
    expect(pager).not.toBeNull();
    const second = [...pager!.querySelectorAll("li.number")].find(
      (li) => li.textContent?.trim() === "2",
    ) as HTMLElement;
    second.click();
    await flushPromises();
    expect(api.listLot).toHaveBeenLastCalledWith("c1", "l1", {
      page: 2,
      per_page: 20,
    });
    expect(cards()).toHaveLength(5);
    expect(body().textContent).toContain("Emprunteur 21");
    w.unmount();
  });

  it("recharge après un retour, et prévient le parent à la fermeture", async () => {
    api.listLot.mockResolvedValue(page(loans(1), 1));
    api.update.mockResolvedValue({});
    const w = await openDialog();
    (body().querySelector('[data-test="loan-return"]') as HTMLElement).click();
    await answerConfirm(true);
    await vi.waitFor(() => expect(api.listLot).toHaveBeenCalledTimes(2));
    expect(api.update).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({ returned_at: today() }),
    );
    expect(api.listLot).toHaveBeenCalledTimes(2);
    // À la fin de la fermeture (transition jouée par Element Plus), le parent recharge sa liste.
    w.findComponent({ name: "ElDialog" }).vm.$emit("closed");
    expect(w.emitted("changed")).toHaveLength(1);
    w.unmount();
  });

  it("revient à la page précédente quand la dernière se vide", async () => {
    const pages: Record<number, ReturnType<typeof page>> = {
      1: page(loans(20), 21, 1),
      2: page(loans(1, 21), 21, 2),
    };
    api.listLot.mockImplementation(
      (_c: string, _l: string, { page: p }: { page?: number } = {}) =>
        Promise.resolve(pages[p ?? 1]!),
    );
    api.remove.mockResolvedValue(undefined);
    const w = await openDialog();
    const second = [
      ...body().querySelectorAll('[data-test="lot-loans-pager"] li.number'),
    ].find((li) => li.textContent?.trim() === "2") as HTMLElement;
    second.click();
    await flushPromises();
    expect(cards()).toHaveLength(1);
    // Le seul prêt de la page 2 est supprimé : elle n'existe plus.
    pages[1] = page(loans(20), 20, 1);
    pages[2] = page([], 20, 2);
    (
      w.findComponent({ name: "LoanCard" }).vm as { $emit: (e: string) => void }
    ).$emit("changed");
    await flushPromises();
    expect(api.listLot).toHaveBeenLastCalledWith("c1", "l1", {
      page: 1,
      per_page: 20,
    });
    expect(cards()).toHaveLength(20);
    w.unmount();
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("des prêts qui ne se chargent pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.listLot.mockResolvedValue(page(loans(1), 1));
    api.listLot.mockRejectedValueOnce(new Error("réseau"));
    const w = await openDialog();
    await expectLoadErrorThenRetry(body(), "Aucun prêt pour ce lot.");
    expect(cards()).toHaveLength(1);
    w.unmount();
  });
});
