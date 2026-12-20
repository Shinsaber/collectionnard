// Textes légaux de l'instance (Phase 8, lot 1 : docs/phases/ouverture-publique.md) : pages publiques, choix de la
// langue d'un texte, modèles livrés avec le logiciel.
import type { LegalDocument, LegalKind } from "@/api/types";
import { DEFAULT_LANG, LANGS, type Lang } from "@/i18n/langs";

/** Page publique de chaque texte (`/legal/<page>`) et sorte de texte de l'API. */
export const LEGAL_PAGES = {
  notice: "legal_notice",
  terms: "terms",
  privacy: "privacy",
  sources: "sources",
} as const satisfies Record<string, LegalKind>;

export type LegalPage = keyof typeof LEGAL_PAGES;

/** Sortes de texte, dans l'ordre des pages. */
export const LEGAL_KINDS = Object.values(LEGAL_PAGES) as LegalKind[];

export function isLegalPage(page: unknown): page is LegalPage {
  return typeof page === "string" && Object.keys(LEGAL_PAGES).includes(page);
}

/** Chemin de la page publique d'un texte. */
export function legalPath(kind: LegalKind): string {
  const page = Object.entries(LEGAL_PAGES).find(([, k]) => k === kind)![0];
  return `/legal/${page}`;
}

/**
 * Texte d'une version dans la langue du lecteur, sinon dans la première langue du registre qui l'a ; `lang` dit
 * laquelle (la page le signale quand ce n'est pas celle du lecteur). `null` sans aucun texte.
 */
export function legalText(
  doc: LegalDocument,
  lang: Lang,
): { text: string; lang: Lang } | null {
  for (const l of [lang, DEFAULT_LANG, ...LANGS]) {
    const text = doc.body[l]?.trim();
    if (text) return { text: doc.body[l]!, lang: l };
  }
  return null;
}

// Modèles livrés (src/legal/templates/<langue>/<sorte>.md), chargés à la demande par l'édition des textes : ils
// décrivent ce que fait le logiciel ; l'instance complète ce qui lui est propre (hébergeur, contact…).
const templates = import.meta.glob<string>("/src/legal/templates/*/*.md", {
  query: "?raw",
  import: "default",
});

/** Modèle d'un texte dans une langue ; vide s'il n'y en a pas. */
export async function legalTemplate(
  kind: LegalKind,
  lang: Lang,
): Promise<string> {
  const load = templates[`/src/legal/templates/${lang}/${kind}.md`];
  return load ? load() : "";
}
