import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import type { CollectionItem, GiftReservation } from "@/api/types";
import GivenGiftsBlock from "./GivenGiftsBlock.vue";

const gift = (over: Partial<GiftReservation>) =>
  ({
    id: "g1",
    quantity: 1,
    status: "given",
    mine: false,
    left_list: false,
    expired: false,
    item_id: "i1",
    expires_at: "2026-12-31",
    created_at: "",
    updated_at: "",
    ...over,
  }) as GiftReservation;
const lot = (gifts?: GiftReservation[]) =>
  ({
    id: "l1",
    collection_id: "c1",
    item_id: "i1",
    quantity: 3,
    attributes: {},
    gifts,
  }) as CollectionItem;

const mountBlock = (l: CollectionItem) =>
  mount(GivenGiftsBlock, {
    props: { lot: l },
    global: { plugins: [ElementPlus] },
  });

describe("GivenGiftsBlock", () => {
  it("nomme l'offrant et le nombre d'exemplaires de chaque cadeau remis", () => {
    const w = mountBlock(
      lot([
        gift({ giver: { username: "cam", display_name: "Camille" } }),
        gift({ id: "g2", quantity: 2, giver: { username: "dom" } }),
      ]),
    );
    const rows = w.findAll('[data-test="given-gift"]');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain("1 offert par Camille");
    expect(rows[1]!.text()).toContain("2 offerts par dom");
    expect(rows[0]!.find('[data-test="gift-receive"]').text()).toBe(
      "Bien reçu",
    );
    expect(rows[0]!.find('[data-test="gift-decline"]').text()).toBe("Pas reçu");
  });

  it("ne montre rien quand aucun cadeau n'a été remis", () => {
    const w = mountBlock(lot());
    expect(w.findAll('[data-test="given-gift"]')).toHaveLength(0);
  });

  it("émet « Bien reçu » ou « Pas reçu » avec le cadeau visé", async () => {
    const second = gift({ id: "g2", giver: { username: "dom" } });
    const w = mountBlock(lot([gift({ giver: { username: "cam" } }), second]));
    const rows = w.findAll('[data-test="given-gift"]');
    await rows[1]!.find('[data-test="gift-receive"]').trigger("click");
    await rows[1]!.find('[data-test="gift-decline"]').trigger("click");
    expect(w.emitted("receive")).toEqual([[second]]);
    expect(w.emitted("decline")).toEqual([[second]]);
  });
});
