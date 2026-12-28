import { ElMessage } from "element-plus";
import { extractApiError } from "@/api/client";
import { isSessionExpired } from "@/api/session";
import { i18n } from "@/i18n";
import { labelled } from "@/lib/labelled";

/**
 * Notifications uniformes (ElMessage, sans provider). `notifyError(e)` affiche l'erreur
 * de l'API traduite par son code (`extractApiError`) : plus aucun `catch {}` silencieux
 * dans les vues. `summary` est un texte déjà traduit (`t("…")`) ; défaut : « Erreur ».
 */
export function useNotify() {
  function notifyError(e: unknown, summary?: string) {
    // Session perdue : l'utilisateur est renvoyé vers la connexion, un message serait du bruit.
    if (isSessionExpired(e)) return;
    const title = summary ?? i18n.global.t("common.error");
    const { message } = extractApiError(e);
    ElMessage({
      type: "error",
      message: message && message !== title ? labelled(title, message) : title,
      duration: 5000,
      showClose: true,
    });
  }

  function notifyWarning(message: string) {
    ElMessage({ type: "warning", message, duration: 6000, showClose: true });
  }

  function notifySuccess(summary: string, detail?: string) {
    ElMessage({
      type: "success",
      message: detail ? labelled(summary, detail) : summary,
      duration: 3000,
    });
  }

  return { notifyError, notifySuccess, notifyWarning };
}
