// Champs d'un formulaire généré (DynamicForm) lus dans un JSON Schema : type, libellé, contraintes
// et widget de chaque propriété, dans l'ordre de `x-order` (lectures par lib/schema). S'y ajoutent
// deux aides de saisie : le pavé numérique pour un motif en chiffres seuls (audit U-054) et
// l'exemple d'un champ saisi en JSON (audit U-053), et la mention d'un texte d'un tiers (lot M6).
import {
  fieldHelp,
  fieldLabel,
  imageCategories,
  isIdentifier,
  isThirdParty,
  orderedKeys,
  thirdPartyKeys,
  widgetOf,
  type ImageCategory,
  type Lang,
  type Schema,
} from "./schema";

export interface SchemaField {
  name: string;
  label: string;
  type: string;
  required: boolean;
  enum?: string[];
  /** Liste de valeurs libres (texte ou nombre) : schéma d'une valeur, saisie par étiquettes. */
  items?: Schema;
  /** Tableau dont les éléments sont un enum (`items.enum`) : sélection multiple. */
  multiple?: boolean;
  format?: string;
  minimum?: number;
  maximum?: number;
  widget?: string;
  imageCategories?: ImageCategory[];
  /** `x-identifier` (ISBN, EAN…) : bouton scanner à côté du champ (lot M2). */
  identifier?: boolean;
  /** `x-third-party` : texte d'un tiers, hors de la licence du catalogue, dit sous le champ (lot M6). */
  thirdParty?: boolean;
  /**
   * Texte multilingue d'un type qui réserve un autre champ multilingue au texte d'un éditeur : ce champ, que la
   * lecture de texte rappelle (lot M6).
   */
  publisherField?: { name: string; label: string };
  /** `x-help` : ce qu'on attend de la saisie, dit sous le champ. */
  help?: string;
  /** Motif en chiffres seuls : `inputmode="numeric"`. */
  numeric?: boolean;
  /** Champ saisi en JSON (objet, liste d'objets) : exemple tiré de ses `properties`. */
  example?: string;
}

/** Valeurs qui se saisissent en une ligne, dans une liste de valeurs. */
const SCALARS = ["string", "integer", "number"];

/** Widgets qui saisissent eux-mêmes un objet ou une liste ; les autres objets se saisissent en JSON. */
const OBJECT_WIDGETS = ["i18n-text", "image-gallery", "links"];

export function formFields(
  schema: Schema | null | undefined,
  lang: Lang,
): SchemaField[] {
  const properties = schema?.properties as Record<string, Schema> | undefined;
  if (!properties) return [];
  const required = (schema?.required as string[] | undefined) ?? [];
  const publisher = thirdPartyKeys(schema).find(
    (key) => widgetOf(schema, key) === "i18n-text",
  );
  return orderedKeys(schema)
    .filter((name) => name in properties)
    .map((name) => {
      const prop = properties[name]!;
      const type = (prop.type as string | undefined) ?? "string";
      const element =
        type === "array" ? (prop.items as Schema | undefined) : undefined;
      const itemsEnum = element?.enum as string[] | undefined;
      const widget = widgetOf(schema, name);
      const items =
        element &&
        !itemsEnum &&
        !widget &&
        SCALARS.includes(element.type as string)
          ? element
          : undefined;
      const json =
        (type === "object" || type === "array") &&
        !itemsEnum &&
        !items &&
        widget !== "language" &&
        !OBJECT_WIDGETS.includes(widget ?? "");
      return {
        name,
        label: fieldLabel(schema, name, lang, "pretty"),
        type,
        required: required.includes(name),
        enum: (prop.enum as string[] | undefined) ?? itemsEnum,
        items,
        multiple: !!itemsEnum,
        format: prop.format as string | undefined,
        minimum: prop.minimum as number | undefined,
        maximum: prop.maximum as number | undefined,
        widget,
        imageCategories: imageCategories(schema, name),
        identifier: isIdentifier(prop),
        thirdParty: isThirdParty(prop),
        publisherField:
          publisher && publisher !== name && widget === "i18n-text"
            ? {
                name: publisher,
                label: fieldLabel(schema, publisher, lang, "pretty"),
              }
            : undefined,
        help: fieldHelp(prop, lang) || undefined,
        numeric: isNumericPattern((items ?? prop).pattern),
        example: json ? jsonExample(prop) : undefined,
      };
    });
}

/** Le champ a une ligne d'aide (`common/FieldHint.vue`), que son contrôle désigne. */
export function hasHint(field: SchemaField): boolean {
  return !!(field.help || field.example || field.thirdParty);
}

/**
 * Champ « large » : toute la largeur dans la grille à deux colonnes (texte libre, multilingue,
 * galerie, curseur, choix multiples, JSON). Nombres, dates, booléens et choix simples tiennent
 * sur une demi-ligne.
 */
export function isWideField(field: SchemaField): boolean {
  if (OBJECT_WIDGETS.includes(field.widget ?? "")) return true;
  if (field.widget === "language") return field.type === "array";
  if (field.enum) return !!field.multiple;
  if (field.type === "integer" || field.type === "number")
    return field.minimum != null && field.maximum != null;
  if (field.type === "boolean") return false;
  if (field.type === "string")
    return !["date", "date-time", "email"].includes(field.format ?? "");
  return true;
}

/** Atomes d'un motif en chiffres seuls : `\d`, classe de chiffres, chiffre, quantificateur, groupe, alternative. */
const DIGITS_ONLY =
  /^(?:\(\?:|\\d|\[(?:[0-9](?:-[0-9])?)+\]|[0-9]|\{\d+(?:,\d*)?\}|[*+?|()])+$/;

/** Motif qui n'accepte que des chiffres (EAN, ISBN-13…) : le téléphone ouvre alors le pavé numérique. */
export function isNumericPattern(pattern: unknown): boolean {
  if (typeof pattern !== "string") return false;
  const body = pattern.replace(/^\^/, "").replace(/\$$/, "");
  return body !== "" && DIGITS_ONLY.test(body);
}

/** Exemple compact d'une valeur saisie en JSON ; rien quand le schéma n'en dit pas plus que `{}` ou `[]`. */
export function jsonExample(prop: Schema | undefined): string | undefined {
  const value = exampleOf(prop, 0);
  if (value === undefined) return undefined;
  const text = JSON.stringify(value);
  return text === "{}" || text === "[]" ? undefined : text;
}

const SAMPLE_FORMATS: Record<string, string> = {
  date: "2026-01-31",
  "date-time": "2026-01-31T12:00:00Z",
  uri: "https://…",
};

function exampleOf(prop: Schema | undefined, depth: number): unknown {
  if (!prop || depth > 3) return undefined;
  const values = prop.enum as unknown[] | undefined;
  if (Array.isArray(values) && values.length > 0) return values[0];
  switch (prop.type) {
    case "object": {
      const props = (prop.properties ?? {}) as Record<string, Schema>;
      return Object.fromEntries(
        orderedKeys(prop)
          .filter((k) => k in props)
          .map((k) => [k, exampleOf(props[k], depth + 1) ?? null]),
      );
    }
    case "array": {
      const item = exampleOf(prop.items as Schema | undefined, depth + 1);
      return item === undefined ? [] : [item];
    }
    case "integer":
    case "number":
      return (prop.minimum as number | undefined) ?? 0;
    case "boolean":
      return false;
    case "string":
      return SAMPLE_FORMATS[(prop.format as string | undefined) ?? ""] ?? "…";
    default:
      return undefined;
  }
}
