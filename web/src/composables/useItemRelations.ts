// Relations d'un item pour sa fiche (views/ItemDetailView.vue) : une page à la fois (l'API les
// pagine, audit Q-001), complétées de leurs méta-types depuis le cache (lib/relations.ts). La page courante est
// dans l'URL (`rpage`) : le retour sur la fiche la retrouve (audit U-029).
import { ref } from "vue";
import { useRoute } from "vue-router";
import { useLatest } from "./useLatest";
import { readQuery, useQueryState } from "./useQueryState";
import { itemApi } from "@/api/client";
import { useMetaTypes } from "@/stores/metaTypes";
import { byId, withTypes } from "@/lib/relations";
import type { ItemRelation } from "@/api/types";

/** Taille de page : toutes les relations d'un item ordinaire d'un coup, un nœud très lié est paginé. */
export const RELATIONS_PER_PAGE = 100;

export function useItemRelations() {
  const metaTypes = useMetaTypes();
  const relations = ref<ItemRelation[]>([]);
  /** Appartenance (relations entrantes de composition), lue à part : elle ne dépend pas de la page (audit Q-022). */
  const membership = ref<ItemRelation[]>([]);
  const total = ref(0);
  const route = useRoute();
  const page = useQueryState("rpage", 1);
  const begin = useLatest();

  /** Charge une page (celle de l'URL par défaut) ; les méta-types sont chargés une fois. */
  async function load(
    itemId: string,
    p: number = readQuery(route.query, "rpage", 1),
  ) {
    const isLast = begin();
    await Promise.all([
      metaTypes.loadItemTypes(),
      metaTypes.loadRelationTypes(),
    ]);
    const [res, own] = await Promise.all([
      itemApi.relations(itemId, { page: p, per_page: RELATIONS_PER_PAGE }),
      itemApi.relations(itemId, {
        part_of: true,
        per_page: RELATIONS_PER_PAGE,
      }),
    ]);
    if (!isLast()) return; // passé à une autre fiche ou à une autre page (audit Q-040)
    const itemTypes = byId(metaTypes.itemTypes);
    const relationTypes = byId(metaTypes.relationTypes);
    const typed = (list: ItemRelation[] | undefined) =>
      (list ?? []).map((r) => withTypes(r, itemTypes, relationTypes));
    relations.value = typed(res.data);
    membership.value = typed(own.data);
    total.value = res.total ?? relations.value.length;
    page.value = res.page ?? p;
  }

  /** Retire une relation supprimée sans recharger. */
  function remove(relationId: string) {
    relations.value = relations.value.filter((r) => r.id !== relationId);
    total.value = Math.max(0, total.value - 1);
  }

  return { relations, membership, total, page, load, remove };
}
