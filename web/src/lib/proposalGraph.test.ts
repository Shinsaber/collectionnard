import { describe, expect, it } from "vitest";
import { ROUGE } from "../../tests/fixtures/freaks-plan";
import { freaksId, freaksProposal } from "../../tests/fixtures/freaks-proposal";
import { proposalGraph } from "./proposalGraph";

const CATALOG = { id: "e1", item_type_id: "b1", label: "Breaking Bad" };
const payload = freaksProposal(CATALOG.id);
const name = (id: string) => `type ${id}`;

describe("proposalGraph", () => {
  it("montre les items proposés et la fiche du catalogue qu'ils relient, avec son libellé", () => {
    const graph = proposalGraph(payload, [CATALOG], name)!;
    expect(graph.root.id).toBe(freaksId("universe:freaks squeele"));
    expect(graph.nodes).toHaveLength(5);
    expect(graph.edges).toHaveLength(5);
    expect(graph.nodes.find((n) => n.id === "e1")).toEqual({
      id: "e1",
      type: "type b1",
      label: "Breaking Bad",
      attributes: {},
      depth: 1,
    });
    expect(graph.nodes.find((n) => n.id === freaksId(ROUGE))?.depth).toBe(1);
  });

  it("ignore une relation dont un bout est inconnu (fiche supprimée depuis)", () => {
    expect(proposalGraph(payload, [], name)!.edges).toHaveLength(4);
  });

  it("accepte une proposition sans item, et ne rend rien sans relation", () => {
    const relations = [
      { ...payload.relations![0]!, source_item_id: "e1", target_item_id: "e2" },
    ];
    const graph = proposalGraph(
      { relations },
      [CATALOG, { ...CATALOG, id: "e2" }],
      name,
    )!;
    expect([graph.root.id, graph.nodes[0]!.id]).toEqual(["e1", "e2"]);
    expect(proposalGraph({ items: payload.items }, [], name)).toBeUndefined();
    expect(proposalGraph({}, [], name)).toBeUndefined();
  });
});
