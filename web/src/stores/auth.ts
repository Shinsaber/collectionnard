import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { authApi, legalApi, meApi, offlineApi } from "@/api/client";
import {
  closeSession,
  getAccessToken,
  isSessionRefused,
  openSession as keepSession,
  sessionAccount,
} from "@/api/session";
import type {
  AccountDeletion,
  LoginRequest,
  LoginResponse,
  PasswordChange,
  RegisterRequest,
  User,
} from "@/api/types";
import { clearOfflineData } from "@/lib/offlineDb";
import { clearScanEntries } from "@/lib/scanEntries";
import { readStored, removeStored, writeStored } from "@/lib/storage";
import { useOfflineStore } from "@/stores/offline";

export const useAuthStore = defineStore("auth", () => {
  const user = ref<User | null>(null);
  const token = ref<string | null>(getAccessToken());

  // Une session ouverte sur l'appareil suffit (Phase 8, lot 5b) : le cookie, que le script ne lit pas, redonne un
  // jeton d'accès à la première requête.
  const isAuthenticated = computed(() => !!token.value || !!sessionAccount());
  const isAdmin = computed(() => user.value?.role === "admin");
  /** Écriture directe du catalogue (P4-3) : admins et contributeurs, sans suppression d'item. */
  const canEditCatalog = computed(
    () => user.value?.role === "admin" || user.value?.role === "contributor",
  );

  /** Modération des avis (I-1) : admins et modérateurs. */
  const canModerate = computed(
    () => user.value?.role === "admin" || user.value?.role === "moderator",
  );

  // Session ouverte (connexion, inscription, nouveau mot de passe) : jeton d'accès et profil ; le refresh token est
  // dans le cookie que la réponse a posé.
  function openSession(res: LoginResponse) {
    keepSession(res.token, res.user.id);
    // Le cookie de la nouvelle session remplace l'ancien : une déconnexion en attente n'a plus d'objet (S-027).
    removeStored("pendingLogout");
    token.value = res.token;
    user.value = res.user;
  }

  async function login(credentials: LoginRequest) {
    openSession(await authApi.login(credentials));
  }

  /** Compte créé depuis une invitation, puis connecté (P4-0). */
  async function register(data: RegisterRequest) {
    openSession(await authApi.register(data));
    await fetchMe(); // can_invite n'est donné que par /auth/me
  }

  /** Toutes les sessions sont révoquées : la courante reçoit de nouveaux jetons. */
  async function changePassword(data: PasswordChange) {
    const canInvite = user.value?.can_invite;
    openSession(await meApi.changePassword(data));
    if (user.value) user.value.can_invite = canInvite;
  }

  /** Le membre accepte cette version des conditions d'utilisation (Phase 8) : plus rien à accepter. */
  async function acceptTerms(version: number) {
    await legalApi.acceptTerms(version);
    if (user.value) user.value.pending_terms_version = undefined;
  }

  /** Le membre demande la copie hors ligne de ses collections, ou l'arrête, sur tous ses appareils (audit C-029). */
  async function setOfflineCopy(enabled: boolean) {
    await offlineApi.setEnabled(enabled);
    if (user.value) user.value.offline_copy = enabled;
  }

  async function fetchMe() {
    if (!isAuthenticated.value) return;
    const offline = useOfflineStore();
    try {
      user.value = await authApi.me();
      token.value = getAccessToken();
      offline.reachable = true;
    } catch (e) {
      // Serveur injoignable ou en panne : la session reste ouverte, l'utilisateur vient de la copie hors ligne
      // (lot E5c). Seul un refus du serveur (session expirée, compte supprimé) déconnecte (audit S-036).
      if (!isSessionRefused(e)) {
        offline.reachable = false;
        await offline.load();
        user.value = offline.snapshot?.user ?? null;
        return;
      }
      await clearSession();
    }
  }

  /**
   * Fin d'une session sur l'appareil, quelle qu'en soit la cause : la copie hors ligne (lot E5) et la liste du scanner
   * (audit U-030), qui appartiennent au membre, partent avec elle (audit S-038).
   */
  async function clearSession() {
    closeSession();
    token.value = null;
    user.value = null;
    clearScanEntries();
    await clearOfflineData();
  }

  /** Phase 8, lot 2 : le compte est supprimé ; ses sessions avec lui, sa copie sur l'appareil aussi. */
  async function deleteAccount(data: AccountDeletion) {
    await meApi.deleteAccount(data);
    await clearSession();
  }

  /**
   * Ferme la session sur l'appareil, puis sur le serveur. Renvoie `false` quand le serveur n'a pas pu être joint : la
   * révocation est notée sur l'appareil et rejouée au retour du réseau (`finishLogout`, audit S-027) ; jusque-là, le
   * cookie, que les outils du navigateur montrent, resterait valide.
   */
  async function logout(): Promise<boolean> {
    const open = !!sessionAccount();
    await clearSession();
    return open ? revokeSession() : true;
  }

  /** Révoque la session du cookie auprès du serveur ; sans réponse, ou sur une panne, la note pour plus tard. */
  async function revokeSession(): Promise<boolean> {
    try {
      await authApi.logout();
    } catch (e) {
      // Un refus dit qu'il n'y a plus rien à révoquer (cookie expiré ou déjà effacé) ; un 429 ou une panne, non.
      if (!isSessionRefused(e)) {
        writeStored("pendingLogout", "1");
        return false;
      }
    }
    removeStored("pendingLogout");
    return true;
  }

  /**
   * Termine une déconnexion restée en attente faute de réseau (audit S-027) : appelé au lancement de l'application et
   * au retour du réseau. Une session ouverte depuis a remplacé le cookie : plus rien à révoquer sur l'appareil.
   */
  async function finishLogout(): Promise<void> {
    if (readStored("pendingLogout") === null) return;
    if (sessionAccount()) {
      removeStored("pendingLogout");
      return;
    }
    await revokeSession();
  }

  return {
    user,
    token,
    isAuthenticated,
    isAdmin,
    canEditCatalog,
    canModerate,
    login,
    register,
    changePassword,
    acceptTerms,
    setOfflineCopy,
    deleteAccount,
    fetchMe,
    logout,
    finishLogout,
  };
});
