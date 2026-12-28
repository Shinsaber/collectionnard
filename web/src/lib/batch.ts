// Sélection de plusieurs items ou lots (version 1.0, lot 5) : candidats d'un ajout groupé, plages de rangs
// (« 1-12, 15 »), schéma des attributs communs. Rien de métier : les enfants d'un item sont les cibles de ses
// relations `x-completeness`, leur rang les clés `x-sort`.
import type {
  ExternalPlan,
  Item,
  ItemRelation,
  ItemType,
  RelationType,
} from "@/api/types";
import type { Lang } from "@/i18n/langs";
import { effectiveAttributes, type Overrides } from "./externalPlan";
import {
  isCompleteness,
  isImageGallery,
  itemLabel,
  rankValues,
  type Schema,
} from "./schema";

/** Item proposé à un ajout groupé. */
export interface BatchCandidate {
  id: string;
  typeId: string;
  label: string;
  /** Valeurs des clés de rang de sa relation au parent, [] sans rang. */
  rank: (number | null)[];
  /** Place dans son parent, partagée par les versions d'un même tome (`placeOf`) ; la sienne sans elle. */
  place?: string;
}

/**
 * Place d'une partie, comme la compte le serveur (`compositionPlaces`) : les items d'un même type au même rang complet
 * sont des versions l'un de l'autre (un tome et son collector) ; sans rang complet, un item a sa propre place.
 */
export function placeOf(
  itemId: string,
  typeId: string,
  relationTypeId: string,
  rank: (number | null)[],
): string {
  return rank.length && !rank.includes(null)
    ? [relationTypeId, typeId, ...rank].join("/")
    : itemId;
}

/** Places dont aucune version n'est possédée : leurs versions, dans l'ordre des candidats. */
export function missingPlaces(
  candidates: BatchCandidate[],
  isOwned: (c: BatchCandidate) => boolean,
): BatchCandidate[][] {
  const places = new Map<string, BatchCandidate[]>();
  for (const c of candidates) {
    const key = c.place ?? c.id;
    places.set(key, [...(places.get(key) ?? []), c]);
  }
  return [...places.values()].filter((versions) => !versions.some(isOwned));
}

/** Rang affiché (« 12 », « 2.3 »), "" sans rang. */
export function rankText(c: Pick<BatchCandidate, "rank">): string {
  return c.rank.filter((v) => v !== null).join(".");
}

/** Types de relation de composition qui partent d'un item de ce type. */
export function partRelationTypes(
  relationTypes: RelationType[],
  itemTypeId: string,
): RelationType[] {
  return relationTypes.filter(
    (rt) =>
      isCompleteness(rt.attributes_schema) &&
      (rt.source_item_type_ids ?? []).includes(itemTypeId),
  );
}

/** Enfants de parentId parmi ses relations (complétées de leurs types), chacun une fois, dans leur ordre. */
export function partsOf(
  relations: ItemRelation[],
  parentId: string,
  lang: Lang,
): BatchCandidate[] {
  const out = new Map<string, BatchCandidate>();
  for (const r of relations) {
    const schema = r.relation_type?.attributes_schema;
    const child = r.target_item;
    if (r.source_item_id !== parentId || !child || !isCompleteness(schema))
      continue;
    if (out.has(child.id)) continue;
    const rank = rankValues(schema, r.attributes);
    out.set(child.id, {
      id: child.id,
      typeId: child.item_type_id,
      label: itemLabel(child, lang),
      rank,
      place: placeOf(child.id, child.item_type_id, r.relation_type_id, rank),
    });
  }
  return [...out.values()];
}

/** Items d'une liste (page « Scanner »), chacun une fois. */
export function candidatesOf(items: Item[], lang: Lang): BatchCandidate[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return [...byId.values()].map((i) => ({
    id: i.id,
    typeId: i.item_type_id,
    label: itemLabel(i, lang),
    rank: [],
  }));
}

