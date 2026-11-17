// Collections de l'utilisateur qui contiennent un item (fiche, onglet « Dans vos collections ») : un échec se dit et
// laisse la liste vide, la fiche reste affichée.
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { itemApi } from "@/api/client";
import { useNotify } from "@/composables/useNotify";
import type { ItemCollectionMembership } from "@/api/types";

export function useItemCollections() {
  const { t } = useI18n();
  const { notifyError } = useNotify();
  const memberships = ref<ItemCollectionMembership[]>([]);

  async function load(itemId: string) {
    try {
      memberships.value = await itemApi.collections(itemId);
    } catch (e) {
      memberships.value = [];
      notifyError(e, t("items.detail.collectionsUnavailable"));
    }
  }

  return { memberships, load };
}
