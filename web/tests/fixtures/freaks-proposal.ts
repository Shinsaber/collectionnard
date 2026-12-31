// « Rouge » et Freaks' Squeele (freaks-plan.ts) proposés par un membre : la même sélection, au format de l'import du
// catalogue. Aussi soumise à la pile des contrôles Playwright.
import type { ProposalPayload } from "../../src/api/types";
import { CONTAINS_WORK, freaksPlan } from "./freaks-plan";

/** Identifiant stable d'un nœud de l'aperçu, dans une plage libre des seeds. */
export const freaksId = (key: string) =>
  `e0000000-0000-4000-8000-00000000fa${String(freaksPlan.nodes.findIndex((n) => n.key === key)).padStart(2, "0")}`;

/** Avec `linkedId`, l'univers contient aussi cette fiche du catalogue. */
export function freaksProposal(linkedId?: string): ProposalPayload {
  const relations = freaksPlan.relations.map((r) => ({
    relation_type_id: r.relation_type_id,
    source_item_id: freaksId(r.from),
    target_item_id: freaksId(r.to),
    attributes: r.attributes,
  }));
  if (linkedId)
    relations.push({
      relation_type_id: CONTAINS_WORK,
      source_item_id: freaksId("universe:freaks squeele"),
      target_item_id: linkedId,
      attributes: {},
    });
  return {
    format: "collectionnard.catalog",
    version: 1,
    items: freaksPlan.nodes.map((n) => ({
      id: freaksId(n.key),
      item_type_id: n.item_type_id,
      attributes: n.attributes,
    })),
    relations: relations.map((r, i) => ({
      ...r,
      id: `e0000000-0000-4000-8000-00000000fb${String(i).padStart(2, "0")}`,
    })),
  };
}
