import { describe, expect, it } from "vitest";
import { safeRedirect } from "./navigation";

// Audit Q-036 : une seule écriture de la règle « chemin interne seulement », pour la connexion
// et l'acceptation des conditions.
describe("safeRedirect", () => {
  it("garde un chemin interne, requête et ancre comprises", () => {
    expect(safeRedirect({ redirect: "/collections/1?tab=stats#x" })).toBe(
      "/collections/1?tab=stats#x",
    );
    expect(safeRedirect({ redirect: "/" })).toBe("/");
  });

  it.each([
    ["//hote.example", "un autre hôte sans schéma"],
    [
      "/\\hote.example",
      "une barre inverse, lue comme « // » par le navigateur",
    ],
    ["/\t/hote.example", "un caractère de contrôle, que le navigateur retire"],
    ["https://hote.example/", "une adresse complète"],
    ["javascript:alert(1)", "un autre schéma"],
    ["collections", "un chemin relatif"],
    ["", "une chaîne vide"],
  ])("refuse %j : %s", (redirect) => {
    expect(safeRedirect({ redirect })).toBe("/");
  });

  it("refuse un paramètre absent ou répété", () => {
    expect(safeRedirect({})).toBe("/");
    expect(safeRedirect({ redirect: null })).toBe("/");
    expect(safeRedirect({ redirect: ["/a", "/b"] })).toBe("/");
  });
});
