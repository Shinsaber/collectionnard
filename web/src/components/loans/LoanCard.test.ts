import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Loan } from "@/api/types";
import { today } from "@/lib/loans";
import { answerConfirm } from "../../../tests/messageBox";
import LoanCard from "./LoanCard.vue";

const api = vi.hoisted(() => ({ update: vi.fn(), remove: vi.fn() }));
vi.mock("@/api/client", () => ({
  loanApi: api,
  extractApiError: () => ({ message: "" }),
}));

const loan: Loan = {
  id: "p1",
  lot_id: "l1",
  collection_id: "c1",
  quantity: 2,
  borrower: { username: "cam", display_name: "Camille" },
  borrower_name: "Camille",
  lent_at: "2026-11-01",
  due_at: "2026-11-05",
  overdue: true,
  note: "le coffret",
  owner: { username: "user" },
  created_at: "",
  updated_at: "",
};

function mountCard(props: { loan: Loan; borrowerSide?: boolean }) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  return mount(LoanCard, {
    props,
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
}

describe("LoanCard", () => {
  beforeEach(() => {
    api.update.mockReset().mockResolvedValue({});
  });

  it("côté prêteur : l'emprunteur, le retard, et « Rendu aujourd'hui » qui garde le reste du prêt", async () => {
    const w = mountCard({ loan });
    expect(w.text()).toContain("Prêté à Camille");
    expect(w.find('[data-test="loan-overdue"]').exists()).toBe(true);
    await w.find('[data-test="loan-return"]').trigger("click");
    // Audit U-052 : la carte quitte la liste et rien ne rouvre le prêt : un toucher manqué ne le clôt plus.
    expect(await answerConfirm(false)).toMatch(
      /^Camille a rendu ce prêt aujourd'hui \?/,
    );
    expect(api.update).not.toHaveBeenCalled();
    await w.find('[data-test="loan-return"]').trigger("click");
    await answerConfirm(true);
    await vi.waitFor(() => expect(api.update).toHaveBeenCalled());
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith("p1", {
      quantity: 2,
      lent_at: "2026-11-01",
      due_at: "2026-11-05",
      returned_at: today(),
      note: "le coffret",
    });
    expect(w.emitted("changed")).toBeTruthy();
  });

  // Audit U-021 : Chrome émet `change` à chaque segment saisi au clavier ; chacun enregistrait la date.
  it("enregistre la date de retour à la sortie du champ, une seule fois", async () => {
    const w = mountCard({ loan });
    const input = w.find('input[data-test="loan-due-edit"]');
    for (const v of ["0002-11-20", "0020-11-20", "2027-11-20"])
      await input.setValue(v);
    await flushPromises();
    expect(api.update).not.toHaveBeenCalled();

    await input.trigger("blur");
    await flushPromises();
    expect(api.update).toHaveBeenCalledOnce();
    expect(api.update).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({ due_at: "2027-11-20" }),
    );
    // Entrée puis sortie du champ : rien de plus.
    await input.trigger("keydown", { key: "Enter" });
    await input.trigger("blur");
    await flushPromises();
    expect(api.update).toHaveBeenCalledOnce();
  });

  it("côté emprunteur : le prêteur nommé, sans action", () => {
    const w = mountCard({ loan, borrowerSide: true });
    expect(w.text()).toContain("Prêté par user");
    expect(w.find('[data-test="loan-return"]').exists()).toBe(false);
    expect(w.text()).not.toContain("le coffret");
  });
});
