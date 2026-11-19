import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import type { CollectionItem, Loan } from "@/api/types";
import LoanFlag from "./LoanFlag.vue";

const loan = (over: Partial<Loan>): Loan => ({
  id: "p1",
  lot_id: "l1",
  collection_id: "c1",
  quantity: 1,
  borrower_name: "Camille",
  lent_at: "2026-11-01",
  overdue: false,
  note: "",
  created_at: "",
  updated_at: "",
  ...over,
});
const lot = (loans?: Loan[]) =>
  ({
    id: "l1",
    collection_id: "c1",
    item_id: "i1",
    quantity: 5,
    attributes: {},
    loans,
  }) as CollectionItem;

const flag = (l: CollectionItem) =>
  mount(LoanFlag, { props: { lot: l } }).find('[data-test="loan-flag"]');

describe("LoanFlag", () => {
  it("ne rend rien pour un lot sans prêt", () => {
    expect(flag(lot()).exists()).toBe(false);
    expect(flag(lot([])).exists()).toBe(false);
  });

  it("compte les exemplaires prêtés et nomme chaque emprunteur une seule fois", () => {
    const f = flag(
      lot([
        loan({
          id: "p1",
          quantity: 2,
          borrower: { username: "cam", display_name: "Camille D." },
        }),
        loan({ id: "p2", borrower_name: "Dom" }),
        loan({
          id: "p3",
          borrower: { username: "cam", display_name: "Camille D." },
        }),
      ]),
    );
    expect(f.text()).toBe("4 prêtés · Camille D., Dom");
    expect(f.attributes("title")).toBeUndefined();
    expect(f.find(".pi-exclamation-triangle").exists()).toBe(false);
  });

  it("accorde le libellé à un seul exemplaire", () => {
    expect(flag(lot([loan({})])).text()).toBe("1 prêté · Camille");
  });

  // Audit U-036 : le retard n'était dit que par le rouge, une icône masquée et une infobulle, que le toucher n'ouvre pas.
  it("dit en toutes lettres qu'un prêt est en retard, en plus de la marque d'alerte", () => {
    const f = flag(
      lot([
        loan({ id: "p1" }),
        loan({ id: "p2", borrower_name: "Dom", overdue: true }),
      ]),
    );
    expect(f.find(".pi-exclamation-triangle").exists()).toBe(true);
    expect(f.text()).toBe("2 prêtés · Camille, Dom · En retard");
    expect(f.attributes("title")).toBeUndefined();
    expect(f.classes()).toContain("text-danger");
    expect(f.classes()).not.toContain("bg-tint");
  });
});
