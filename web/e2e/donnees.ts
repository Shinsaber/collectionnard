// Données et sessions partagées par les contrôles : écrites une fois par `donnees.setup.ts` (projet « données »),
// lues par les autres. Le dossier `.auth/` est ignoré par git.
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** En-tête qu'exigent les routes qui ouvrent une session, comme l'envoie `api/client.ts` (audit S-015). */
export const CLIENT = { "X-Colec-Client": "1" };

export const AUTH_DIR = fileURLToPath(new URL(".auth/", import.meta.url));
export const DATA_FILE = `${AUTH_DIR}donnees.json`;

/** État du navigateur (compte et langue dans localStorage, aucun jeton) d'un compte du seed. */
export const session = (username: "admin" | "shinsaber") =>
  `${AUTH_DIR}${username}.json`;

/** Ce que la préparation a créé par l'API, en plus du seed. */
export interface Donnees {
  /** Collection publique de shinsaber : 25 lots, au-delà d'une page de 20. */
  collectionId: string;
  /** Collection de shinsaber où il manque des saisons à une série : regroupement par parent (version 1.0, lot 6). */
  groupedCollectionId: string;
  /** Fiche riche du seed : Breaking Bad (relations, collections). */
  itemId: string;
  /** Liste d'envies de shinsaber : un cadeau remis par une amie, à confirmer (dialogue « Bien reçu », U-011). */
  wishlistId: string;
  /** Avis de shinsaber masqué par l'admin : page de la décision et sa contestation (Phase 8, lot 4b). */
  hiddenReviewId: string;
  /** Proposition de shinsaber à relire : cinq items et leurs relations, dont une fiche du catalogue. */
  proposalId: string;
  /** Invitation du membre qui s'inscrit dans le parcours de bout en bout (Phase 8, lot 6). */
  invitation: string;
}

export function donnees(): Donnees {
  return JSON.parse(readFileSync(DATA_FILE, "utf8")) as Donnees;
}

/**
 * Ouvre la session d'un compte du seed dans le contexte de la page (Phase 8, lot 5b) : le cookie du refresh token,
 * renouvelé à chaque usage, ne peut servir qu'une fois ; chaque contrôle en prend donc un neuf. Les fichiers de
 * `session()` ne gardent que le compte de la session et la langue.
 */
export async function connecter(
  page: Page,
  username: "admin" | "shinsaber",
): Promise<void> {
  const res = await page.request.post("/api/v1/auth/login", {
    headers: CLIENT,
    data: { username, password: username },
  });
  if (!res.ok()) throw new Error(`connexion de ${username} refusée`);
}
