// Store d'authentification (audit Q-031) : session ouverte et fermée, profil relu, repli hors ligne quand le réseau
// manque (lot E5c), fermeture quand le serveur refuse, départ du compte. Frontière simulée : `api/client.ts`, et
// IndexedDB (absent de jsdom) ; la session (`api/session.ts`) et le registre des stockages sont les vrais.
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginResponse, OfflineSnapshot, User } from "@/api/types";

const api = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  me: vi.fn(),
  changePassword: vi.fn(),
  deleteAccount: vi.fn(),
  acceptTerms: vi.fn(),
  setOfflineCopy: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  authApi: {
    login: api.login,
    register: api.register,
    logout: api.logout,
    me: api.me,
  },
  meApi: {
    changePassword: api.changePassword,
    deleteAccount: api.deleteAccount,
  },
  legalApi: { acceptTerms: api.acceptTerms },
  offlineApi: { snapshot: vi.fn(), setEnabled: api.setOfflineCopy },
}));
const db = vi.hoisted(() => ({
  idbGet: vi.fn(),
  idbSet: vi.fn(),
  clearOfflineData: vi.fn(),
}));
vi.mock("@/lib/offlineDb", async (original) => ({
  ...(await original<typeof import("@/lib/offlineDb")>()),
  ...db,
}));

import {
  closeSession,
  getAccessToken,
  openSession,
  sessionAccount,
} from "@/api/session";
import { readScanEntries, saveScanEntries } from "@/lib/scanEntries";
import { writeStored } from "@/lib/storage";
import { useOfflineStore } from "./offline";
import { useAuthStore } from "./auth";

const user = (over: Partial<User> = {}): User => ({
  id: "u1",
  username: "shinsaber",
  email: "s@example.org",
  role: "user",
  created_at: "",
  updated_at: "",
  ...over,
});
const loginResponse = (token: string, u: User = user()): LoginResponse => ({
  token,
  expires_in: 900,
  user: u,
});

/** Coupure du réseau : axios rejette sans réponse. */
const networkError = () => new AxiosError("Network Error", "ERR_NETWORK");
/** Refus du serveur (session expirée, compte supprimé). */
function refused(status: number) {
  const response = {
    status,
    statusText: "",
    data: { code: "unauthorized" },
    headers: {},
    config: { headers: new AxiosHeaders() },
  } as AxiosResponse;
  return new AxiosError(
    "refused",
    "ERR_BAD_REQUEST",
    undefined,
    undefined,
    response,
  );
}

const snapshot = {
  generated_at: "2026-12-20T12:00:00Z",
  user: { id: "u1", username: "shinsaber" },
  item_types: [],
  collection_types: [],
  collections: [],
  items: [],
  entries: [],
} as unknown as OfflineSnapshot;

/** Page rechargée : plus de jeton en mémoire, le compte de la session reste sur l'appareil. */
function reloaded(account = "u1") {
  closeSession();
  writeStored("session", account);
}

const scanned = {
  code: "9782203001190",
  format: "ean_13",
  status: "missing" as const,
  items: [],
};

