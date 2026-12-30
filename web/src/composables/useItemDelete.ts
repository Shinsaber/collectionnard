import { useI18n } from "vue-i18n";
import { itemApi } from "@/api/client";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useNotify } from "@/composables/useNotify";

/** Suppression d'un item par un admin, depuis le catalogue ou sa fiche : `true` une fois l'item supprimé. */
export function useItemDelete() {
  const { t } = useI18n();
  const { confirm } = useConfirmDialog();
  const { notifyError, notifySuccess } = useNotify();

  return async function deleteItem(
    id: string,
    label: string,
  ): Promise<boolean> {
    const ok = await confirm({
      message: t("items.list.confirmDelete", { label }),
      confirmText: t("common.delete"),
      danger: true,
    });
    if (!ok) return false;
    try {
      await itemApi.delete(id);
      notifySuccess(t("items.list.deleted"));
      return true;
    } catch (e) {
      notifyError(e);
      return false;
    }
  };
}
