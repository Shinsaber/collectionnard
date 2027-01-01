// Collection regroupée par parent (version 1.0, lot 6). Rien de métier : un parent est la source d'une relation
// `x-completeness` vers un item de la collection ; on regroupe par type de parent.
import type { CollectionGroups, ItemType, RelationType } from "@/api/types";
import type { Lang } from "@/i18n/langs";
import type { Choice } from "./choices";
import { isCompleteness, typeTitle } from "./schema";

/** Liste simple, dans l'URL et dans `group_by` ; dans `parent`, les lots d'aucun groupe. */
export const NO_GROUP = "none";

export type GroupLoader = (
  params: Record<string, unknown>,
) => Promise<CollectionGroups>;

/** Types d'item qui peuvent contenir ceux que la collection accepte (`accepted` vide : tous). */
export function parentTypes(
  relationTypes: RelationType[],
  itemTypes: ItemType[],
  accepted: string[],
): ItemType[] {
  const ids = new Set(
    relationTypes
      .filter(
        (rt) =>
          isCompleteness(rt.attributes_schema) &&
          (accepted.length === 0 ||
            (rt.target_item_type_ids ?? []).some((id) =>
              accepted.includes(id),
            )),
      )
      .flatMap((rt) => rt.source_item_type_ids ?? []),
  );
  return itemTypes.filter((it) => ids.has(it.id));
}

/** « Sans regroupement », puis « par saison », « par édition »… : les choix de « Regrouper par ». */
export function groupChoices(
  types: ItemType[],
  t: (key: string, named: Record<string, unknown>) => string,
  lang: Lang,
): Choice[] {
  return [
    { value: NO_GROUP, label: t("groups.none", {}) },
    ...types.map((type) => ({
      value: type.id,
      label: t("groups.byType", { type: typeTitle(type, lang) }),
    })),
  ];
}
