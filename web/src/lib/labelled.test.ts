import { describe, expect, it } from "vitest";
import { useLang } from "@/composables/useLang";
import { labelled } from "./labelled";

// Audit Q-061 : « Condition : Good » se lisait aussi en anglais.
describe("labelled", () => {
  it("met l'espace avant les deux-points en français seulement", () => {
    expect(labelled("État", "Bon", "fr")).toBe("État : Bon");
    expect(labelled("Condition", "Good", "en")).toBe("Condition: Good");
    expect(labelled("Tomes", 3, "fr")).toBe("Tomes : 3");
  });

  it("suit la langue de l'interface, et laisse la valeur telle quelle", async () => {
    expect(labelled("Titre", "{a} | @b")).toBe("Titre : {a} | @b");
    await useLang().setLang("en");
    expect(labelled("Title", "Red")).toBe("Title: Red");
    await useLang().setLang("fr");
  });
});
