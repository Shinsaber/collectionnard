// Types de scripts/coverage-floors.mjs, pour vite.config.ts et scripts/coverage-ratchet.mjs.
export interface Floors {
  statements: number;
  branches: number;
  functions: number;
  lines: number;
}

/** Planchers de l'ensemble, puis d'un motif de fichiers (relatif à `web/`). */
export const coverageFloors: Floors & Record<string, Floors | number>;
