// Prépare, par l'API, ce que le seed n'a pas et que les pages contrôlées doivent montrer : une collection de plus
// d'une page (pagination, bouton flottant : U-002), une demande d'ami au nom long (U-006), une page publique, un
// cadeau remis par une amie invitée pour l'occasion (dialogue « Bien reçu » et ses choix radio : U-011).
// Puis écrit l'état du navigateur de `admin` et `shinsaber` (compte et langue, aucun jeton) pour les autres projets.
import { mkdirSync, writeFileSync } from "node:fs";
import {
  expect,
  test as setup,
  type APIRequestContext,
} from "@playwright/test";
import { freaksProposal } from "../tests/fixtures/freaks-proposal";
import { AUTH_DIR, CLIENT, DATA_FILE, session, type Donnees } from "./donnees";

const BREAKING_BAD = "e0000000-0000-0000-0000-000000000001";
const BREAKING_BAD_S1 = "e0000000-0000-0000-0000-000000000003";
const OWNERSHIP = "d0000000-0000-0000-0000-000000000001";
const WISHLIST = "d0000000-0000-0000-0000-000000000003";

// Phase 8, lot 5b : la réponse de connexion ne porte que le jeton d'accès ; le refresh token est dans un cookie.
interface Tokens {
  token: string;
  user: { id: string };
}

