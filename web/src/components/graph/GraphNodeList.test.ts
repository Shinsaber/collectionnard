import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { expectAccessible } from "../../../tests/a11y";
import type { GraphNode } from "@/api/types";
import GraphNodeList from "./GraphNodeList.vue";

const node = (id: string, label: string, depth: number): GraphNode => ({
  id,
  type: "Volume",
  label,
  attributes: {},
  depth,
});

describe("GraphNodeList", () => {
  it("range les nœuds par profondeur, racine en tête, et ouvre un nœud au clavier", async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
    });
    const nodes = [
      node("r", "Dragon Ball", 0),
      node("b", "Tome 2", 2),
      // Un parent : profondeur négative. Il passait à « Profondeur 1 » quelle que soit sa distance.
      node("a", "Tome 1", 1),
      node("p", "Univers", -2),
    ];
    const w = mount(GraphNodeList, {
      props: {
        rootId: "r",
        nodes,
        label: (n: GraphNode) => n.label,
        typeLabel: () => "Tome",
      },
      global: { plugins: [router] },
      attachTo: document.body,
    });
    expect(w.get("summary").text()).toBe("Liste des nœuds (4)");
    expect(
      w.findAll('[data-test="graph-depth"] h3').map((h) => h.text()),
    ).toEqual(["Point de départ", "Profondeur 1", "Profondeur 2"]);
    const buttons = w.findAll<HTMLButtonElement>('[data-test="graph-node"]');
    expect(buttons.map((b) => b.text())).toEqual([
      "Dragon BallTome",
      "Tome 1Tome",
      "Tome 2Tome",
      "UniversTome",
    ]);
    await buttons[1]!.trigger("click");
    expect(w.emitted("open")).toEqual([[nodes[2]]]);
    expect(w.get('[data-test="graph-relations-link"]').attributes("href")).toBe(
      "/items/r",
    );
    await expectAccessible(w, "GraphNodeList");
    w.unmount();
  });
});
