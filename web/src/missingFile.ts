// Fichier de l'application introuvable : une page restée ouverte pendant un déploiement demande un morceau de
// l'ancienne version, que le serveur n'a plus. Seuls les fichiers hors du précache sont concernés
// (scripts/precache-ignores.mjs). Vite l'annonce par `vite:preloadError`, pour une page comme pour un composant.
import { ElMessage, ElMessageBox } from "element-plus";
import { i18n } from "@/i18n";
import { useOfflineStore } from "@/stores/offline";

/** Attente la plus longue d'un service worker qui s'installe, avant de recharger quand même. */
const ACTIVATION_TIMEOUT = 10_000;

/** Le serveur répond-il ? `sw.js` n'est jamais servi par le service worker, contrairement aux fichiers précachés. */
async function serverAnswers(): Promise<boolean> {
  try {
    return (await fetch("/sw.js", { method: "HEAD", cache: "no-store" })).ok;
  } catch {
    return false;
  }
}

function activated(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ACTIVATION_TIMEOUT);
    const step = () => {
      if (worker.state === "installed")
        worker.postMessage({ type: "SKIP_WAITING" });
      else if (worker.state === "activated" || worker.state === "redundant")
        resolve();
    };
    worker.addEventListener("statechange", step);
    step();
  });
}

/**
 * Recharge la page dans la dernière version. L'ancien service worker sert l'ancienne page : la nouvelle version est
 * cherchée et activée d'abord, sans quoi le rechargement redemanderait le même fichier.
 */
export async function reloadToLatest(
  reload: () => void = () => window.location.reload(),
) {
  const registration = await navigator.serviceWorker
    ?.getRegistration()
    .catch(() => undefined);
  if (registration) {
    await registration.update().catch(() => undefined);
    const next = registration.installing ?? registration.waiting;
    if (next) await activated(next);
  }
  reload();
}

/** À appeler avant la première navigation ; la fonction rendue retire l'écoute. */
export function setupMissingFile(reload?: () => void): () => void {
  const { t } = i18n.global;
  let handling = false;

  async function onMissingFile() {
    if (handling) return;
    handling = true;
    try {
      if (!(await serverAnswers())) {
        useOfflineStore().reachable = false;
        ElMessage.error(t("errors.network"));
        return;
      }
      const accepted = await ElMessageBox.confirm(
        t("offline.update.missing"),
        t("offline.update.title"),
        {
          confirmButtonText: t("offline.update.reload"),
          cancelButtonText: t("offline.update.later"),
          type: "info",
        },
      ).then(
        () => true,
        () => false,
      );
      if (accepted) await reloadToLatest(reload);
    } finally {
      handling = false;
    }
  }

  const listener = () => void onMissingFile();
  window.addEventListener("vite:preloadError", listener);
  return () => window.removeEventListener("vite:preloadError", listener);
}
