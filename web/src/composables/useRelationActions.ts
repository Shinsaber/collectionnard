// Actions sur les relations d'une fiche (views/ItemDetailView.vue, audit Q-014) : dialogues de création et de
// modification, suppression confirmée, pagination. Les relations elles-mêmes vivent dans useItemRelations.
import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";
import { relationApi } from "@/api/client";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { itemLabel } from "@/lib/schema";
import type { Item, ItemRelation } from "@/api/types";

export function useRelationActions(
  item: Ref<Item | null>,
  relations: {
    load: (itemId: string, page?: number) => Promise<void>;
    remove: (relationId: string) => void;
    page: Ref<number>;
  },
  /** Après une écriture : la fiche relit son historique. */
  onWrite: () => void,
) {
  const { t } = useI18n();
  const { lang } = useLang();
  const { confirm } = useConfirmDialog();
  const { notifyError, notifySuccess } = useNotify();
  const createVisible = ref(false);
  const editVisible = ref(false);
  const editing = ref<ItemRelation | null>(null);

  function openEdit(rel: ItemRelation) {
    editing.value = rel;
    editVisible.value = true;
  }

  async function confirmDelete(rel: ItemRelation) {
    const linked =
      rel.source_item_id === item.value?.id ? rel.target_item : rel.source_item;
    const ok = await confirm({
      message: t("items.detail.confirmDeleteRelation", {
        label: itemLabel(linked, lang.value),
      }),
      confirmText: t("common.delete"),
      danger: true,
    });
    if (!ok) return;
    try {
      await relationApi.delete(rel.id);
      notifySuccess(t("items.detail.relationDeleted"));
      relations.remove(rel.id);
      onWrite();
    } catch (e) {
      notifyError(e);
    }
  }

  /** Une autre page, ou la page courante relue après une écriture. */
  async function loadPage(page = relations.page.value, written = false) {
    if (!item.value) return;
    try {
      await relations.load(item.value.id, page);
      if (written) onWrite();
    } catch (e) {
      notifyError(e, t("items.detail.relationsUnavailable"));
    }
  }

  return {
    createVisible,
    editVisible,
    editing,
    openEdit,
    confirmDelete,
    onPage: (page: number) => loadPage(page),
    reload: () => loadPage(relations.page.value, true),
  };
}
