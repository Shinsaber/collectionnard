import type { RouteLocationNormalized, Router } from "vue-router";

/**
 * Bouton « retour » du navigateur et fenêtres ouvertes (version 1.0, lot 8) : tant qu'un dialogue, un volet, une
 * confirmation ou la visionneuse est ouvert, un retour ferme celui du dessus au lieu de quitter la page. La fermeture
 * passe par sa propre croix, donc par `before-close` et la question sur les modifications non enregistrées.
 *
 * La fenêtre se cherche dans le DOM : un dialogue ajouté plus tard est couvert sans rien déclarer. Une surface maison
 * marque son bouton de fermeture par `data-overlay-close`.
 */
const CLOSE_BUTTONS =
  ".el-dialog__headerbtn, .el-message-box__headerbtn, .el-drawer__close-btn, [data-overlay-close]";

function shown(overlay: Element): boolean {
  if (/-leave-active\b/.test(overlay.className)) return false;
  if (getComputedStyle(overlay).display === "none") return false;
  return overlay.checkVisibility?.() ?? true;
}

/** Bouton de fermeture de la fenêtre du dessus, ou `null` si aucune n'est ouverte. */
export function topOverlayClose(): HTMLElement | null {
  let top: HTMLElement | null = null;
  let level = -1;
  for (const button of document.querySelectorAll<HTMLElement>(CLOSE_BUTTONS)) {
    const overlay = button.closest(".el-overlay, [role=dialog]");
    if (!overlay || !shown(overlay)) continue;
    const z = Number(getComputedStyle(overlay).zIndex) || 0;
    if (z >= level) {
      top = button;
      level = z;
    }
  }
  return top;
}

/** Rang de l'entrée courante de l'historique, tenu par vue-router. */
function entryPosition(): number {
  return Number(window.history.state?.position ?? 0);
}

/**
 * À appeler **avant** `createWebHistory`, dont l'écouteur `popstate` ne doit pas voir un retour intercepté. Rend la
 * fonction qui branche le routeur, et celle qui retire les écouteurs (tests).
 */
export function installOverlayBack() {
  let position = entryPosition();
  let restoring = false;
  let router: Router | null = null;
  // Navigation en attente d'un garde (« Quitter sans enregistrer ? ») et rang de l'entrée qu'elle a laissée affichée :
  // après un retour, c'est déjà celle de la page demandée, que le routeur quittera lui-même s'il renonce (audit Q-039).
  let pending: { to: RouteLocationNormalized; position: number } | null = null;

  function onPopState(event: PopStateEvent) {
    const delta = entryPosition() - (pending?.position ?? position);
    if (!restoring && (delta === 0 || !topOverlayClose())) return;
    event.stopImmediatePropagation();
    // L'historique est remis en place d'abord, la fenêtre fermée ensuite : sa fermeture peut changer l'adresse.
    restoring = delta !== 0;
    if (restoring) window.history.go(-delta);
    else topOverlayClose()?.click();
  }

  // Première entrée de l'onglet (lien ouvert, application installée) : un retour quitterait l'application sans que
  // rien puisse l'arrêter. La fenêtre qui s'ouvre prend le focus : on ajoute alors une entrée à la même adresse.
  function onFocusIn() {
    // Pas pendant une navigation en attente : cette entrée l'annulerait, et « Quitter » ne quitterait rien.
    if (!router || pending || window.history.state?.back !== null) return;
    if (!topOverlayClose()) return;
    const { path, query, hash } = router.currentRoute.value;
    void router.push({ path, query, hash, force: true });
  }

  window.addEventListener("popstate", onPopState, true);
  document.addEventListener("focusin", onFocusIn);

  return {
    attach(r: Router) {
      router = r;
      // Branché avant les gardes des pages, donc averti avant leurs questions.
      r.beforeEach((to) => {
        pending = { to, position: entryPosition() };
      });
      r.afterEach((to, _from, failure) => {
        if (pending?.to === to) pending = null;
        if (!failure) position = entryPosition();
      });
      r.onError((_error, to) => {
        if (pending?.to === to) pending = null;
      });
    },
    dispose() {
      window.removeEventListener("popstate", onPopState, true);
      document.removeEventListener("focusin", onFocusIn);
    },
  };
}
