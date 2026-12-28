import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { expectAccessible } from "../../../tests/a11y";
import { answerConfirm, confirmMessage } from "../../../tests/messageBox";
import type { Collection, CollectionItem } from "@/api/types";
import { useLotSelection } from "@/composables/useLotSelection";
import LotBatchEditDialog from "./LotBatchEditDialog.vue";
import LotBatchMoveDialog from "./LotBatchMoveDialog.vue";
import LotSelectionBar from "./LotSelectionBar.vue";

const removeLots = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({
  collectionApi: { removeLots },
  extractApiError: () => ({ message: "" }),
}));

const lot = (id: string, lent = false) =>
  ({
    id,
    quantity: 1,
    loans: lent ? [{ quantity: 1 }] : undefined,
  }) as unknown as CollectionItem;
const collection = (properties: Record<string, unknown>) =>
  ({
    id: "c1",
    collection_type: { attributes_schema: { type: "object", properties } },
  }) as unknown as Collection;

function mountBar(
  lots: CollectionItem[],
  properties: Record<string, unknown> = { state: { type: "string" } },
) {
  const selection = useLotSelection();
  selection.setActive(true);
  selection.togglePage(lots);
  const w = mount(LotSelectionBar, {
    props: { collection: collection(properties), selection },
    global: {
      plugins: [ElementPlus],
      stubs: { LotBatchEditDialog: true, LotBatchMoveDialog: true },
    },
    attachTo: document.body,
  });
  return { w, selection };
}

enableAutoUnmount(afterEach);
beforeEach(() => {
  document.body.innerHTML = "";
  removeLots.mockReset();
});

describe("useLotSelection", () => {
  it("garde les lots d'une page à l'autre ; quitter la sélection la vide", () => {
    const s = useLotSelection();
    s.setActive(true);
    s.togglePage([lot("a"), lot("b")]);
    s.toggle(lot("c"));
    s.toggle(lot("a"));
    expect([...s.lots.keys()]).toEqual(["b", "c"]);
    s.togglePage([lot("a"), lot("b")]); // incomplète : complétée
    expect(s.count).toBe(3);
    s.togglePage([lot("a"), lot("b")]); // complète : décochée
    expect([...s.lots.keys()]).toEqual(["c"]);
    s.setActive(false);
    expect(s.count).toBe(0);
  });
});

describe("LotSelectionBar", () => {
  it("retire les lots cochés sauf ceux qui sont prêtés, après confirmation", async () => {
    removeLots.mockResolvedValue({ count: 2 });
    const { w, selection } = mountBar([lot("a"), lot("b"), lot("c", true)]);
    expect(w.get('[data-test="selection-count"]').text()).toBe(
      "3 lots sélectionnés",
    );
    await expectAccessible(w, "LotSelectionBar");
    await w.get('[data-test="selection-remove"]').trigger("click");
    await flushPromises();
    expect(confirmMessage()).toContain("Retirer 2 lots");
    expect(confirmMessage()).toContain("1 lot prêté restera");
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(removeLots).toHaveBeenCalledWith("c1", ["a", "b"]),
    );
    await flushPromises();
    expect(w.emitted("changed")).toHaveLength(1);
    expect(selection.active).toBe(false);
  });

  it("que des lots prêtés : rien à confirmer, un avertissement", async () => {
    const { w } = mountBar([lot("c", true)]);
    await w.get('[data-test="selection-remove"]').trigger("click");
    await flushPromises();
    expect(confirmMessage()).toBeNull();
    expect(document.querySelector(".el-message--warning")).not.toBeNull();
  });

  it("un retrait annulé ou refusé garde la sélection", async () => {
    const { w, selection } = mountBar([lot("a")]);
    await w.get('[data-test="selection-remove"]').trigger("click");
    await answerConfirm(false);
    removeLots.mockRejectedValue(new Error("refusé"));
    await w.get('[data-test="selection-remove"]').trigger("click");
    await answerConfirm(true);
    await vi.waitFor(() => expect(removeLots).toHaveBeenCalledTimes(1));
    await flushPromises();
    expect(selection.count).toBe(1);
    expect(w.emitted("changed")).toBeUndefined();
  });

  it("sans lot coché, rien n'est possible ; un type sans attribut n'a rien à modifier", async () => {
    const { w } = mountBar([], {});
    expect(w.find('[data-test="selection-edit"]').exists()).toBe(false);
    for (const name of ["selection-move", "selection-remove"])
      expect(
        w.get(`[data-test="${name}"]`).attributes("disabled"),
      ).toBeDefined();
  });

  it("ouvre « Modifier » et « Déplacer » ; leur fin ferme la sélection", async () => {
    const { w, selection } = mountBar([lot("a")]);
    await w.get('[data-test="selection-edit"]').trigger("click");
    expect(w.findComponent(LotBatchEditDialog).props("visible")).toBe(true);
    await w.get('[data-test="selection-move"]').trigger("click");
    const move = w.findComponent(LotBatchMoveDialog);
    expect(move.props("visible")).toBe(true);
    move.vm.$emit("done");
    await nextTick();
    expect(selection.active).toBe(false);
    expect(w.emitted("changed")).toHaveLength(1);
  });
});
