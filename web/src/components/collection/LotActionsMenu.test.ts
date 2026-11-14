import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it } from "vitest";
import type { CollectionItem, Loan } from "@/api/types";
import type { LotCommand } from "@/lib/lots";
import LotActionsMenu from "./LotActionsMenu.vue";

const ALL: LotCommand[] = ["edit", "split", "merge", "lend", "loans", "remove"];

const loan = (quantity: number) =>
  ({ id: `p${quantity}`, quantity, borrower_name: "Camille" }) as Loan;
const lot = (quantity: number, loans: Loan[] = []) =>
  ({
    id: "l1",
    collection_id: "c1",
    item_id: "i1",
    quantity,
    attributes: {},
    loans,
  }) as unknown as CollectionItem;

async function openMenu(l: CollectionItem, commands: LotCommand[] = ALL) {
  const w = mount(LotActionsMenu, {
    props: { lot: l, label: "Astérix", commands },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.find('[data-test="lot-actions"]').trigger("click");
  await flushPromises();
  return w;
}
const items = () =>
  [...document.body.querySelectorAll(".el-dropdown-menu__item")].map((li) =>
    li.textContent?.trim(),
  );

describe("LotActionsMenu", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("nomme le bouton d'après l'item et propose toutes les actions d'un lot de plusieurs exemplaires", async () => {
    const w = await openMenu(lot(3));
    expect(w.find('[data-test="lot-actions"]').attributes("aria-label")).toBe(
      "Actions sur « Astérix »",
    );
    expect(items()).toEqual([
      "Modifier les attributs",
      "Scinder le lot",
      "Fusionner dans un autre lot",
      "Prêter…",
      "Prêts…",
      "Retirer de la collection",
    ]);
    w.unmount();
  });

  it("ne propose pas de scinder un lot d'un seul exemplaire", async () => {
    const w = await openMenu(lot(1));
    expect(document.body.querySelector('[data-test="lot-split"]')).toBeNull();
    expect(items()).not.toContain("Scinder le lot");
    expect(items()).toContain("Fusionner dans un autre lot");
    w.unmount();
  });

  it("ne propose pas de prêter un lot dont tous les exemplaires sont prêtés", async () => {
    const w = await openMenu(lot(2, [loan(1), loan(1)]));
    expect(document.body.querySelector('[data-test="lot-lend"]')).toBeNull();
    expect(
      document.body.querySelector('[data-test="lot-loans"]'),
    ).not.toBeNull();
    w.unmount();
  });

  it("n'affiche que les actions permises par la page", async () => {
    const w = await openMenu(lot(3), ["edit", "remove"]);
    expect(items()).toEqual([
      "Modifier les attributs",
      "Retirer de la collection",
    ]);
    w.unmount();
  });

  it("émet l'action choisie", async () => {
    const w = await openMenu(lot(3));
    (
      document.body.querySelector('[data-test="lot-split"]') as HTMLElement
    ).click();
    await flushPromises();
    expect(w.emitted("command")).toEqual([["split"]]);
    w.unmount();
  });
});
