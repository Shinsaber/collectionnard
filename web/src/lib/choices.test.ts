import { describe, expect, it } from "vitest";
import { filterChoices, typeChoices } from "./choices";

const type = (id: string, name: string, fr?: string) => ({
  id,
  name,
  attributes_schema: fr ? { "x-title": { fr } } : {},
});

describe("choices", () => {
  const choices = [
    { value: "a", label: "Édition vidéo", hint: "VideoRelease" },
    { value: "b", label: "Épisode" },
    { value: "c", label: "Film" },
  ];
  const found = (q: string) => filterChoices(choices, q).map((c) => c.value);

  it("filtre sans accents ni casse, au milieu d'un mot, et par la précision", () => {
    expect(found("ED")).toEqual(["a"]);
    expect(found(" vidéo ")).toEqual(["a"]);
    expect(found("ep")).toEqual(["b"]);
    expect(found("release")).toEqual(["a"]);
    expect(found("zzz")).toEqual([]);
    expect(found("  ")).toEqual(["a", "b", "c"]);
  });

  it("nomme les types, avec leur nom technique s'il est demandé et diffère", () => {
    const types = [type("1", "Series", "Série"), type("2", "Film")];
    expect(typeChoices(types, "fr")).toEqual([
      { value: "1", label: "Série" },
      { value: "2", label: "Film" },
    ]);
    expect(typeChoices(types, "fr", true)).toEqual([
      { value: "1", label: "Série", hint: "Series" },
      { value: "2", label: "Film" },
    ]);
  });
});
