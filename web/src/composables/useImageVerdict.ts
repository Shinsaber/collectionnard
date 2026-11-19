import { i18n } from "@/i18n";
import { useLang } from "@/composables/useLang";
import { checkImage, type ImageCategory, type ImageIssue } from "@/lib/schema";
import type { Size } from "@/lib/images";

/** Verdict d'une image pour sa catégorie : défauts décrits dans la langue courante, et s'ils bloquent l'envoi. */
export interface ImageVerdict {
  details: string;
  block: boolean;
}

/**
 * Contrôles d'une image avant l'envoi (ratio, taille minimale, `x-image-categories`), mis en mots pour les
 * messages de la galerie (`ImageGalleryField`). `undefined` : l'image n'a aucun défaut.
 */
export function useImageVerdict() {
  const { lang } = useLang();

  function describe(issue: ImageIssue, size: Size): string {
    const t = i18n.global.t;
    const n = (v: number, digits = 0) =>
      v.toLocaleString(lang.value, { maximumFractionDigits: digits });
    return issue.kind === "ratio"
      ? t("schema.gallery.ratioOff", {
          actual: n(issue.actual, 2),
          expected: issue.expected,
          deviation: n(issue.deviation),
          tolerance: n(issue.tolerance),
        })
      : t("schema.gallery.tooSmall", {
          width: size.width,
          height: size.height,
          min: `${issue.minWidth || "–"} × ${issue.minHeight || "–"}`,
        });
  }

  function verdictOf(cat: ImageCategory, size: Size): ImageVerdict | undefined {
    const { issues, block } = checkImage(cat, size.width, size.height);
    if (!issues.length) return undefined;
    return { details: issues.map((i) => describe(i, size)).join(" ; "), block };
  }

  return { verdictOf };
}
