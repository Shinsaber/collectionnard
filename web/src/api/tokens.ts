// Stockage des tokens (localStorage, entrées du registre `lib/storage.ts`). Seul point d'accès : le store auth, le
// client HTTP et la copie hors ligne (qui n'en lit que le compte).
// Tout accès est protégé : localStorage peut être indisponible (navigation privée, quotas).
import { readStored, removeStored, writeStored } from "@/lib/storage";

export function getAccessToken(): string | null {
  return readStored("accessToken");
}

export function getRefreshToken(): string | null {
  return readStored("refreshToken");
}

/**
 * Compte de la session ouverte sur cet appareil : sujet (`sub`) du jeton d'accès mémorisé, même expiré. Lu sans
 * réseau ni vérification de signature : il ne sert qu'à reconnaître à qui appartient la copie hors ligne
 * (audit S-012). `null` sans jeton, ou si le jeton est illisible.
 */
export function accessTokenSubject(): string | null {
  const payload = getAccessToken()?.split(".")[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const sub = (JSON.parse(json) as { sub?: unknown }).sub;
    return typeof sub === "string" && sub !== "" ? sub : null;
  } catch {
    return null;
  }
}

/** Stockage indisponible : la session ne survivra pas au rechargement. */
export function setTokens(access: string, refresh: string): void {
  writeStored("accessToken", access);
  writeStored("refreshToken", refresh);
}

export function clearTokens(): void {
  removeStored("accessToken");
  removeStored("refreshToken");
}
