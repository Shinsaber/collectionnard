import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import type { GiftReservation, Item, Loan } from "@/api/types";

const loans = vi.hoisted(() => ({
  mine: vi.fn(),
  borrowings: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));
const gifts = vi.hoisted(() => ({
  mine: vi.fn(),
  received: vi.fn(),
  handOver: vi.fn(),
  update: vi.fn(),
  cancel: vi.fn(),
  decline: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  loanApi: loans,
  giftApi: gifts,
  collectionApi: { list: vi.fn().mockResolvedValue({ data: [], total: 0 }) },
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import { answerConfirm } from "../../tests/messageBox";
import LoansView from "./LoansView.vue";

const manga = fixtures.find((f) => f.name === "Manga")!;
const item = (title: string, id = "i1") =>
  ({
    id,
    item_type_id: manga.id,
    item_type: { attributes_schema: manga.schema },
    attributes: { title },
    created_at: "",
    updated_at: "",
  }) as unknown as Item;

const loan = (over: Partial<Loan> = {}): Loan => ({
  id: "p1",
  lot_id: "l1",
  collection_id: "c1",
  quantity: 1,
  borrower: { username: "camille", display_name: "Camille" },
  borrower_name: "Camille",
  lent_at: "2026-11-01",
  overdue: false,
  note: "",
  item: item("Akira"),
  created_at: "",
  updated_at: "",
  ...over,
});
const gift = (over: Partial<GiftReservation> = {}): GiftReservation => ({
  id: "g1",
  lot_id: "l9",
  collection_id: "wish",
  left_list: false,
  item_id: "i2",
  quantity: 1,
  status: "reserved",
  expires_at: "2027-01-10",
  expired: false,
  mine: true,
  owner: { username: "sam", display_name: "Sam" },
  item: item("Nausicaä", "i2"),
  created_at: "",
  updated_at: "",
  ...over,
});
const page = <T>(data: T[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

let router: Router;
async function mountAt(path: string) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push(path);
  await router.isReady();
  const w = mount(LoansView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

async function openTab(w: VueWrapper, label: string) {
  await w
    .findAll(".el-tabs__item")
    .find((el) => el.text() === label)!
    .trigger("click");
  await flushPromises();
}

describe("LoansView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(loans).forEach((m) => m.mockReset());
    Object.values(gifts).forEach((m) => m.mockReset());
    loans.mine.mockResolvedValue(page([loan()]));
    loans.borrowings.mockResolvedValue(
      page([
        loan({
          id: "p2",
          borrower: undefined,
          borrower_name: "moi",
          owner: { username: "dom", display_name: "Dom" },
          item: item("Ghost in the Shell", "i3"),
        }),
      ]),
    );
    gifts.mine.mockResolvedValue(page([gift()]));
    gifts.received.mockImplementation(({ status }: { status: string }) =>
      Promise.resolve(
        page(
          status === "given"
            ? [
                gift({
                  id: "g5",
                  status: "given",
                  mine: false,
                  owner: undefined,
                  giver: { username: "camille", display_name: "Camille" },
                  given_at: "2026-11-09T10:00:00Z",
                }),
              ]
            : [
                gift({
                  id: "g6",
                  status: "received",
                  mine: false,
                  owner: undefined,
                  giver: { username: "dom", display_name: "Dom" },
                  received_at: "2026-11-01T10:00:00Z",
                  item: item("Mononoke", "i4"),
                }),
              ],
        ),
      ),
    );
  });
  afterEach(() => {
    ElMessageBox.close();
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("ouvre sur les prêts en cours : à qui, et les actions du prêteur", async () => {
    const w = await mountAt("/loans");
    expect(w.findAll(".el-tabs__item").map((el) => el.text())).toEqual([
      "Prêtés",
      "Empruntés",
      "À offrir",
      "Reçus",
    ]);
    expect(loans.mine).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      status: "active",
    });
    expect(loans.borrowings).not.toHaveBeenCalled();
    expect(gifts.mine).not.toHaveBeenCalled();
    const card = w.find('[data-test="loan"]');
    expect(card.text()).toContain("Akira");
    expect(card.text()).toContain("Prêté à Camille");
    expect(card.find('[data-test="loan-return"]').exists()).toBe(true);
    expect(card.find('[data-test="loan-delete"]').exists()).toBe(true);
    expect(w.find('[data-test="loans-all"]').text()).toBe(
      "Tous, rendus compris",
    );
    w.unmount();
  });

  it("passe aux emprunts : le prêteur nommé, aucune action, et l'onglet gardé dans l'adresse", async () => {
    const w = await mountAt("/loans");
    await openTab(w, "Empruntés");
    expect(router.currentRoute.value.query).toEqual({ tab: "borrowed" });
    expect(loans.borrowings).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      status: "active",
    });
    const cards = w.findAll('[data-test="loan"]');
    expect(cards).toHaveLength(1);
    expect(cards[0]!.text()).toContain("Ghost in the Shell");
    expect(cards[0]!.text()).toContain("Prêté par Dom");
    expect(cards[0]!.find('[data-test="loan-return"]').exists()).toBe(false);
    expect(cards[0]!.find('[data-test="loan-delete"]').exists()).toBe(false);
    expect(w.text()).not.toContain("Akira");

    await openTab(w, "Prêtés");
    expect(router.currentRoute.value.query).toEqual({});
    expect(loans.mine).toHaveBeenCalledTimes(2);
    w.unmount();
  });

  it("« Tous, rendus compris » demande aussi les prêts rendus", async () => {
    const w = await mountAt("/loans");
    await w.find('[data-test="loans-all"] input').setValue(true);
    await flushPromises();
    expect(loans.mine).toHaveBeenLastCalledWith({ page: 1, per_page: 20 });
    w.unmount();
  });

  it("recharge la liste après un retour marqué sur un prêt", async () => {
    loans.update.mockResolvedValue({});
    loans.mine
      .mockResolvedValueOnce(page([loan()]))
      .mockResolvedValueOnce(page([]));
    const w = await mountAt("/loans");
    await w.find('[data-test="loan-return"]').trigger("click");
    await answerConfirm(true);
    await vi.waitFor(() => expect(loans.mine).toHaveBeenCalledTimes(2));
    await flushPromises();
    expect(loans.update).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({ returned_at: expect.any(String) }),
    );
    expect(loans.mine).toHaveBeenCalledTimes(2);
    expect(w.find('[data-test="loans-none"]').text()).toBe("Aucun prêt.");
    w.unmount();
  });

  it("à offrir : mes réservations pour mes amis, et « Je l'ai remis » après confirmation", async () => {
    gifts.handOver.mockResolvedValue({});
    const w = await mountAt("/loans?tab=gifts");
    expect(gifts.mine).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      status: "open",
    });
    expect(loans.mine).not.toHaveBeenCalled();
    expect(w.find('[data-test="loans-all"]').text()).toBe("Reçus compris");
    const card = w.find('[data-test="gift"]');
    expect(card.text()).toContain("Nausicaä");
    expect(card.text()).toContain("Pour Sam");
    await card.find('[data-test="gift-hand-over"]').trigger("click");
    await flushPromises();
    (
      document.querySelector(
        ".el-message-box__btns .el-button--primary",
      ) as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(gifts.handOver).toHaveBeenCalledWith("g1");
    expect(gifts.mine).toHaveBeenCalledTimes(2);
    w.unmount();
  });

  it("« Reçus compris » demande aussi les cadeaux déjà reçus", async () => {
    const w = await mountAt("/loans?tab=gifts");
    await w.find('[data-test="loans-all"] input').setValue(true);
    await flushPromises();
    expect(gifts.mine).toHaveBeenLastCalledWith({ page: 1, per_page: 20 });
    w.unmount();
  });

  // P7-4 : une réservation reste secrète pour le propriétaire de la liste ; « Reçus » ne demande que les cadeaux remis
  // ou reçus, et ne montre rien de ce que j'ai réservé pour d'autres.
  it("reçus : seulement les cadeaux remis ou reçus, jamais une réservation encore secrète", async () => {
    const w = await mountAt("/loans?tab=received");
    expect(gifts.received).toHaveBeenCalled();
    const statuses = gifts.received.mock.calls.map(
      ([params]) => (params as { status?: string }).status,
    );
    expect(new Set(statuses)).toEqual(new Set(["given", "received"]));
    expect(gifts.mine).not.toHaveBeenCalled();
    expect(loans.mine).not.toHaveBeenCalled();
    expect(loans.borrowings).not.toHaveBeenCalled();

    expect(w.find('[data-test="gifts-to-confirm"]').text()).toContain(
      "Offert par Camille",
    );
    expect(w.find('[data-test="gifts-received"]').text()).toContain(
      "Offert par Dom",
    );
    expect(w.find('[data-test="gift"]').exists()).toBe(false);
    expect(w.text()).not.toContain("Pour Sam");
    expect(w.find('[data-test="loans-all"]').exists()).toBe(false);

    // Retour à un onglet de liste : il se charge alors seulement.
    await openTab(w, "À offrir");
    expect(gifts.mine).toHaveBeenCalledTimes(1);
    expect(w.find('[data-test="gift"]').exists()).toBe(true);
    w.unmount();
  });

  it("pagine, et un changement d'onglet repart de la première page", async () => {
    loans.mine.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(
        page(
          Array.from({ length: p === 2 ? 5 : 20 }, (_, i) =>
            loan({ id: `p${p}-${i}` }),
          ),
          25,
          p,
        ),
      ),
    );
    const w = await mountAt("/loans");
    expect(w.findAll('[data-test="loan"]')).toHaveLength(20);
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    expect(loans.mine).toHaveBeenLastCalledWith({
      page: 2,
      per_page: 20,
      status: "active",
    });
    expect(w.findAll('[data-test="loan"]')).toHaveLength(5);

    await openTab(w, "Empruntés");
    expect(loans.borrowings).toHaveBeenLastCalledWith({
      page: 1,
      per_page: 20,
      status: "active",
    });
    w.unmount();
  });

  // Audit C-035 : seul l'onglet était dans l'adresse.
  it("lit et garde la page et « tous » dans l'adresse", async () => {
    loans.borrowings.mockResolvedValue(page([loan()], 45, 2));
    const w = await mountAt("/loans?tab=borrowed&all=true&page=2");
    expect(loans.borrowings).toHaveBeenCalledExactlyOnceWith({
      page: 2,
      per_page: 20,
    });
    await w.get('[data-test="loans-all"] input').setValue(false);
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ tab: "borrowed" });
    expect(loans.borrowings).toHaveBeenCalledTimes(2);
    expect(loans.borrowings).toHaveBeenLastCalledWith({
      page: 1,
      per_page: 20,
      status: "active",
    });
    w.unmount();
  });

  it("garde la page des cadeaux reçus dans l'adresse, à part", async () => {
    gifts.received.mockResolvedValue(page([], 45, 2));
    const w = await mountAt("/loans?tab=received&rpage=2");
    expect(gifts.received).toHaveBeenCalledWith({
      page: 2,
      per_page: 20,
      status: "received",
    });
    w.unmount();
  });

  it("dit qu'il n'y a rien, onglet par onglet", async () => {
    loans.borrowings.mockResolvedValue(page([]));
    gifts.mine.mockResolvedValue(page([]));
    const w = await mountAt("/loans?tab=borrowed");
    expect(w.find('[data-test="loans-none"]').text()).toBe("Rien d'emprunté.");
    await openTab(w, "À offrir");
    expect(w.find('[data-test="loans-none"]').text()).toBe(
      "Aucun cadeau réservé.",
    );
    w.unmount();
  });

  // Audit U-027 : un échec s'affichait « Aucun prêt ».
  it("des prêts qui ne se chargent pas ne passent pas pour « aucun prêt » ; « Réessayer » recharge", async () => {
    loans.mine.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountAt("/loans");
    expect(w.get('[data-test="load-error"]').text()).toContain("réseau");
    expect(w.find('[data-test="loans-none"]').exists()).toBe(false);
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.findAll('[data-test="loan"]')).toHaveLength(1);
    w.unmount();
  });
});
