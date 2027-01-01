// Choix d'une liste déroulante (`common/ChoiceSelect`) : leur forme, leur filtre, et ceux tirés des méta-types.
import { LANG_FLAGS, LANG_NAMES, LANGS, type Lang } from "@/i18n/langs";
import { normalize } from "@/lib/offlineSearch";
import { typeTitle } from "@/lib/schema";

export interface Choice {
  value: string | number | boolean;
  label: string;
  /** Précision en petit à côté du libellé (nom technique d'un type) ; elle se cherche aussi. */
  hint?: string;
}

/** Au-delà, la liste défile : taper pour filtrer devient plus court que parcourir. */
export const MAX_UNFILTERED = 8;

/** Choix dont le libellé ou la précision contient le texte, sans tenir compte des accents ni de la casse. */
export function filterChoices(
  choices: readonly Choice[],
  query: string,
): readonly Choice[] {
  const q = normalize(query.trim());
  return q
    ? choices.filter((c) =>
        normalize(`${c.label}\n${c.hint ?? ""}`).includes(q),
      )
    : choices;
}

/** Un choix par méta-type, sous son nom affiché ; `names` y joint le nom technique, quand il diffère. */
export function typeChoices(
  types: readonly (Parameters<typeof typeTitle>[0] & {
    id: string;
    name: string;
  })[],
  lang: Lang,
  names = false,
): Choice[] {
  return types.map((type) => {
    const label = typeTitle(type, lang);
    return names && label !== type.name
      ? { value: type.id, label, hint: type.name }
      : { value: type.id, label };
  });
}

/** Langue d'un avis ou d'un article. */
export const LANG_CHOICES: Choice[] = LANGS.map((l) => ({
  value: l,
  label: `${LANG_FLAGS[l]} ${LANG_NAMES[l]}`,
}));
