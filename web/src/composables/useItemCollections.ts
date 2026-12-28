// Collections de l'utilisateur qui contiennent un item (fiche, onglet « Dans vos collections ») : un échec se dit dans
// l'onglet (audit U-027), la fiche reste affichée.
import { computed, ref } from "vue";
import { itemApi } from "@/api/client";
import { collectionCount } from "@/lib/lots";
import type { ItemCollectionMembership } from "@/api/types";
import { useLoad } from "./useLoad";

export function useItemCollections() {
  const memberships = ref<ItemCollectionMembership[]>([]);
  const count = computed(() => collectionCount(memberships.value));

  const { error, load } = useLoad(
    async (itemId: string) => {
      const list = await itemApi.collections(itemId);
      return () => (memberships.value = list);
    },
    { onFail: () => (memberships.value = []) },
  );

  return { memberships, count, error, load };
}
