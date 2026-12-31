// Lecture de l'aperçu d'un import externe (POST /external/bd-manga/preview) : regroupement
// pour l'affichage, sélection par défaut, relation qui rattache un nœud à son parent.
// Le vocabulaire (`role`) est celui du connecteur, pas des ItemTypes : aucun type n'est codé ici.
import type {
  ExternalNode,
  ExternalPlacement,
  ExternalPlan,
  ExternalRelation,
} from "@/api/types";
import type { Lang } from "@/i18n/langs";
import { displayValue, renderLabel, type Schema } from "./schema";

/** Étapes de l'import, telles que l'adresse les nomme (`?step=`). */
export const EXTERNAL_STEPS = [
  "search",
  "selection",
  "simulation",
  "done",
] as const;

export interface EditionGroup {
  edition: ExternalNode;
  publishers: ExternalNode[];
  /** Collections d'éditeur (Folio…) où se rangent l'édition ou ses tomes. */
  collections: ExternalNode[];
  volumes: ExternalNode[];
}

export interface PlanGroups {
  /** Œuvre, univers, personnes (dans l'ordre de l'aperçu). */
  main: ExternalNode[];
  editions: EditionGroup[];
}

const MAIN_ROLES = ["work", "universe", "person"] as const;

export function groupPlan(plan: ExternalPlan): PlanGroups {
  const main = MAIN_ROLES.flatMap((role) =>
    plan.nodes.filter((n) => n.role === role),
  );
  // Éditions, et saisons d'une série (leurs épisodes ont le rôle « volume »).
  const editions = plan.nodes
    .filter((n) => n.role === "edition" || n.role === "season")
    .map((edition) => ({
      edition,
      publishers: plan.nodes.filter(
        (n) => n.role === "publisher" && n.parent === edition.key,
      ),
      collections: plan.nodes.filter(
        (n) => n.role === "collection" && n.parent === edition.key,
      ),
      volumes: plan.nodes.filter(
        (n) => n.role === "volume" && n.parent === edition.key,
      ),
    }));
  return { main, editions };
}

/** Clés sélectionnées par défaut (hors tomes au numéro déjà pris, versions à part et tomes sans numéro). */
export function defaultSelection(plan: ExternalPlan): string[] {
  return plan.nodes.filter((n) => n.selected).map((n) => n.key);
}

/**
 * Sélection gardée quand l'aperçu est refait (œuvre d'une édition changée) : les choix faits restent, les nœuds
 * nouveaux prennent leur état par défaut, ceux qui ont disparu sont oubliés.
 */
export function keepSelection(
  before: ExternalPlan,
  after: ExternalPlan,
  selected: string[],
): string[] {
  const known = new Set(before.nodes.map((n) => n.key));
  const on = new Set(selected);
  return after.nodes
    .filter((n) => (known.has(n.key) ? on.has(n.key) : n.selected))
    .map((n) => n.key);
}

/** Œuvre d'une édition dans l'aperçu. */
export function workOf(
  plan: ExternalPlan,
  edition: ExternalNode,
): ExternalNode | undefined {
  return plan.nodes.find((n) => n.role === "work" && n.key === edition.parent);
}

/** Nom d'un nœud à l'écran : le libellé de son type, comme pour un item du catalogue (audit C-039). */
export function nodeLabel(
  node: ExternalNode | null | undefined,
  itemTypes: readonly { id: string; attributes_schema?: unknown }[],
  lang: Lang,
): string {
  const type = itemTypes.find((it) => it.id === node?.item_type_id);
  return renderLabel(
    type?.attributes_schema as Schema | undefined,
    node?.attributes,
    lang,
  );
}

/** Titre seul d'un nœud : le contrat de l'import (`ExternalPlacement.title`) crée ou retrouve une œuvre par lui. */
export function nodeTitle(node: ExternalNode, lang: Lang): string {
  return displayValue(node.attributes.title, lang);
}

/** Choix envoyé pour rattacher une édition à une œuvre de l'aperçu ; `{}` : celle choisie à la recherche. */
export function placementOf(work: ExternalNode): ExternalPlacement {
  if (work.existing_item_id) return { item_id: work.existing_item_id };
  // Œuvre tirée d'une notice d'édition : retrouvée par son type et son titre.
  if (work.key.startsWith("work:"))
    return { item_type_id: work.item_type_id, title: nodeTitle(work, "fr") };
  return {};
}

/** Relation qui relie un nœud à son parent (ex. rôles d'une personne sur l'œuvre). */
export function parentRelation(
  plan: ExternalPlan,
  node: ExternalNode,
): ExternalRelation | undefined {
  if (!node.parent) return undefined;
  return plan.relations.find(
    (r) =>
      (r.from === node.parent && r.to === node.key) ||
      (r.from === node.key && r.to === node.parent),
  );
}

/** Relations d'une collection d'éditeur vers ce qu'elle contient dans l'aperçu : elles portent les numéros. */
export function collectionRelations(
  plan: ExternalPlan,
  node: ExternalNode,
): ExternalRelation[] {
  if (node.role !== "collection") return [];
  const items = new Set(
    plan.nodes
      .filter((n) => n.role === "edition" || n.role === "volume")
      .map((n) => n.key),
  );
  return plan.relations.filter((r) => r.from === node.key && items.has(r.to));
}

/** Corrections faites dans l'aperçu : clé de nœud → attributs complets. */
export type Overrides = Record<string, Record<string, unknown>>;

/** Attributs qui seront écrits : la correction si elle existe, sinon la proposition. */
export function effectiveAttributes(
  node: ExternalNode,
  overrides: Overrides = {},
): Record<string, unknown> {
  return overrides[node.key] ?? node.attributes;
}

/** Corrections des seuls nœuds sélectionnés (le serveur refuse celles des autres). */
export function selectedOverrides(
  overrides: Overrides,
  selected: string[],
): Overrides {
  const keys = new Set(selected);
  return Object.fromEntries(
    Object.entries(overrides).filter(([k]) => keys.has(k)),
  );
}

/** Nombre de nœuds sélectionnés qui écriront quelque chose (nouveaux, à compléter ou corrigés). */
export function writtenCount(
  plan: ExternalPlan,
  selected: string[],
  overrides: Overrides = {},
): number {
  const keys = new Set(selected);
  return plan.nodes.filter(
    (n) => keys.has(n.key) && (n.status !== "unchanged" || n.key in overrides),
  ).length;
}
