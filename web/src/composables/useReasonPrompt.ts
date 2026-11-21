import { h, ref } from "vue";
import { ElMessageBox, ElRadio, ElRadioGroup } from "element-plus";
import type { ModerationGround } from "@/api/types";
import { i18n } from "@/i18n";

export interface ReasonPromptOptions {
  /** Question posée au-dessus de la saisie. */
  message: string;
  /** Titre de la boîte, repris par le bouton de confirmation (« Masquer », « Refuser »). */
  action: string;
}

const GROUNDS: ModerationGround[] = ["terms", "illegal"];

/**
 * Boîte qui demande un motif montré à l'auteur (modération : masquer un contenu, refuser un article). La saisie est
 * obligatoire et le bouton de confirmation rouge. Renvoie le motif sans les espaces qui l'entourent, ou `null` si la
 * boîte est annulée ou fermée.
 */
export function useReasonPrompt() {
  async function prompt(
    message: ReasonPromptOptions["message"] | (() => ReturnType<typeof h>),
    action: string,
  ): Promise<string | null> {
    const t = i18n.global.t;
    try {
      const res = await ElMessageBox.prompt(message, action, {
        confirmButtonText: action,
        cancelButtonText: t("common.cancel"),
        confirmButtonClass: "el-button--danger",
        inputValidator: (v: string) => !!v?.trim() || t("errors.required"),
      });
      return res.value.trim();
    } catch {
      return null;
    }
  }

  async function askReason(opts: ReasonPromptOptions): Promise<string | null> {
    return prompt(opts.message, opts.action);
  }

  /**
   * Masquage (Phase 8, lot 4b ; DSA art. 17) : le fondement de la décision, une règle des conditions ou un contenu
   * illicite, se choisit au-dessus du motif ; `ground` est le choix proposé d'abord.
   */
  async function askHide(
    opts: ReasonPromptOptions & { ground: ModerationGround },
  ): Promise<{ reason: string; ground: ModerationGround } | null> {
    const t = i18n.global.t;
    const ground = ref(opts.ground);
    const reason = await prompt(
      () =>
        h("div", { class: "flex flex-col gap-2" }, [
          h(
            ElRadioGroup,
            {
              modelValue: ground.value,
              "onUpdate:modelValue": (
                v: string | number | boolean | undefined,
              ) => (ground.value = v as ModerationGround),
              "aria-label": t("appeals.groundPrompt"),
              "data-test": "hide-ground",
            },
            () =>
              GROUNDS.map((g) =>
                h(ElRadio, { value: g }, () => t(`appeals.grounds.${g}`)),
              ),
          ),
          h("p", opts.message),
        ]),
      opts.action,
    );
    return reason === null ? null : { reason, ground: ground.value };
  }

  return { askReason, askHide };
}
