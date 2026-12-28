// Fusion de doublons (version 1.0, lot 7) : valeurs en désaccord et résultat envoyé.
import type { ItemMergeReport } from "@/api/types";
import { labelled } from "@/lib/labelled";
import { fieldLabel, fieldValue, widgetOf, type Schema } from "@/lib/schema";
import type { Lang } from "@/i18n/langs";

type Attributes = Record<string, unknown>;

/** Comptes d'un aperçu, dans l'ordre où ils se lisent. */
export const MERGE_COUNTS = [
  "relations_moved",
  "relations_merged",
  "relations_removed",
  "lots",
  "reviews_moved",
  "reviews_removed",
  "articles",
  "recommendations",
  "proposals",
] as const satisfies readonly (keyof ItemMergeReport)[];

const isObject = (v: unknown): v is Attributes =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const filled = (v: unknown) => v !== undefined && v !== null && v !== "";

/**
 * Une des deux valeurs d'un champ en désaccord. D'un objet (texte par langue, identifiants…), seules les clés où les
 * deux fiches diffèrent : le reste s'additionne, et un titre anglais différent se verrait identique en français.
 */
export function conflictText(
  schema: Schema | undefined,
  key: string,
  value: unknown,
  other: unknown,
  lang: Lang,
): string {
  if (!isObject(value) || !isObject(other))
    return fieldValue(schema, key, value, lang);
  const prop = (schema?.properties as Record<string, Schema> | undefined)?.[
    key
  ];
  const byLanguage = widgetOf(schema, key) === "i18n-text";
  return Object.keys(value)
    .filter(
      (k) =>
        filled(value[k]) &&
        filled(other[k]) &&
        JSON.stringify(value[k]) !== JSON.stringify(other[k]),
    )
    .map((k) => {
      const label = byLanguage
        ? k.toUpperCase()
        : fieldLabel(prop, k, lang, "pretty");
      return labelled(label, fieldValue(prop, k, value[k], lang), lang);
    })
    .join(" · ");
}

/**
 * Attributs à envoyer : ceux que propose le serveur, où les champs de `fromRetired` prennent la valeur de la fiche
 * retirée. `undefined` sans choix : le serveur calcule lui-même.
 */
export function mergedAttributes(
  report: ItemMergeReport,
  retired: Attributes,
  fromRetired: string[],
): Attributes | undefined {
  if (!fromRetired.length) return undefined;
  const out = { ...report.attributes };
  for (const key of fromRetired) {
    const [mine, theirs] = [out[key], retired[key]];
    if (isObject(mine) && isObject(theirs)) {
      const kept = Object.entries(theirs).filter(([, v]) => filled(v));
      out[key] = { ...mine, ...Object.fromEntries(kept) };
    } else out[key] = theirs;
  }
  return out;
}