/** Client de l'API au nom d'un compte (seed : mot de passe = nom, comptes de démonstration). */
async function as(
  request: APIRequestContext,
  username: string,
  password = username,
) {
  const login = await request.post("/api/v1/auth/login", {
    headers: CLIENT,
    data: { username, password },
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
      // Public : la page « profil public » s'ouvre sans compte.
      profile_visibility: "public",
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
    // Un lot sur trois a des détails : cartes et lignes se contrôlent avec et sans.
    let pret = "";
    for (const [n, item] of items.data.entries()) {
      const lot = (await shinsaber.call(
        "POST",
        `/collections/${collection.id}/items`,
        {
          item_id: item.id,
          ...(n % 3 === 0 && {
            attributes: {
              condition: "very_good",
              acquisition_date: "2024-05-02",
            },
          }),
        },
      )) as { id: string };
      if (n === 0) pret = lot.id;
    }
    // Un prêt en retard et une recommandation : sans eux, les cartes de ces pages ne se contrôlaient pas.
    await shinsaber.call(
      "POST",
      `/collections/${collection.id}/lots/${pret}/loans`,
      {
        borrower_name: "Voisin de contrôle",
        lent_at: "2024-05-02",
        due_at: "2024-06-02",
      },
    );
    await admin.call("POST", `/items/${BREAKING_BAD}/recommendations`, {
      to: "shinsaber",
      message: "À voir absolument.",
    });
    await shinsaber.call("PUT", `/collections/${collection.id}`, {
      name: "Bibliothèque de contrôle",
      description: "Créée par les contrôles de mise en page (web/e2e).",
      visibility: "public",
    });

    // Une seule des saisons de Breaking Bad : la série forme un groupe à compléter (version 1.0, lot 6).
    const grouped = (await shinsaber.call("POST", "/collections", {
      collection_type_id: OWNERSHIP,
      name: "Saisons de contrôle",
    })) as { id: string };
    await shinsaber.call("POST", `/collections/${grouped.id}/items`, {
      item_id: BREAKING_BAD_S1,
      attributes: { condition: "very_good", acquisition_date: "2024-05-02" },
    });

    // Un doublon de Breaking Bad, aux informations différentes : dialogue de fusion (version 1.0, lot 7).
    const original = (await admin.call("GET", `/items/${BREAKING_BAD}`)) as {
      item_type_id: string;
      attributes: Record<string, unknown>;
    };
    await admin.call("POST", "/items", {
      item_type_id: original.item_type_id,
      attributes: {
        ...original.attributes,
        title: { fr: "Breaking Bad, la série intégrale", en: "Breaking Bad" },
        start_year: 2007,
      },
    });

    // Une amie invitée réserve un cadeau sur la liste d'envies de shinsaber, puis le remet : la page de la liste
    // propose « Bien reçu », qui ouvre le choix de la collection où le ranger.
    const { token } = (await admin.call("POST", "/invitations", {})) as {
      token: string;
    };
    const register = await request.post("/api/v1/auth/register", {
      headers: CLIENT,
      data: {
        token,
        username: "camille",
        email: "camille@example.test",
        password: "camille-controle",
      },
    });
    expect(
      register.ok(),
      `inscription : ${await register.text()}`,
    ).toBeTruthy();
    const camille = await as(request, "camille", "camille-controle");
    await camille.call("POST", "/me/friends", { username: "shinsaber" });
    const requests = (await shinsaber.call("GET", "/me/friend-requests")) as {
      data: { id: string; incoming: boolean; user: { username: string } }[];
    };
    const fromCamille = requests.data.find(
      (f) => f.incoming && f.user.username === "camille",
    )!;
    await shinsaber.call(
      "POST",
      `/me/friend-requests/${fromCamille.id}/accept`,
    );
    const wishlist = (await shinsaber.call("POST", "/collections", {
      collection_type_id: WISHLIST,
      name: "Envies de contrôle",
    })) as { id: string };
    await shinsaber.call("PUT", `/collections/${wishlist.id}`, {
      name: "Envies de contrôle",
      visibility: "friends",
    });
    const lot = (await shinsaber.call(
      "POST",
      `/collections/${wishlist.id}/items`,
      {
        item_id: items.data[0]!.id,
      },
    )) as { id: string };
    const gift = (await camille.call(
      "POST",
      `/collections/${wishlist.id}/lots/${lot.id}/reservations`,
      { quantity: 1 },
    )) as { id: string };
    await camille.call("POST", `/reservations/${gift.id}/hand-over`);

    // Un avis de shinsaber masqué par l'admin (Phase 8, lot 4b) : la page « Décision de modération », son exposé des
    // motifs et le formulaire de contestation. Sur un autre item que la fiche contrôlée, qui ne change pas.
    let hiddenReviewId = "";
    for (const item of items.data.filter((i) => i.id !== BREAKING_BAD)) {
      const res = await request.put(`/api/v1/items/${item.id}/reviews/mine`, {
        headers: { Authorization: `Bearer ${shinsaber.tokens.token}` },
        data: {
          rating: 2,
          body: "Un avis assez long pour remplir la copie montrée dans la décision de modération.",
          lang: "fr",
          visibility: "public",
        },
      });
      if (!res.ok()) continue; // type d'item sans avis (personnes)
      hiddenReviewId = ((await res.json()) as { id: string }).id;
      break;
    }
    expect(hiddenReviewId, "un item ouvert aux avis").not.toBe("");
    await admin.call("POST", `/moderation/reviews/${hiddenReviewId}/hide`, {
      reason:
        "Propos sans rapport avec l'œuvre, contraires aux règles de la communauté.",
      ground: "terms",
    });

    // Une proposition de plusieurs items, dont un univers qui contient aussi une fiche du seed : graphe du relecteur.
    const proposal = (await shinsaber.call("POST", "/proposals", {
      kind: "catalog",
      title: "Freaks' Squeele",
      payload: freaksProposal(BREAKING_BAD),
      submit: true,
    })) as { id: string };

    // Parcours (Phase 8, lot 6) : des conditions d'utilisation à accepter à l'inscription, et une invitation pour le
    // membre qui s'inscrira. Publiées après les inscriptions de la préparation ; les comptes existants les acceptent
    // aussitôt, pour que les contrôles de mise en page n'arrivent pas sur l'écran d'acceptation.
    const terms = (await admin.call("POST", "/legal/terms", {
      body: {
        fr: "## Règles\n\nConditions des contrôles de bout en bout (web/e2e).",
        en: "## Rules\n\nTerms of the end-to-end checks (web/e2e).",
      },
      requires_acceptance: true,
    })) as { version: number };
    for (const account of [admin, shinsaber, camille])
      await account.call("POST", "/me/terms", { version: terms.version });
    const invitation = (await admin.call("POST", "/invitations", {})) as {
      token: string;
    };

    mkdirSync(AUTH_DIR, { recursive: true });
    const data: Donnees = {
      collectionId: collection.id,
      groupedCollectionId: grouped.id,
      itemId: BREAKING_BAD,
      wishlistId: wishlist.id,
      hiddenReviewId,
      proposalId: proposal.id,
      invitation: invitation.token,
    };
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
              // Le compte de la session (sans secret) : chaque contrôle se connecte ensuite lui-même (`connecter`),
              // le refresh token, renouvelé à chaque usage, ne pouvant servir qu'une fois.
              localStorage: [
                { name: "colec-session", value: tokens.user.id },
                { name: "colec-lang", value: "fr" },
              ],
            },
          ],
        }),
      );
  },
);
