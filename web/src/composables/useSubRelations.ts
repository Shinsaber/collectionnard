// Sous-relations d'un arbre de relations (item/RelationTree.vue) : dépliées à la demande, une page de l'item lié,
// complétées de leurs méta-types depuis le cache (l'API ne les joint plus), avec ce qui dépasse la page (audit Q-022).
import { reactive, ref } from "vue";
import { itemApi } from "@/api/client";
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
  const metaTypes = useMetaTypes();
  const expanded = reactive(new Set<string>());
  const loading = reactive(new Set<string>());
  /** Échec par relation, dit à la place de ses sous-relations (audit C-030). */
  const errors = ref<Record<string, unknown>>({});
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
    if (!children.value[rel.id]) await read(rel);
  }

  /** Lit les sous-relations d'une relation. Un échec ne se garde pas : replier puis déplier relit. */
  async function read(rel: ItemRelation) {
    if (loading.has(rel.id)) return;
    const lid = options.linkedId(rel);
    loading.add(rel.id);
    delete errors.value[rel.id];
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
      errors.value[rel.id] = e;
    } finally {
      loading.delete(rel.id);
    }
  }

  return { expanded, loading, errors, children, more, toggle, read };
}
