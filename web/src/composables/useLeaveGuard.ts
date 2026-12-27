import { onBeforeUnmount, watch } from "vue";
import { useRouter, type RouteLocationNormalized } from "vue-router";
import { i18n } from "@/i18n";
import { useConfirmDialog } from "@/composables/useConfirmDialog";

/** Départ déjà accepté : une page où plusieurs saisies sont ouvertes ne pose la question qu'une fois. */
let accepted: RouteLocationNormalized | null = null;

/**
 * Page quittée avec une saisie non enregistrée : la question se pose avant de changer de page, et le navigateur la pose
 * à sa façon avant de fermer ou de recharger l'onglet. Pendant de `useCloseGuard`, qui garde les dialogues.
 *
 * S'appelle dans la page ou dans n'importe quel composant qu'elle affiche. Passer d'une fiche à une autre compte comme un
 * départ, bien que la page reste la même pour le routeur ; changer seulement la requête (un onglet) ne demande rien.
 */
export function useLeaveGuard(dirty: () => boolean, message?: () => string) {
  const { confirm } = useConfirmDialog();
  const { t } = i18n.global;

  const unregister = useRouter().beforeEach(async (to, from) => {
    if (to.path === from.path || to === accepted || !dirty()) return true;
    const leaves = await confirm({
      message: message?.() ?? t("common.leaveGuard.message"),
      confirmText: t("common.leaveGuard.leave"),
      danger: true,
    });
    if (leaves) accepted = to;
    return leaves;
  });

  // Écouté seulement quand il y a quelque chose à perdre : un écouteur permanent prive la page du cache de retour.
  const warn = (event: BeforeUnloadEvent) => event.preventDefault();
  const release = () => window.removeEventListener("beforeunload", warn);
  watch(
    dirty,
    (on) => (on ? window.addEventListener("beforeunload", warn) : release()),
    { immediate: true },
  );
  onBeforeUnmount(() => {
    unregister();
    release();
  });
}
