// Session (Phase 8, lot 5b ; décision 12) : le refresh token vit dans un cookie HttpOnly que le script ne lit pas ;
// le jeton d'accès, court, en mémoire seulement ; sur l'appareil, l'identifiant du compte dont la session est
// ouverte, sans secret. Seuls le client HTTP, le store auth et la copie hors ligne (qui n'en lit que le compte) y
// touchent.
import { readStored, removeStored, writeStored } from "@/lib/storage";

let accessToken: string | null = null;

// Les jetons qu'écrivaient les versions d'avant le lot 5b quittent l'appareil, sans être relus.
removeStored("legacyAccessToken");
removeStored("legacyRefreshToken");

/** Jeton d'accès de la page, perdu au rechargement : le cookie de session en redonne un (`POST /auth/refresh`). */
export function getAccessToken(): string | null {
  return accessToken;
}

/** Session ouverte ou renouvelée : le jeton d'accès en mémoire, le compte sur l'appareil. */
export function openSession(token: string, account: string): void {
  accessToken = token;
  writeStored("session", account);
}

/** Session close (déconnexion, refus du serveur) : ni jeton ni compte ne restent. */
export function closeSession(): void {
  accessToken = null;
  removeStored("session");
}

/**
 * Compte dont la session est ouverte sur l'appareil, ou `null` : lu sans réseau, il dit qu'un renouvellement a un
 * sens et à qui appartient la copie hors ligne (audit S-012). Le cookie seul fait foi auprès du serveur.
 */
export function sessionAccount(): string | null {
  return readStored("session");
}

/**
 * Le serveur dit-il la session fermée (expirée, révoquée, compte désactivé) ? Seuls 401 et 403 le disent : une absence
 * de réponse, un 429 ou un 5xx passager laissent la session et la copie hors ligne en place (audit S-036).
 */
export function isSessionRefused(e: unknown): boolean {
  const status = (e as { response?: { status?: number } } | null)?.response
    ?.status;
  return status === 401 || status === 403;
}

// Session perdue (jeton refusé, non renouvelable) : l'intercepteur de client.ts marque l'erreur
// et renvoie vers la connexion ; useNotify ne l'affiche pas (ce serait du bruit).

export function markSessionExpired(error: unknown): void {
  if (error && typeof error === "object")
    (error as { sessionExpired?: boolean }).sessionExpired = true;
}

export function isSessionExpired(e: unknown): boolean {
  return !!(e as { sessionExpired?: boolean } | null)?.sessionExpired;
}
