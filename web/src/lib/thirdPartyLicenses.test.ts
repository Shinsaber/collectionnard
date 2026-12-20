// @vitest-environment node
import { describe, expect, it } from "vitest";
import { collectLicenses } from "../../scripts/licenses.mjs";

// Phase 8, lot 1b : notices des logiciels embarqués (scripts/licenses.mjs, lancé par `npm run build`).
describe("notices des logiciels embarqués", () => {
  const packages = collectLicenses();
  const find = (name: string) => packages.find((p) => p.name === name);

  it("suit les dépendances de production et les leurs, pas l'outillage", () => {
    expect(find("vue")?.license).toBe("MIT");
    expect(find("element-plus")).toBeDefined();
    expect(find("dompurify")).toBeDefined();
    expect(find("vitest")).toBeUndefined();
    expect(find("eslint")).toBeUndefined();
  });

  it("garde les polices et le texte de leur licence", () => {
    const font = find("@fontsource/ibm-plex-mono")!;
    expect(font.license).toBe("OFL-1.1");
    expect(font.texts.join("\n")).toMatch(/SIL OPEN FONT LICENSE/i);
  });

  it("donne une licence à chaque paquet, une fois chacun, dans l'ordre des noms", () => {
    expect(packages.filter((p) => p.license === "UNKNOWN")).toEqual([]);
    const keys = packages.map((p) => `${p.name}@${p.version}`);
    expect(new Set(keys).size).toBe(keys.length);
    const names = packages.map((p) => p.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});
