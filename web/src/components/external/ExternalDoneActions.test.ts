import { mount, RouterLinkStub } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import BatchAddDialog from "@/components/collection/BatchAddDialog.vue";
import { PREQUEL, prequelPlan } from "../../../tests/fixtures/prequel-plan";
import ExternalDoneActions from "./ExternalDoneActions.vue";

function render(itemIds: Record<string, string>) {
  setActivePinia(createPinia());
  return mount(ExternalDoneActions, {
    props: { plan: prequelPlan, selected: [PREQUEL], overrides: {}, itemIds },
    global: {
      plugins: [ElementPlus],
      stubs: { RouterLink: RouterLinkStub, BatchAddDialog: true },
    },
  });
}

describe("ExternalDoneActions", () => {
  it("mène à l'œuvre, propose l'ajout à une collection et un nouvel import", async () => {
    const w = render({ [PREQUEL]: "item-1" });
    expect(w.getComponent(RouterLinkStub).props("to")).toBe("/items/item-1");
    await w.get('[data-test="external-collect"]').trigger("click");
    expect(w.getComponent(BatchAddDialog).props("visible")).toBe(true);
    await w.findAll("button").slice(-1)[0]!.trigger("click");
    expect(w.emitted("restart")).toHaveLength(1);
  });

  it("rien d'écrit : ni lien, ni ajout", () => {
    const w = render({});
    expect(w.findComponent(RouterLinkStub).exists()).toBe(false);
    expect(w.find('[data-test="external-collect"]').exists()).toBe(false);
  });
});
