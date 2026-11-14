import { ElMessageBox } from "element-plus";
import { i18n } from "@/i18n";

export interface ReasonPromptOptions {
  /** Question posée au-dessus de la saisie. */
  message: string;
  /** Titre de la boîte, repris par le bouton de confirmation (« Masquer », « Refuser »). */
  action: string;
}

/**
 * Boîte qui demande un motif montré à l'auteur (modération : masquer un contenu, refuser un article). La saisie est
 * obligatoire et le bouton de confirmation rouge. Renvoie le motif sans les espaces qui l'entourent, ou `null` si la
 * boîte est annulée ou fermée.
 */
export function useReasonPrompt() {
  async function askReason(opts: ReasonPromptOptions): Promise<string | null> {
    const t = i18n.global.t;
    try {
      const res = await ElMessageBox.prompt(opts.message, opts.action, {
        confirmButtonText: opts.action,
        cancelButtonText: t("common.cancel"),
        confirmButtonClass: "el-button--danger",
        inputValidator: (v: string) => !!v?.trim() || t("errors.required"),
      });
      return res.value.trim();
    } catch {
      return null;
    }
  }
  return { askReason };
}
