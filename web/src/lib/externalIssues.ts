// Erreurs d'une simulation d'import externe, rattachées à l'aperçu : quel item, quelle relation, et où dans le graphe.
// Le rapport du serveur ne connaît que des id ; l'aperçu, que des clés de nœuds. Fonctions pures, sans Vue.
import type {
  ExternalImportReport,
  ExternalNode,
  ExternalPlan,
  ExternalRelation,
  GraphEdge,
  GraphNode,
  GraphResponse,
  ImportError,
} from "@/api/types";
import { effectiveAttributes, type Overrides } from "./externalPlan";

export interface PlanIssue {
  key: string;
  error: ImportError;
  /** Item refusé. */
  node?: ExternalNode;
  /** Relation refusée, et les items qu'elle relie. */
  relation?: ExternalRelation;
  from?: ExternalNode;
  to?: ExternalNode;
  /** Relations refusées seulement parce que cet item l'est : elles passent avec lui. */
  dependents: number;
}

export function locateIssues(
  plan: ExternalPlan,
  report: ExternalImportReport,
): PlanIssue[] {
  const nodes = new Map(plan.nodes.map((n) => [n.key, n]));
  const byId = new Map<string, ExternalNode>();
  for (const n of plan.nodes)
    if (n.existing_item_id) byId.set(n.existing_item_id, n);
  for (const [key, id] of Object.entries(report.item_ids)) {
    const node = nodes.get(key);
    if (node) byId.set(id, node);
  }

  const issues: PlanIssue[] = [];
  /** Items nouveaux refusés : rien en base, donc leurs relations tombent avec eux. */
  const refused = new Map<ExternalNode, PlanIssue>();
  report.errors.forEach((error, i) => {
    const issue: PlanIssue = { key: String(i), error, dependents: 0 };
    if (error.entity === "items" && error.id) {
      issue.node = byId.get(error.id);
      if (issue.node && !issue.node.existing_item_id)
        refused.set(issue.node, issue);
    } else if (error.relation) {
      const ends = error.relation;
      issue.from = byId.get(ends.source_item_id);
      issue.to = byId.get(ends.target_item_id);
      const cause =
        (issue.from && refused.get(issue.from)) ??
        (issue.to && refused.get(issue.to));
      if (cause) {
        cause.dependents++;
        return;
      }
      issue.relation = plan.relations.find(
        (r) =>
          r.relation_type_id === ends.relation_type_id &&
          r.from === issue.from?.key &&
          r.to === issue.to?.key,
      );
    }
    issues.push(issue);
  });
  return issues;
}

/** Relations que l'import écrirait : chaque bout coché ou déjà au catalogue, et l'un des deux au moins coché. */
export function writtenRelations(
  plan: ExternalPlan,
  selected: readonly string[],
): ExternalRelation[] {
  const on = new Set(selected);
  const known = new Set(
    plan.nodes
      .filter((n) => on.has(n.key) || n.existing_item_id)
      .map((n) => n.key),
  );
  return plan.relations.filter(
    (r) =>
      known.has(r.from) && known.has(r.to) && (on.has(r.from) || on.has(r.to)),
  );
}

/** Profondeur des nœuds vus d'un point de départ : ce qu'il contient (> 0), ce qui le contient (< 0). */
function depthsFrom(
  relations: ExternalRelation[],
  root: string,
): Map<string, number> {
  const depths = new Map([[root, 0]]);
  for (const side of [1, -1]) {
    let front = [root];
    for (let depth = side; front.length > 0; depth += side) {
      const next: string[] = [];
      for (const r of relations) {
        const [near, far] = side === 1 ? [r.from, r.to] : [r.to, r.from];
        if (!front.includes(near) || depths.has(far)) continue;
        depths.set(far, depth);
        next.push(far);
      }
      front = next;
    }
  }
  return depths;
}

const troubled = (issue: PlanIssue) =>
  [issue.node, issue.from, issue.to].flatMap((n) => (n ? [n.key] : []));

/** Point de départ du graphe : une œuvre d'où toutes les erreurs se voient, sinon l'item de la première erreur. */
export function issueRoot(
  plan: ExternalPlan,
  selected: readonly string[],
  issues: PlanIssue[],
): string | undefined {
  const keys = issues.flatMap(troubled);
  const relations = writtenRelations(plan, selected);
  const work = plan.nodes.find((n) => {
    if (n.role !== "work" || !selected.includes(n.key)) return false;
    const seen = depthsFrom(relations, n.key);
    return keys.every((k) => seen.has(k));
  });
  return keys.length > 0 ? (work?.key ?? keys[0]) : undefined;
}

/** Rôles d'où un import se lit d'ensemble, dans l'ordre de préférence. */
const OVERVIEW_ROLES = ["work", "universe", "edition", "season", "collection"];

/** Point de départ d'un import sans erreur : l'item d'où l'on en voit le plus, une œuvre de préférence. */
export function overviewRoot(
  plan: ExternalPlan,
  selected: readonly string[],
): string | undefined {
  const relations = writtenRelations(plan, selected);
  const linked = new Set(relations.flatMap((r) => [r.from, r.to]));
  let best: string | undefined;
  let most = 0;
  for (const role of OVERVIEW_ROLES)
    for (const n of plan.nodes) {
      if (n.role !== role || !linked.has(n.key)) continue;
      const seen = depthsFrom(relations, n.key).size;
      if (seen > most) [best, most] = [n.key, seen];
    }
  return best;
}

export interface GraphMarks {
  /** Items refusés. */
  nodes: ReadonlySet<string>;
  /** Relations refusées. */
  edges: ReadonlySet<GraphEdge>;
}

/** L'aperçu en graphe d'item (`GraphCanvas`), vu de `root` ; `typeName` : nom technique d'un type, par son id. */
export function planGraph(
  plan: ExternalPlan,
  selected: readonly string[],
  overrides: Overrides,
  issues: PlanIssue[],
  root: string,
  typeName: (id: string) => string,
): { graph: GraphResponse; marks: GraphMarks } {
  const relations = writtenRelations(plan, selected);
  const depths = depthsFrom(relations, root);
  const nodes: GraphNode[] = plan.nodes
    .filter((n) => depths.has(n.key))
    .map((n) => ({
      id: n.key,
      type: typeName(n.item_type_id),
      label: "",
      attributes: effectiveAttributes(n, overrides),
      depth: depths.get(n.key)!,
    }));
  const refused = new Set(issues.map((i) => i.relation));
  const refusedEdges = new Set<GraphEdge>();
  const edges = relations
    .filter((r) => depths.has(r.from) && depths.has(r.to))
    .map((r) => {
      const edge: GraphEdge = {
        source_id: r.from,
        target_id: r.to,
        relation_type: typeName(r.relation_type_id),
        attributes: r.attributes,
      };
      if (refused.has(r)) refusedEdges.add(edge);
      return edge;
    });
  return {
    graph: {
      root: nodes.find((n) => n.id === root)!,
      nodes: nodes.filter((n) => n.id !== root),
      edges,
      truncated: false,
    },
    marks: {
      nodes: new Set(issues.flatMap((i) => (i.node ? [i.node.key] : []))),
      edges: refusedEdges,
    },
  };
}
