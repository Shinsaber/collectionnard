// Registre des stockages du navigateur (Phase 8, lot 0 : docs/phases/ouverture-publique.md § 2.1). Tout ce que
// l'application garde sur l'appareil y est déclaré, avec le motif qui l'exempte de consentement : authentification,
// choix de l'utilisateur, service qu'il a demandé. La politique de confidentialité le liste (lot 1). Le garde G13
// (`conventions.test.ts`) refuse tout accès à un stockage hors de ce fichier et des deux modules hors ligne, tout nom
// de base ou de cache écrit en dur, et toute entrée que le code n'emploie plus.
//
// Un stockage soumis au consentement (mesure d'audience, contenu d'un tiers) n'a pas sa place ici : il demanderait un
// bandeau de consentement, décision du mainteneur.

export type StorageArea = "local" | "session" | "indexedDB" | "cache";

/** Motif de l'exemption de consentement. */
export type Exemption = "authentication" | "preference" | "requested";

/**
 * Durée de vie : `logout` jusqu'à la déconnexion (ou la fin de session décidée par le serveur), `tab` le temps de
 * l'onglet, `persistent` jusqu'à ce que l'utilisateur efface les données du site, `update` jusqu'à la version suivante
 * de l'application.
 */
export type Lifetime = "logout" | "tab" | "persistent" | "update";

export interface StorageEntry {
  readonly key: string;
  readonly area: StorageArea;
  readonly exemption: Exemption;
  readonly lifetime: Lifetime;
  /** Écrit par un outil et non par le code de `src/` : le service worker de vite-plugin-pwa. */
  readonly managedBy?: string;
}

export const STORAGE = {
  accessToken: {
    key: "token",
    area: "local",
    exemption: "authentication",
    lifetime: "logout",
  },
  refreshToken: {
    key: "refresh_token",
    area: "local",
    exemption: "authentication",
    lifetime: "logout",
  },
  lang: {
    key: "colec-lang",
    area: "local",
    exemption: "preference",
    lifetime: "persistent",
  },
  theme: {
    key: "colec-theme",
    area: "local",
    exemption: "preference",
    lifetime: "persistent",
  },
  cropBeforeUpload: {
    key: "colec-crop-before-upload",
    area: "local",
    exemption: "preference",
    lifetime: "persistent",
  },
  catalogFilters: {
    key: "colec-catalog-filters",
    area: "local",
    exemption: "preference",
    lifetime: "persistent",
  },
  offlineCoverSettings: {
    key: "colec-offline-covers",
    area: "local",
    exemption: "preference",
    lifetime: "persistent",
  },
  scanEntries: {
    key: "colec-scan-entries",
    area: "session",
    exemption: "requested",
    lifetime: "tab",
  },
  offlineDb: {
    key: "colec-offline",
    area: "indexedDB",
    exemption: "requested",
    lifetime: "logout",
  },
  offlineCovers: {
    key: "colec-covers",
    area: "cache",
    exemption: "requested",
    lifetime: "logout",
  },
  // Coquille de l'application (fichiers du bundle) : Workbox nomme le cache `workbox-precache-v2-<portée>`, d'où le
  // préfixe seul.
  appShell: {
    key: "workbox-precache",
    area: "cache",
    exemption: "requested",
    lifetime: "update",
    managedBy: "vite-plugin-pwa",
  },
} as const satisfies Record<string, StorageEntry>;

export type StorageId = keyof typeof STORAGE;

/** Entrées gardées dans `localStorage` ou `sessionStorage`, lues et écrites par les fonctions ci-dessous. */
export type WebStorageId = {
  [K in StorageId]: (typeof STORAGE)[K]["area"] extends "local" | "session"
    ? K
    : never;
}[StorageId];

function webStorage(id: WebStorageId): Storage {
  return STORAGE[id].area === "local" ? localStorage : sessionStorage;
}

/** Valeur gardée, ou `null` : absente, ou stockage indisponible (navigation privée, quota, accès refusé). */
export function readStored(id: WebStorageId): string | null {
  try {
    return webStorage(id).getItem(STORAGE[id].key);
  } catch {
    return null;
  }
}

/** Garde une valeur ; stockage indisponible : elle vaut le temps de la page. */
export function writeStored(id: WebStorageId, value: string): void {
  try {
    webStorage(id).setItem(STORAGE[id].key, value);
  } catch {
    /* stockage indisponible : la valeur vaut le temps de la page */
  }
}

export function removeStored(id: WebStorageId): void {
  try {
    webStorage(id).removeItem(STORAGE[id].key);
  } catch {
    /* stockage indisponible : rien à retirer */
  }
}
