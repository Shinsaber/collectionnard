// Types de scripts/precache-ignores.mjs, pour vite.config.ts.
/** Morceaux du bundle hors du précache : nom sans l'empreinte, raison. */
export const uncachedChunks: Record<string, string>;

/** Motifs `globIgnores` de workbox. */
export const precacheIgnores: string[];