/** Items écrits par un import externe, dans l'ordre de l'aperçu, avec leur rang dans l'œuvre ou l'édition importée. */
export function importedCandidates(
  plan: ExternalPlan,
  selected: string[],
  overrides: Overrides,
  itemIds: Record<string, string>,
  types: { items: ItemType[]; relations: RelationType[] },
  lang: Lang,
): BatchCandidate[] {
  const out = new Map<string, BatchCandidate>();
  for (const node of plan.nodes) {
    const id = itemIds[node.key];
    if (!id || !selected.includes(node.key) || out.has(id)) continue;
    const parts = plan.relations
      .filter((r) => r.to === node.key)
      .map((r) => ({
        typeId: r.relation_type_id,
        attributes: r.attributes,
        schema: types.relations.find((rt) => rt.id === r.relation_type_id)
          ?.attributes_schema,
      }))
      .find((r) => isCompleteness(r.schema));
    const rank = parts ? rankValues(parts.schema, parts.attributes) : [];
    const item_type = types.items.find((it) => it.id === node.item_type_id);
    out.set(id, {
      id,
      typeId: node.item_type_id,
      label: itemLabel(
        {
          id,
          item_type,
          attributes: effectiveAttributes(node, overrides),
        } as Item,
        lang,
      ),
      rank,
      place: placeOf(id, node.item_type_id, parts?.typeId ?? "", rank),
    });
  }
  return [...out.values()];
}

const RANGE = /^(\d+(?:\.\d+)*)(?:-(\d+(?:\.\d+)*))?$/;

/**
 * Lit une liste de rangs : « 1-12, 15 », « 1 à 12 ; 15 », « 1.3-1.8 » (disque 1, pistes 3 à 8). Rend un test sur un
 * candidat, ou `null` si le texte ne se lit pas. Un rang moins précis que celui du candidat vaut pour tout ce qu'il
 * contient (« 1 » : tout le disque 1) ; un rang à une seule clé est un nombre (« 12.5 » : le tome 12,5).
 */
export function parseRanks(
  text: string,
): ((c: Pick<BatchCandidate, "rank">) => boolean) | null {
  const tokens = text
    .replace(/\s*(?:[-–—]|\bto\b|(?<=\s)à(?=\s))\s*/g, "-")
    .split(/[\s,;]+/)
    .filter(Boolean);
  const ranges = tokens.map((tk) => RANGE.exec(tk));
  if (!ranges.length || ranges.some((m) => !m)) return null;
  return ({ rank }) =>
    rank.length > 0 &&
    ranges.some((m) => {
      const from = m![1]!;
      const to = m![2] ?? from;
      const a = compareTo(rank, from);
      const b = compareTo(rank, to);
      if (a === null || b === null) return false;
      return (a >= 0 && b <= 0) || (a <= 0 && b >= 0); // « 12-1 » se lit comme « 1-12 »
    });
}

/** Compare un rang à une borne, sur les seules clés que la borne nomme ; `null` si une valeur manque. */
function compareTo(rank: (number | null)[], bound: string): number | null {
  const parts =
    rank.length === 1 ? [Number(bound)] : bound.split(".").map(Number);
  if (parts.some(Number.isNaN)) return null;
  for (const [i, p] of parts.entries()) {
    const v = rank[i];
    if (v === null || v === undefined) return null;
    if (v !== p) return v - p;
  }
  return 0;
}

/**
 * Schéma des attributs communs à plusieurs lots : sans galerie (une photo montre un seul exemplaire). `partial`
 * (modification) : rien n'est requis ni prérempli, seuls les champs saisis seront écrits.
 */
export function commonSchema(
  schema: Schema | null | undefined,
  partial = false,
): Schema {
  const all = (schema?.properties ?? {}) as Record<string, Schema>;
  const properties = Object.fromEntries(
    Object.entries(all)
      .filter(([k]) => !isImageGallery(schema, k))
      .map(([k, p]) => {
        if (!partial) return [k, p];
        const copy = { ...p };
        delete copy.default;
        return [k, copy];
      }),
  );
  const out: Schema = { ...schema, type: "object", properties };
  if (partial) {
    delete out.required;
    delete out.anyOf;
  }
  return out;
}

/** Champs réellement saisis : ni vides, ni texte par langue sans texte. */
export function filledAttributes(
  attrs: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(attrs).filter(([, v]) => isFilled(v)),
  );
}

function isFilled(v: unknown): boolean {
  if (v === undefined || v === null || v === "") return false;
  if (typeof v !== "object") return true;
  return Object.values(v).some(isFilled);
}
