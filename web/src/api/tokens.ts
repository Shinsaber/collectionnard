// Stockage des tokens (localStorage). Seul point d'accès : le store auth, le client HTTP et la copie hors ligne
// (qui n'en lit que le compte).
// Tout accès est protégé : localStorage peut être indisponible (navigation privée, quotas).

const ACCESS_KEY = "token";
const REFRESH_KEY = "refresh_token";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function getAccessToken(): string | null {
  return read(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  return read(REFRESH_KEY);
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

export function setTokens(access: string, refresh: string): void {
  try {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  } catch {
    /* stockage indisponible : la session ne survivra pas au rechargement */
  }
}

export function clearTokens(): void {
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    /* ignoré */
  }
}
