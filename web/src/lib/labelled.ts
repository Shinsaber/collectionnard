// « Libellé : valeur » hors d'un composant ; dans un gabarit, `t("common.labelled", { label, value })`.
import { i18n, type Lang } from "@/i18n";

/** Libellé et valeur, avec la ponctuation de la langue : l'espace avant les deux-points est propre au français. */
export function labelled(
  label: string,
  value: string | number,
  lang: Lang = i18n.global.locale.value,
): string {
  return i18n.global.t("common.labelled", { label, value }, { locale: lang });
}
