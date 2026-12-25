import { describe, expect, it } from "vitest";
import { languageOptions, matchesLanguage } from "./languages";
import { fieldValue, languageName } from "./schema";

describe("langues", () => {
  it("nomme une langue dans celle du lecteur, garde un code inconnu ou invalide", () => {
    expect(languageName("fr")).toBe("Français");
    expect(languageName("ja", "en")).toBe("Japanese");
    expect(languageName("qzz")).toBe("qzz");
    expect(languageName("pas un code")).toBe("pas un code");
  });

  it("propose les langues de l'interface, puis l'ordre alphabétique, avec les codes déjà saisis", () => {
    const options = languageOptions("fr", ["qzz", "fr"]);
    expect(options.slice(0, 2).map((o) => o.name)).toEqual([
      "Français",
      "Anglais",
    ]);
    const rest = options.slice(2).map((o) => o.name);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b, "fr")));
    expect(rest).toContain("qzz");
    expect(new Set(options.map((o) => o.code)).size).toBe(options.length);
    // Toute langue proposée a un nom.
    expect(options.filter((o) => o.name === o.code).map((o) => o.code)).toEqual(
      ["qzz"],
    );
  });

  it("cherche par nom sans accents, ou par code", () => {
    const fr = { code: "fr", name: "Français" };
    expect(matchesLanguage(fr, " francais")).toBe(true);
    expect(matchesLanguage(fr, "fr")).toBe(true);
    expect(matchesLanguage(fr, "")).toBe(true);
    expect(matchesLanguage(fr, "anglais")).toBe(false);
  });

  it("affiche un champ langue par ses noms", () => {
    const schema = {
      properties: {
        languages: { type: "array", "x-widget": "language" },
      },
    };
    expect(fieldValue(schema, "languages", ["fr", "en"], "fr")).toBe(
      "Français, Anglais",
    );
  });
});
