// Propositions (P4-3b) : charge au format de l'import, résolution des conflits champ par champ.
import type { LocationQuery, LocationQueryRaw } from "vue-router";
import type {
  PayloadItem,
  Proposal,
  ProposalConflict,
  ProposalPayload,
  ProposalStatus,
  TagConflict,
} from "@/api/types";

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Charge d'une proposition pour un item (nouveau : identifiant généré). Sans `tags`, celles de l'item sont gardées. */
export function itemPayload(item: {
  id?: string;
  item_type_id: string;
  attributes: Record<string, unknown>;
  tags?: string[];
}): ProposalPayload {
  return {
    items: [
      {
        id: item.id ?? crypto.randomUUID(),
        item_type_id: item.item_type_id,
        attributes: item.attributes,
        ...(item.tags ? { tags: item.tags } : {}),
      },
    ],
    relations: [],
  };
}

const cleanTags = (names: string[]) =>
  [...new Set(names.map((n) => n.trim().toLowerCase()).filter(Boolean))].sort();

/** Étiquettes avant et après la proposition ; `null` si elle n'en dit rien ou n'y change rien. */
export function tagsChange(
  item: PayloadItem,
  base?: Proposal["base"],
): { before: string[]; after: string[] } | null {
  if (!item.tags) return null;
  const before = cleanTags(base?.tags?.[item.id] ?? []);
  const after = cleanTags(item.tags);
  return same(before, after) ? null : { before, after };
}

/** Étiquettes à trois volets : ce que la proposition ajoute et retire, appliqué aux étiquettes actuelles. */
export function mergeTags(c: TagConflict): string[] {
  const kept = c.current.filter(
    (n) => c.proposed.includes(n) || !c.base.includes(n),
  );
  return cleanTags([...kept, ...c.proposed.filter((n) => !c.base.includes(n))]);
}

export type Side = "current" | "proposed";

/**
 * Champs en conflit : changés depuis le départ **et** différents de la proposition.
 * Un champ changé seulement d'un côté n'est pas un conflit (on garde ce changement).
 */
export function conflictFields(c: ProposalConflict): string[] {
  const base = c.base ?? {};
  const cur = c.current ?? {};
  const prop = c.proposed ?? {};
  const keys = [
    ...new Set([
      ...Object.keys(base),
      ...Object.keys(cur),
      ...Object.keys(prop),
    ]),
  ];
  return keys.filter(
    (k) =>
      !same(cur[k], prop[k]) &&
      !same(base[k], cur[k]) &&
      !same(base[k], prop[k]),
  );
}

/**
 * Attributs fusionnés à trois volets : chaque champ prend le côté qui l'a changé depuis le
 * départ ; un champ changé des deux côtés prend le choix du modérateur (proposé par défaut).
 */
export function mergeConflict(
  c: ProposalConflict,
  choices: Record<string, Side> = {},
): Record<string, unknown> {
  const base = c.base ?? {};
  const cur = c.current ?? {};
  const prop = c.proposed ?? {};
  const out: Record<string, unknown> = {};
  const keys = new Set([
    ...Object.keys(base),
    ...Object.keys(cur),
    ...Object.keys(prop),
  ]);
  for (const k of keys) {
    const curChanged = !same(base[k], cur[k]);
    const propChanged = !same(base[k], prop[k]);
    let v: unknown;
    if (curChanged && propChanged && !same(cur[k], prop[k]))
      v = (choices[k] ?? "proposed") === "current" ? cur[k] : prop[k];
    else if (propChanged) v = prop[k];
    else v = cur[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Applique les attributs fusionnés aux entités en conflit d'une charge. */
export function resolvePayload(
  payload: ProposalPayload,
  conflicts: ProposalConflict[],
  choices: Record<string, Record<string, Side>>,
): ProposalPayload {
  const merged = new Map(
    conflicts.map((c) => [
      `${c.kind}:${c.id}`,
      mergeConflict(c, choices[c.id]),
    ]),
  );
  const tags = new Map(
    conflicts.flatMap((c) => (c.tags ? [[c.id, mergeTags(c.tags)]] : [])),
  );
  return {
    ...payload,
    items: (payload.items ?? []).map((it) =>
      merged.has(`item:${it.id}`)
        ? {
            ...it,
            attributes: merged.get(`item:${it.id}`)!,
            ...(tags.has(it.id) ? { tags: tags.get(it.id)! } : {}),
          }
        : it,
    ),
    relations: (payload.relations ?? []).map((r) =>
      merged.has(`relation:${r.id}`)
        ? { ...r, attributes: merged.get(`relation:${r.id}`)! }
        : r,
    ),
  };
}

/** Classes du badge d'état (utilitaires sémantiques). */
export function statusClass(s: ProposalStatus): string {
  switch (s) {
    case "pending":
      return "bg-accent text-accent-ink";
    case "accepted":
      return "bg-tint text-tint-ink";
    case "changes_requested":
      return "bg-primary text-primary-ink";
    default:
      return "bg-soft text-muted";
  }
}

/** Ce que l'adresse de la liste dit de la file et de la page, confié à la fiche pour qu'elle y ramène (audit C-035). */
export function listQuery(query: LocationQuery): LocationQueryRaw {
  return { scope: query.scope, page: query.page };
}
