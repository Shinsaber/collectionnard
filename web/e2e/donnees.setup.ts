// Prépare, par l'API, ce que le seed n'a pas et que les pages contrôlées doivent montrer : une collection de plus
// d'une page (pagination, bouton flottant : U-002), une demande d'ami au nom long (U-006), une page publique.
// Puis écrit les sessions de `admin` et `shinsaber` (jetons dans localStorage) pour les autres projets.
import { mkdirSync, writeFileSync } from "node:fs";
import {
  expect,
  test as setup,
  type APIRequestContext,
} from "@playwright/test";
import { AUTH_DIR, DATA_FILE, session, type Donnees } from "./donnees";

const BREAKING_BAD = "e0000000-0000-0000-0000-000000000001";
const OWNERSHIP = "d0000000-0000-0000-0000-000000000001";

interface Tokens {
  token: string;
  refresh_token: string;
}

/** Client de l'API au nom d'un compte du seed (mot de passe = nom, comptes de démonstration). */
async function as(request: APIRequestContext, username: string) {
  const login = await request.post("/api/v1/auth/login", {
    data: { username, password: username },
  });
  expect(login.ok(), `connexion de ${username}`).toBeTruthy();
  const tokens = (await login.json()) as Tokens;
  const headers = { Authorization: `Bearer ${tokens.token}` };
  const call = async (method: string, path: string, data?: unknown) => {
    const res = await request.fetch(`/api/v1${path}`, {
      method,
      headers,
      data,
    });
    expect(res.ok(), `${method} ${path} : ${await res.text()}`).toBeTruthy();
    return res.status() === 204 ? null : res.json();
  };
  return { tokens, call };
}

setup(
  "données des pages contrôlées et sessions",
  async ({ request, baseURL }) => {
    const admin = await as(request, "admin");
    const shinsaber = await as(request, "shinsaber");

    await shinsaber.call("PUT", "/me/profile", {
      display_name: "Shinsaber",
      profile_visibility: "members",
    });
    // Nom long : sur un téléphone, il passait sous les boutons de la demande d'ami (U-006).
    await admin.call("PUT", "/me/profile", {
      display_name: "Dominique-Alexandrine de La Tour du Pin-Montauban",
      profile_visibility: "members",
    });
    await admin.call("POST", "/me/friends", { username: "shinsaber" });

    const collection = (await shinsaber.call("POST", "/collections", {
      collection_type_id: OWNERSHIP,
      name: "Bibliothèque de contrôle",
      description: "Créée par les contrôles de mise en page (web/e2e).",
    })) as { id: string };
    const items = (await shinsaber.call("GET", "/items?per_page=25")) as {
      data: { id: string }[];
    };
    expect(items.data).toHaveLength(25);
    for (const item of items.data)
      await shinsaber.call("POST", `/collections/${collection.id}/items`, {
        item_id: item.id,
      });
    await shinsaber.call("PUT", `/collections/${collection.id}`, {
      name: "Bibliothèque de contrôle",
      description: "Créée par les contrôles de mise en page (web/e2e).",
      visibility: "public",
    });

    mkdirSync(AUTH_DIR, { recursive: true });
    const data: Donnees = { collectionId: collection.id, itemId: BREAKING_BAD };
    writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
    for (const [name, { tokens }] of [
      ["admin", admin],
      ["shinsaber", shinsaber],
    ] as const)
      writeFileSync(
        session(name),
        JSON.stringify({
          cookies: [],
          origins: [
            {
              origin: baseURL,
              localStorage: [
                { name: "token", value: tokens.token },
                { name: "refresh_token", value: tokens.refresh_token },
                { name: "colec-lang", value: "fr" },
              ],
            },
          ],
        }),
      );
  },
);
