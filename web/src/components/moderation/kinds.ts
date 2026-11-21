/** Sorte d'un contenu modéré, telle que `moderationApi.act` l'attend. */
export type ModerationKind = "review" | "comment" | "article" | "profile";

/** Décision d'un modérateur : masquer demande un motif, classer et rétablir se confirment. */
export type ModerationAction = "hide" | "restore" | "dismiss";

/** Sorte d'une cible de la file ou du journal ; une sorte inconnue est un avis, première sorte modérée (I-1). */
export const kindOf = (k: string): ModerationKind =>
  k === "comment" || k === "article" || k === "profile" ? k : "review";
