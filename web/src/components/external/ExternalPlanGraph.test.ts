import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it } from "vitest";
import { FREAKS, freaksPlan, ROUGE } from "../../../tests/fixtures/freaks-plan";
import ExternalNodeEditDialog from "./ExternalNodeEditDialog.vue";
import ExternalPlanGraph from "./ExternalPlanGraph.vue";

describe("ExternalPlanGraph", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("part de l'item demandé et ouvre la correction de celui qu'on lui nomme", async () => {
    const w = mount(ExternalPlanGraph, {
      props: {
        plan: freaksPlan,
        selected: freaksPlan.nodes.map((n) => n.key),
        overrides: {},
        root: FREAKS,
        summary: "Import",
      },
      global: { plugins: [ElementPlus] },
    });
    // Depuis une œuvre : son édition et son univers, pas l'autre œuvre.
    expect(w.findAll('[data-test="graph-card"]')).toHaveLength(3);
    expect(w.get('[data-test="graph-canvas"]').attributes("aria-label")).toBe(
      "Import",
    );
    w.vm.edit(ROUGE);
    await flushPromises();
    const dialog = w.getComponent(ExternalNodeEditDialog);
    expect(dialog.props("visible")).toBe(true);
    expect(dialog.props("node")?.key).toBe(ROUGE);
    w.unmount();
  });
});
