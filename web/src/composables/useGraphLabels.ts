// Textes du graphe des relations, tirés des schémas des méta-types dans la langue courante : le graphe ne porte que
// le nom technique de ses types (`GraphNode.type`, `GraphEdge.relation_type`).
import { computed } from "vue";
import type { GraphEdge, GraphNode, GraphResponse } from "@/api/types";
import { useLang } from "@/composables/useLang";
import {
  fieldLabel,
  fieldValue,
  orderedKeys,
  renderLabel,
  sortKeys,
  sortRank,
  typeTitle,
} from "@/lib/schema";
import { useMetaTypes } from "@/stores/metaTypes";

/** Relation d'un nœud, vue de lui. */
export interface NodeLink {
  key: string;
  outgoing: boolean;
  relation: string;
  title: string;
  /** Rang et attributs de la relation, "" sans aucun. */
  details: string;
}

export function useGraphLabels() {
  const { lang } = useLang();
  const metaTypes = useMetaTypes();

  const itemTypes = computed(
    () => new Map(metaTypes.itemTypes.map((it) => [it.name, it])),
  );
  const relationTypes = computed(
    () => new Map(metaTypes.relationTypes.map((rt) => [rt.name, rt])),
  );

  const itemSchema = (type: string) => metaTypes.itemTypeSchemasByName[type];
  const relationSchema = (type: string) =>
    metaTypes.relationTypeSchemasByName[type];
  const typeName = (type: string) =>
    typeTitle(itemTypes.value.get(type), lang.value) || type;
  const relationName = (type: string) =>
    typeTitle(relationTypes.value.get(type), lang.value) || type;

  /**
   * Le serveur calcule `label` en français : recalculé ici, repli sur le sien. Une fiche dont on n'a que le libellé
   * (proposition) le garde : un modèle sans valeurs ne rendrait que sa ponctuation.
   */
  const nodeTitle = (n: GraphNode) =>
    (Object.keys(n.attributes).length > 0 &&
      renderLabel(itemSchema(n.type), n.attributes, lang.value)) ||
    n.label ||
    n.id.slice(0, 8);

  /** Rang de la relation (`x-sort` de son type, audit C-008) : « #1.2 », "" sans rang. */
  function edgeRank(e: GraphEdge): string {
    const rank = sortRank(relationSchema(e.relation_type), e.attributes);
    return rank && `#${rank}`;
  }

  /** Autres attributs de la relation, libellés. */
  function edgeDetails(e: GraphEdge): string {
    const schema = relationSchema(e.relation_type);
    const attrs = e.attributes ?? {};
    const ranked = sortKeys(schema);
    return orderedKeys(schema, attrs)
      .filter((k) => !ranked.includes(k) && attrs[k] != null && attrs[k] !== "")
      .map(
        (k) =>
          `${fieldLabel(schema, k, lang.value)} ${fieldValue(schema, k, attrs[k], lang.value)}`,
      )
      .join(" · ");
  }

  /** Toutes les relations d'un nœud dans le graphe. */
  function nodeLinks(graph: GraphResponse, id: string): NodeLink[] {
    const nodes = new Map([graph.root, ...graph.nodes].map((n) => [n.id, n]));
    return graph.edges.flatMap((e, i) => {
      const outgoing = e.source_id === id;
      const other = nodes.get(outgoing ? e.target_id : e.source_id);
      if ((!outgoing && e.target_id !== id) || !other) return [];
      return [
        {
          key: String(i),
          outgoing,
          relation: relationName(e.relation_type),
          title: nodeTitle(other),
          details: [edgeRank(e), edgeDetails(e)].filter(Boolean).join(" · "),
        },
      ];
    });
  }

  return {
    itemSchema,
    relationSchema,
    typeName,
    relationName,
    nodeTitle,
    edgeRank,
    edgeDetails,
    nodeLinks,
  };
}
