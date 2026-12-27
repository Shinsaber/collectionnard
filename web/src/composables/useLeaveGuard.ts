import { onBeforeUnmount, watch } from "vue";
import { onBeforeRouteLeave } from "vue-router";
import { i18n } from "@/i18n";
import { useConfirmDialog } from "@/composables/useConfirmDialog";

/**
 * Page quittée avec une saisie non enregistrée : la question se pose avant de changer de page, et le navigateur la pose
 * à sa façon avant de fermer ou de recharger l'onglet. Pendant de `useCloseGuard`, qui garde les dialogues. À appeler
 * dans une page ou un composant qu'elle affiche ; changer seulement la requête (un onglet) ne demande rien.
 */
export function useLeaveGuard(dirty: () => boolean, message?: () => string) {
  const { confirm } = useConfirmDialog();
  const { t } = i18n.global;

  onBeforeRouteLeave(() => {
    if (!dirty()) return true;
    return confirm({
      message: message?.() ?? t("common.leaveGuard.message"),
      confirmText: t("common.leaveGuard.leave"),
      danger: true,
    });
  });

  // Écouté seulement quand il y a quelque chose à perdre : un écouteur permanent prive la page du cache de retour.
  const warn = (event: BeforeUnloadEvent) => event.preventDefault();
  const release = () => window.removeEventListener("beforeunload", warn);
  watch(
    dirty,
    (on) => (on ? window.addEventListener("beforeunload", warn) : release()),
    { immediate: true },
  );
  onBeforeUnmount(release);
}
