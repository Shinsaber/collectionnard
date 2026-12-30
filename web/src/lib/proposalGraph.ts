// Une proposition en graphe d'item (`GraphCanvas`) : les items de sa charge, et les fiches du catalogue qu'elle relie.
import type {
  GraphNode,
  GraphResponse,
  ProposalItemRef,
  ProposalPayload,
} from "@/api/types";
import { depthReader, widestRoot } from "./graphDepths";

/** Vu de l'item proposé d'où l'on en voit le plus. `typeName` : nom technique d'un type, par son id. */
export function proposalGraph(
  payload: ProposalPayload,
  linked: readonly ProposalItemRef[],
  typeName: (id: string) => string,
): GraphResponse | undefined {
  const items = payload.items ?? [];
  const own = new Set(items.map((it) => it.id));
  const refs = linked.filter((l) => !own.has(l.id));
  const known = new Set([...own, ...refs.map((l) => l.id)]);
  const relations = (payload.relations ?? []).filter(
    (r) => known.has(r.source_item_id) && known.has(r.target_item_id),
  );
  const links = relations.map((r) => ({
    from: r.source_item_id,
    to: r.target_item_id,
  }));
  // Une proposition peut ne contenir que des relations entre des fiches existantes.
  const root = widestRoot(
    [...items.map((it) => it.id), ...refs.map((l) => l.id)],
    links,
  );
  if (!root) return undefined;

  const depths = depthReader(links)(root);
  const nodes: GraphNode[] = [
    ...items.map((it) => ({ ...it, label: "" })),
    ...refs.map((l) => ({ ...l, attributes: {} })),
  ]
    .filter((n) => depths.has(n.id))
    .map((n) => ({
      id: n.id,
      type: typeName(n.item_type_id),
      label: n.label,
      attributes: n.attributes,
      depth: depths.get(n.id)!,
    }));
  return {
    root: nodes.find((n) => n.id === root)!,
    nodes: nodes.filter((n) => n.id !== root),
    edges: relations
      .filter(
        (r) => depths.has(r.source_item_id) && depths.has(r.target_item_id),
      )
      .map((r) => ({
        source_id: r.source_item_id,
        target_id: r.target_item_id,
        relation_type: typeName(r.relation_type_id),
        attributes: r.attributes,
      })),
    truncated: false,
  };
}
