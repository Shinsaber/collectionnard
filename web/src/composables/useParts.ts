// Parties d'un item (tomes, saisons, pistes) et ce que j'en possède : ajout groupé depuis sa fiche (version 1.0,
// lot 5), manquants d'un groupe (lot 6).
import { itemApi } from "@/api/client";
import { fetchAll } from "@/lib/fetchAll";
import {
  MAX_BATCH,
  type Item,
  type ItemRelation,
  type RelatedItemCollections,
} from "@/api/types";
import { partRelationTypes, partsOf, type BatchCandidate } from "@/lib/batch";
import { byId, withTypes } from "@/lib/relations";
import { useMetaTypes } from "@/stores/metaTypes";
import { useLang } from "./useLang";

/** Mes lots de ces items, par paquets : l'API borne la liste. */
export async function ownedAmong(
  ids: string[],
): Promise<RelatedItemCollections[]> {
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += MAX_BATCH)
    parts.push(ids.slice(i, i + MAX_BATCH));
  return (await Promise.all(parts.map((p) => itemApi.ownedAmong(p)))).flat();
}

export function useParts() {
  const metaTypes = useMetaTypes();
  const { lang } = useLang();

  /** Toutes les parties de l'item, dans leur ordre, au-delà de la première page. */
  async function loadParts(
    item: Pick<Item, "id" | "item_type_id">,
  ): Promise<BatchCandidate[]> {
    await Promise.all([
      metaTypes.loadItemTypes(),
      metaTypes.loadRelationTypes(),
    ]);
    const itemTypes = byId(metaTypes.itemTypes);
    const relationTypes = byId(metaTypes.relationTypes);
    const all: ItemRelation[] = [];
    for (const type of partRelationTypes(
      metaTypes.relationTypes,
      item.item_type_id,
    )) {
      all.push(
        ...(await fetchAll((page) =>
          itemApi.relations(item.id, { relation_type_id: type.id, ...page }),
        )),
      );
    }
    return partsOf(
      all.map((r) => withTypes(r, itemTypes, relationTypes)),
      item.id,
      lang.value,
    );
  }

  return { loadParts };
}
