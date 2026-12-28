import { describe, expect, it } from "vitest";
import { LANGS, matchLang } from "./langs";
import { i18n } from "./index";
import en from "./locales/en";
import fr from "./locales/fr";

/** Liste « a.b.c » de toutes les clés feuilles d'un catalogue. */
function leaves(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object"
      ? leaves(v, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
}

describe("catalogues i18n", () => {
  it("toutes les langues ont exactement les clés du français, sans texte vide", () => {
    const catalogs: Record<string, object> = { fr, en };
    expect(Object.keys(catalogs).sort()).toEqual([...LANGS].sort());
    const ref = leaves(fr).sort();
    for (const [lang, cat] of Object.entries(catalogs)) {
      expect(leaves(cat).sort(), lang).toEqual(ref);
      for (const key of ref) {
        const v = key
          .split(".")
          .reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], cat);
        expect(v, `${lang}:${key}`).not.toBe("");
      }
    }
  });

  it("matchLang retient la première langue supportée", () => {
    expect(matchLang(["de-DE", "en-GB", "fr"])).toBe("en");
    expect(matchLang(["FR-ca"])).toBe("fr");
    expect(matchLang(["de"])).toBeUndefined();
  });
});

/** Texte d'une feuille du catalogue. */
const textOf = (cat: object, key: string) =>
  key
    .split(".")
    .reduce<unknown>(
      (o, k) => (o as Record<string, unknown>)[k],
      cat,
    ) as string;

// Audit Q-061 : « 1 autres résultats », « 1 non lues », « 1 couverture(s) ».
describe("pluriels", () => {
  it.each([
    ["fr", "offline.more", "1 autre résultat", "2 autres résultats"],
    ["en", "offline.more", "1 more result:", "2 more results:"],
    ["fr", "notifications.open", "(1 non lue)", "(2 non lues)"],
    ["fr", "offline.coversUsage", "1 couverture,", "2 couvertures,"],
    ["en", "offline.coversUsage", "1 cover,", "2 covers,"],
    ["fr", "items.list.showUnlistedMore", "1 autre type", "2 autres types"],
    ["en", "items.list.showUnlistedMore", "1 other type", "2 other types"],
    ["fr", "errors.check.minLength", "1 caractère", "2 caractères"],
    ["en", "errors.check.minLength", "1 character", "2 characters"],
    ["fr", "errors.check.maxLength", "1 caractère", "2 caractères"],
    ["en", "errors.check.maxLength", "1 character", "2 characters"],
    ["fr", "errors.check.minItems", "1 élément", "2 éléments"],
    ["en", "errors.check.minItems", "1 item", "2 items"],
    ["fr", "errors.check.maxItems", "1 élément", "2 éléments"],
    ["en", "errors.check.maxItems", "1 item", "2 items"],
    [
      "fr",
      "admin.external.confirmApply",
      "1 élément sera",
      "2 éléments seront",
    ],
    ["en", "admin.external.confirmApply", "1 item will", "2 items will"],
    ["en", "moderation.recap", "1 time in", "2 times in"],
  ] as const)("%s, %s : à 1 et à 2", (locale, key, one, two) => {
    const say = (n: number) =>
      i18n.global.t(
        key,
        { n, count: n, written: n, recent: n },
        { locale, plural: n },
      );
    const ends = (text: string) =>
      new RegExp(`${text.replace(/[()]/g, "\\$&")}(?!\\w)`);
    expect(say(1)).toMatch(ends(one));
    expect(say(2)).toMatch(ends(two));
  });

  it("aucun texte à compte variable ne s'en tire par « (s) »", () => {
    const lazy = Object.entries({ fr, en }).flatMap(([lang, cat]) =>
      leaves(cat)
        .filter((key) => /\{\w+\}.*\w\((?:s|e|es|x)\)/.test(textOf(cat, key)))
        .map((key) => `${lang}:${key}`),
    );
    expect(lazy).toEqual([]);
  });
});

// Audit Q-007 : aucune clé orpheline. Une feuille du catalogue est « employée » si le code la
// cite littéralement (« ns.a.b »), ou par un préfixe dynamique (`ns.a.${x}`, "ns.a." + x), ou
// par un suffixe dynamique (`${ns}.title`).
const sources = import.meta.glob(
  [
    "/src/**/*.vue",
    "/src/**/*.ts",
    "!/src/**/*.test.ts",
    "!/src/i18n/locales/**",
  ],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

describe("clés i18n employées", () => {
  it("chaque clé du catalogue français est citée par le code", () => {
    const code = Object.values(sources).join("\n");
    const prefixes = [
      ...code.matchAll(/`([a-zA-Z]\w*(?:\.\w+)*\.)\$\{/g),
      ...code.matchAll(/"([a-zA-Z]\w*(?:\.\w+)*\.)"\s*\+/g),
    ].map((m) => m[1]!);
    const suffixes = [...code.matchAll(/\$\{[^}]+\}((?:\.\w+)+)`/g)].map(
      (m) => m[1]!,
    );
    const orphans = leaves(fr).filter(
      (key) =>
        !code.includes(key) &&
        !prefixes.some((p) => key.startsWith(p)) &&
        !suffixes.some((s) => key.endsWith(s)),
    );
    expect(orphans).toEqual([]);
  });
});
