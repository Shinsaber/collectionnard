// @vitest-environment node
import { describe, expect, it } from "vitest";
import { coverageFloors } from "../../scripts/coverage-floors.mjs";
import {
  globToRegExp,
  measure,
  percent,
  ratchet,
  type Summary,
} from "../../scripts/coverage-ratchet.mjs";

const cover = (pct: number, total: number) => ({
  total,
  covered: Math.round((pct * total) / 100),
  pct,
});
const metrics = (
  [statements, branches, functions, lines]: [number, number, number, number],
  total = 10000,
) => ({
  statements: cover(statements, total),
  branches: cover(branches, total),
  functions: cover(functions, total),
  lines: cover(lines, total),
});

// Audit Q-027 : le cliquet des planchers du front, que rien ne tenait.
describe("cliquet des planchers de couverture", () => {
  it("calcule les pourcentages comme istanbul", () => {
    expect(percent(2, 3)).toBe(66.66);
    expect(percent(1, 1)).toBe(100);
    expect(percent(0, 0)).toBe(100);
  });

  it("lit un motif de fichiers à la Vitest", () => {
    const lib = globToRegExp("src/lib/**");
    expect(lib.test("src/lib/schema.ts")).toBe(true);
    expect(lib.test("src/lib/deep/x.ts")).toBe(true);
    expect(lib.test("src/library/x.ts")).toBe(false);
    expect(lib.test("src/components/A.vue")).toBe(false);
    const one = globToRegExp("src/*.ts");
    expect(one.test("src/main.ts")).toBe(true);
    expect(one.test("src/lib/a.ts")).toBe(false);
  });

  it("mesure l'ensemble et chaque motif sur ses seuls fichiers", () => {
    const summary: Summary = {
      total: metrics([80, 70, 60, 85]),
      "/web/src/lib/a.ts": metrics([100, 100, 100, 100], 30),
      "/web/src/lib/b.ts": metrics([50, 50, 50, 50], 10),
      "/web/src/views/V.vue": metrics([0, 0, 0, 0], 60),
    };
    const measured = measure(summary, { ...coverageFloors }, "/web");
    expect(measured.ensemble).toEqual({
      statements: 80,
      branches: 70,
      functions: 60,
      lines: 85,
    });
    expect(measured["src/lib/**"]).toEqual({
      statements: 87.5,
      branches: 87.5,
      functions: 87.5,
      lines: 87.5,
    });
  });

  // Les mesures et les planchers relevés par l'audit du 2026-12-21 : quatre planchers en retard.
  const audited: Summary = {
    total: metrics([85.87, 83.05, 76.92, 87.38]),
    "/web/src/lib/a.ts": metrics([92.57, 88.01, 93.53, 94.11]),
  };
  const auditedFloors = {
    statements: 84,
    branches: 81,
    functions: 75,
    lines: 85,
    "src/lib/**": { statements: 90, branches: 87, functions: 92, lines: 92 },
  };

  it("échoue sur des planchers dépassés de 2 points et dit l'entier sous la mesure", () => {
    const { raises, lines } = ratchet(
      measure(audited, auditedFloors, "/web"),
      auditedFloors,
    );
    expect(raises).toEqual([
      "ensemble branches : 83.05 % pour un plancher de 81 % → 83",
      "ensemble lines : 87.38 % pour un plancher de 85 % → 87",
      "src/lib/** statements : 92.57 % pour un plancher de 90 % → 92",
      "src/lib/** lines : 94.11 % pour un plancher de 92 % → 94",
    ]);
    expect(lines).toHaveLength(8);
    expect(lines[1]).toContain("à relever : plancher à 83 %");
  });

  it("passe une fois les planchers relevés", () => {
    const raised = {
      ...auditedFloors,
      branches: 83,
      lines: 87,
      "src/lib/**": { statements: 92, branches: 87, functions: 92, lines: 94 },
    };
    expect(ratchet(measure(audited, raised, "/web"), raised).raises).toEqual(
      [],
    );
  });

  it("signale un motif qui ne désigne aucun fichier", () => {
    const floors = {
      ...auditedFloors,
      "src/gone/**": auditedFloors["src/lib/**"],
    };
    const { raises } = ratchet(measure(audited, floors, "/web"), floors);
    expect(raises).toContain(
      "src/gone/** statements : aucune mesure (motif sans fichier ?)",
    );
  });

  it("garde des planchers que la configuration de Vitest lit", () => {
    expect(Object.keys(coverageFloors)).toEqual([
      "statements",
      "branches",
      "functions",
      "lines",
      "src/lib/**",
    ]);
  });
});
