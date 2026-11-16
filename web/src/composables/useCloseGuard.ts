import { i18n } from "@/i18n";
import { useConfirmDialog } from "@/composables/useConfirmDialog";

/**
 * Fermeture d'un dialogue gardée (audit d'ergonomie, lot 3) : quand `dirty()` dit qu'un choix ou une saisie serait
 * perdu, la croix, Échap, le voile et « Annuler » demandent confirmation. `beforeClose` se passe à
 * `ElDialog :before-close` ; `close()` sert au bouton « Annuler » et appelle `onClose` une fois la fermeture permise.
 */
export function useCloseGuard(dirty: () => boolean, onClose: () => void) {
  const { confirm } = useConfirmDialog();

  async function allowed(): Promise<boolean> {
    if (!dirty()) return true;
    return confirm({
      message: i18n.global.t("common.closeGuard.message"),
      confirmText: i18n.global.t("common.closeGuard.close"),
      danger: true,
    });
  }

  async function beforeClose(done: () => void) {
    if (await allowed()) done();
  }

  async function close() {
    if (await allowed()) onClose();
  }

  return { beforeClose, close };
}
