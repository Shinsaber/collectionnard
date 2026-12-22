import type { LocationQuery } from "vue-router";

/**
 * Chemin de retour lu dans `?redirect=` (connexion, acceptation des conditions) : un chemin interne seulement, sinon
 * `fallback`. Refuse `//hôte`, `/\hôte` (le navigateur lit la barre inverse comme une barre), un caractère de contrôle
 * (qu'il retire : `/<tab>/hôte` devient `//hôte`), une adresse complète et un paramètre répété. Audit Q-036 : la règle
 * était écrite deux fois, dans `LoginView` et `AcceptTermsView`.
 */
export function safeRedirect(query: LocationQuery, fallback = "/"): string {
  const r = query.redirect;
  return typeof r === "string" && /^\/(?![/\\])\P{Cc}*$/u.test(r)
    ? r
    : fallback;
}
