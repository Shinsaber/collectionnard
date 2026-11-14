// Sous-relations d'un arbre de relations (item/RelationTree.vue) : dépliées à la demande, une page de l'item lié,
// complétées de leurs méta-types depuis le cache (l'API ne les joint plus), avec ce qui dépasse la page (audit Q-022).
import { reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { itemApi } from "@/api/client";
import { useNotify } from "@/composables/useNotify";
import { byId, withTypes } from "@/lib/relations";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ItemRelation } from "@/api/types";

export function useSubRelations(options: {
  /** L'item de l'arbre : ses propres relations ne reviennent pas en sous-relation. */
  contextItemId: () => string;
  /** L'item lié par une relation, celui dont on lit les sous-relations. */
  linkedId: (rel: ItemRelation) => string;
  /** Profondeur encore permise : à 0, plus rien ne se déplie. */
  maxDepth: () => number;
}) {
  const { t } = useI18n();
  const { notifyError } = useNotify();
  const metaTypes = useMetaTypes();
  const expanded = reactive(new Set<string>());
  const loading = reactive(new Set<string>());
  const children = ref<Record<string, ItemRelation[]>>({});
  /** Relations de l'item lié au-delà de la page lue : signalées, sa fiche les pagine. */
  const more = ref<Record<string, number>>({});

  async function toggle(rel: ItemRelation) {
    if (expanded.has(rel.id)) {
      expanded.delete(rel.id);
      return;
    }
    if (options.maxDepth() <= 0) return;
    expanded.add(rel.id);
    if (children.value[rel.id]) return;

    const lid = options.linkedId(rel);
    loading.add(rel.id);
    try {
      const res = await itemApi.relations(lid);
      more.value[rel.id] = Math.max(
        0,
        (res.total ?? 0) - (res.data?.length ?? 0),
      );
      const itemTypes = byId(metaTypes.itemTypes);
      const relationTypes = byId(metaTypes.relationTypes);
      children.value[rel.id] = (res.data ?? [])
        .map((r) => withTypes(r, itemTypes, relationTypes))
        .filter(
          (r) =>
            r.source_item_id === lid &&
            r.target_item_id !== options.contextItemId(),
        );
    } catch (e) {
      children.value[rel.id] = [];
      notifyError(e, t("items.relations.subRelationsUnavailable"));
    } finally {
      loading.delete(rel.id);
    }
  }

  return { expanded, loading, children, more, toggle };
}