describe("useAuthStore", () => {
  beforeEach(() => {
    // L'état du module de session survit d'un test à l'autre : chaque test part sans session.
    closeSession();
    localStorage.clear();
    sessionStorage.clear();
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    db.idbGet.mockReset().mockResolvedValue(undefined);
    db.idbSet.mockReset().mockResolvedValue(undefined);
    db.clearOfflineData.mockReset().mockResolvedValue(undefined);
  });

  it("ouvre la session à la connexion : jeton en mémoire, compte sur l'appareil, droits du rôle", async () => {
    api.login.mockResolvedValue(
      loginResponse("jeton", user({ role: "moderator" })),
    );
    const auth = useAuthStore();
    expect(auth.isAuthenticated).toBe(false);
    await auth.login({ username: "shinsaber", password: "secret" });
    expect(getAccessToken()).toBe("jeton");
    expect(sessionAccount()).toBe("u1");
    expect(auth.token).toBe("jeton");
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.canModerate).toBe(true);
    expect(auth.canEditCatalog).toBe(false);
    expect(auth.isAdmin).toBe(false);
  });

  it("une session ouverte sur l'appareil suffit après un rechargement, sans jeton en mémoire", () => {
    reloaded();
    const auth = useAuthStore();
    expect(auth.token).toBeNull();
    expect(auth.isAuthenticated).toBe(true);
  });

  it("à l'inscription, relit le compte pour le droit d'inviter", async () => {
    api.register.mockResolvedValue(loginResponse("jeton"));
    api.me.mockResolvedValue(user({ can_invite: true }));
    const auth = useAuthStore();
    await auth.register({
      token: "invitation",
      username: "shinsaber",
      email: "s@example.org",
      password: "secret-secret",
      terms_version: 1,
    });
    expect(api.me).toHaveBeenCalledTimes(1);
    expect(auth.user?.can_invite).toBe(true);
    expect(auth.token).toBe("jeton");
  });

  it("un nouveau mot de passe ouvre une nouvelle session et garde le droit d'inviter", async () => {
    api.login.mockResolvedValue(
      loginResponse("ancien", user({ can_invite: true })),
    );
    api.changePassword.mockResolvedValue(loginResponse("nouveau"));
    const auth = useAuthStore();
    await auth.login({ username: "shinsaber", password: "secret" });
    await auth.changePassword({
      current_password: "secret",
      new_password: "secret-secret",
    });
    expect(getAccessToken()).toBe("nouveau");
    expect(auth.token).toBe("nouveau");
    expect(auth.user?.can_invite).toBe(true);
  });

  it("accepter les conditions retire la version en attente", async () => {
    api.login.mockResolvedValue(
      loginResponse("jeton", user({ pending_terms_version: 3 })),
    );
    api.acceptTerms.mockResolvedValue(undefined);
    const auth = useAuthStore();
    await auth.login({ username: "shinsaber", password: "secret" });
    await auth.acceptTerms(3);
    expect(api.acceptTerms).toHaveBeenCalledWith(3);
    expect(auth.user?.pending_terms_version).toBeUndefined();
  });

  it("demande la copie hors ligne, réglage du compte (audit C-029)", async () => {
    api.login.mockResolvedValue(loginResponse("jeton"));
    api.setOfflineCopy.mockResolvedValue(undefined);
    const auth = useAuthStore();
    await auth.login({ username: "shinsaber", password: "secret" });
    await auth.setOfflineCopy(true);
    expect(api.setOfflineCopy).toHaveBeenCalledWith(true);
    expect(auth.user?.offline_copy).toBe(true);
  });

  describe("fetchMe", () => {
    it("sans session sur l'appareil, ne demande rien", async () => {
      const auth = useAuthStore();
      await auth.fetchMe();
      expect(api.me).not.toHaveBeenCalled();
      expect(auth.user).toBeNull();
    });

    it("relit le compte et le jeton que le client a obtenu", async () => {
      reloaded();
      // Le client renouvelle la session (cookie) avant le premier appel de la page.
      api.me.mockImplementation(() => {
        openSession("renouvelé", "u1");
        return Promise.resolve(user({ display_name: "Shin" }));
      });
      const auth = useAuthStore();
      await auth.fetchMe();
      expect(auth.user?.display_name).toBe("Shin");
      expect(auth.token).toBe("renouvelé");
    });

    // Lot E5c : sans réseau, la session reste ouverte et le compte vient de la copie hors ligne.
    it("sans réseau, garde la session et reprend le compte de la copie hors ligne", async () => {
      reloaded();
      api.me.mockRejectedValue(networkError());
      db.idbGet.mockResolvedValue(snapshot);
      const auth = useAuthStore();
      await auth.fetchMe();
      const offline = useOfflineStore();
      expect(offline.reachable).toBe(false);
      expect(db.idbGet).toHaveBeenCalledWith("snapshot");
      expect(auth.user).toEqual(snapshot.user);
      expect(sessionAccount()).toBe("u1");
      expect(auth.isAuthenticated).toBe(true);
      expect(db.clearOfflineData).not.toHaveBeenCalled();
    });

    it("sans réseau ni copie, garde la session sans compte", async () => {
      reloaded();
      api.me.mockRejectedValue(networkError());
      const auth = useAuthStore();
      await auth.fetchMe();
      expect(auth.user).toBeNull();
      expect(auth.isAuthenticated).toBe(true);
    });

    // Audit S-036 : un redémarrage de l'API ou une limite de débit ne dit rien de la session.
    it.each([502, 429])(
      "sur un %d, garde la session et la copie",
      async (status) => {
        reloaded();
        api.me.mockRejectedValue(refused(status));
        db.idbGet.mockResolvedValue(snapshot);
        const auth = useAuthStore();
        await auth.fetchMe();
        expect(useOfflineStore().reachable).toBe(false);
        expect(auth.user).toEqual(snapshot.user);
        expect(sessionAccount()).toBe("u1");
        expect(db.clearOfflineData).not.toHaveBeenCalled();
        // Le serveur répond de nouveau : l'application rouvre.
        api.me.mockResolvedValue(user());
        await auth.fetchMe();
        expect(useOfflineStore().reachable).toBe(true);
      },
    );

    it("refusé par le serveur, ferme la session", async () => {
      openSession("jeton", "u1");
      api.me.mockRejectedValue(refused(401));
      const auth = useAuthStore();
      await auth.fetchMe();
      expect(useOfflineStore().reachable).toBe(true);
      expect(getAccessToken()).toBeNull();
      expect(sessionAccount()).toBeNull();
      expect(auth.token).toBeNull();
      expect(auth.user).toBeNull();
      expect(auth.isAuthenticated).toBe(false);
      // Audit S-038 : la copie part avec la session, quelle que soit la cause de sa fin.
      expect(db.clearOfflineData).toHaveBeenCalledTimes(1);
    });
  });

  describe("logout", () => {
    it("sans réseau, purge quand même l'appareil", async () => {
      api.login.mockResolvedValue(loginResponse("jeton"));
      api.logout.mockRejectedValue(networkError());
      saveScanEntries([scanned]);
      const auth = useAuthStore();
      await auth.login({ username: "shinsaber", password: "secret" });
      await expect(auth.logout()).resolves.toBe(false);
      expect(api.logout).toHaveBeenCalledTimes(1);
      expect(getAccessToken()).toBeNull();
      expect(sessionAccount()).toBeNull();
      expect(auth.user).toBeNull();
      expect(auth.isAuthenticated).toBe(false);
      expect(readScanEntries()).toEqual([]);
      expect(db.clearOfflineData).toHaveBeenCalledTimes(1);
    });

    it("sans session ouverte, ne demande pas de révocation", async () => {
      api.logout.mockResolvedValue(undefined);
      const auth = useAuthStore();
      await expect(auth.logout()).resolves.toBe(true);
      expect(api.logout).not.toHaveBeenCalled();
      expect(db.clearOfflineData).toHaveBeenCalledTimes(1);
    });
  });

  // Audit S-027 : sans réseau, le cookie et son refresh token restaient valides 30 jours sur le serveur, et rien ne
  // relançait la révocation.
  describe("déconnexion à terminer", () => {
    async function logoutOffline() {
      api.login.mockResolvedValue(loginResponse("jeton"));
      api.logout.mockRejectedValueOnce(networkError());
      const auth = useAuthStore();
      await auth.login({ username: "shinsaber", password: "secret" });
      await expect(auth.logout()).resolves.toBe(false);
      api.logout.mockClear();
      setActivePinia(createPinia()); // rechargement de la page
    }

    it("est rejouée au chargement suivant, en ligne, puis oubliée", async () => {
      await logoutOffline();
      api.logout.mockResolvedValue(undefined);
      await useAuthStore().finishLogout();
      expect(api.logout).toHaveBeenCalledTimes(1);
      await useAuthStore().finishLogout();
      expect(api.logout).toHaveBeenCalledTimes(1);
    });

    it("attend encore quand le réseau manque toujours, ou que le serveur est en panne", async () => {
      await logoutOffline();
      api.logout.mockRejectedValueOnce(networkError());
      await useAuthStore().finishLogout();
      api.logout.mockRejectedValueOnce(refused(503));
      await useAuthStore().finishLogout();
      // Audit S-036 : un 429 passait pour une déconnexion faite, et le cookie restait valide.
      api.logout.mockRejectedValueOnce(refused(429));
      await useAuthStore().finishLogout();
      api.logout.mockResolvedValue(undefined);
      await useAuthStore().finishLogout();
      expect(api.logout).toHaveBeenCalledTimes(4);
      await useAuthStore().finishLogout();
      expect(api.logout).toHaveBeenCalledTimes(4);
    });

    it("s'arrête quand le serveur répond qu'il n'y a plus de session", async () => {
      await logoutOffline();
      api.logout.mockRejectedValueOnce(refused(401));
      await useAuthStore().finishLogout();
      await useAuthStore().finishLogout();
      expect(api.logout).toHaveBeenCalledTimes(1);
    });

    it("n'est pas rejouée après une nouvelle connexion, qui a remplacé le cookie", async () => {
      await logoutOffline();
      const auth = useAuthStore();
      await auth.login({ username: "shinsaber", password: "secret" });
      await auth.finishLogout();
      expect(api.logout).not.toHaveBeenCalled();
      closeSession();
      await useAuthStore().finishLogout();
      expect(api.logout).not.toHaveBeenCalled();
    });
  });

  describe("deleteAccount", () => {
    const deletion = { password: "secret", erase_contributions: false };

    it("supprime le compte, ferme la session et purge l'appareil", async () => {
      api.login.mockResolvedValue(loginResponse("jeton"));
      api.deleteAccount.mockResolvedValue(undefined);
      saveScanEntries([scanned]);
      const auth = useAuthStore();
      await auth.login({ username: "shinsaber", password: "secret" });
      await auth.deleteAccount(deletion);
      expect(api.deleteAccount).toHaveBeenCalledWith(deletion);
      expect(sessionAccount()).toBeNull();
      expect(auth.user).toBeNull();
      expect(readScanEntries()).toEqual([]);
      expect(db.clearOfflineData).toHaveBeenCalledTimes(1);
      // Plus de session : pas de révocation demandée ensuite.
      expect(api.logout).not.toHaveBeenCalled();
    });

    it("sans réseau, échoue et garde la session et les données de l'appareil", async () => {
      api.login.mockResolvedValue(loginResponse("jeton"));
      api.deleteAccount.mockRejectedValue(networkError());
      saveScanEntries([scanned]);
      const auth = useAuthStore();
      await auth.login({ username: "shinsaber", password: "secret" });
      await expect(auth.deleteAccount(deletion)).rejects.toBeInstanceOf(
        AxiosError,
      );
      expect(getAccessToken()).toBe("jeton");
      expect(sessionAccount()).toBe("u1");
      expect(auth.user?.id).toBe("u1");
      expect(readScanEntries()).toEqual([scanned]);
      expect(db.clearOfflineData).not.toHaveBeenCalled();
    });
  });
});
