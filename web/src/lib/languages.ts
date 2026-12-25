// Langues proposées par un champ `x-widget: language` : codes ISO 639-1, plus quelques langues anciennes ou
// régionales qui n'ont qu'un code à trois lettres. Leurs noms viennent du navigateur (`languageName`).
import { LANGS, languageName, type Lang } from "./schema";
import { normalize } from "./offlineSearch";

const CODES =
  "aa ab af am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et " +
  "eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki " +
  "kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn " +
  "no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw " +
  "ta te tg th ti tk tl tn to tr ts tt ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu ang ast fro grc gsw";

export interface LanguageOption {
  code: string;
  name: string;
}

/** Langues par ordre alphabétique, celles de l'interface en tête ; `also` : codes déjà saisis, gardés s'ils manquent. */
export function languageOptions(
  lang: Lang,
  also: string[] = [],
): LanguageOption[] {
  const codes = new Set([...CODES.split(" "), ...also]);
  const first = LANGS.filter((l) => codes.delete(l));
  const option = (code: string) => ({ code, name: languageName(code, lang) });
  return [
    ...first.map(option),
    ...[...codes]
      .map(option)
      .sort((a, b) => a.name.localeCompare(b.name, lang)),
  ];
}

/** Langue dont le nom contient la saisie, sans accents ni casse, ou dont c'est le code. */
export function matchesLanguage(o: LanguageOption, query: string): boolean {
  const q = normalize(query.trim());
  return !q || normalize(o.name).includes(q) || o.code === q;
}
