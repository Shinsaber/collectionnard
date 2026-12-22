// Types de scripts/coverage-ratchet.mjs, pour son test (src/lib/coverageRatchet.test.ts).
import type { Floors } from "./coverage-floors.mjs";

export interface Cover {
  total: number;
  covered: number;
  pct: number;
}
/** Résumé `json-summary` d'istanbul : `total`, puis chaque fichier par son chemin absolu. */
export type Summary = Record<
  string,
  Record<"statements" | "branches" | "functions" | "lines", Cover>
>;
export type Measures = Record<string, Floors>;

export const METRICS: readonly (
  "statements" | "branches" | "functions" | "lines"
)[];
export const RAISE_MARGIN: number;
export function percent(covered: number, total: number): number;
export function globToRegExp(glob: string): RegExp;
export function measure(
  summary: Summary,
  floors: Floors & Record<string, Floors | number>,
  root?: string,
): Measures;
export function floorsByScope(
  floors: Floors & Record<string, Floors | number>,
): Measures;
export function ratchet(
  measured: Measures,
  floors: Floors & Record<string, Floors | number>,
): { lines: string[]; raises: string[] };
