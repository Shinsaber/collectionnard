import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { authApi, legalApi, meApi } from "@/api/client";
import {
  closeSession,
  getAccessToken,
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
import { useOfflineStore } from "@/stores/offline";
import axios from "axios";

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

  async function fetchMe() {
    if (!isAuthenticated.value) return;
    try {
      user.value = await authApi.me();
      token.value = getAccessToken();
    } catch (e) {
      // Pas de réseau : la session reste ouverte, l'utilisateur vient de la copie hors ligne
      // (lot E5c). Seul un refus du serveur (session expirée, compte supprimé) déconnecte.
      if (axios.isAxiosError(e) && !e.response) {
        const offline = useOfflineStore();
        offline.reachable = false;
        await offline.load();
        user.value = offline.snapshot?.user ?? null;
        return;
      }
      clearSession();
    }
  }

  function clearSession() {
    closeSession();
    token.value = null;
    user.value = null;
  }

  /** Phase 8, lot 2 : le compte est supprimé ; ses sessions avec lui, sa copie sur l'appareil aussi. */
  async function deleteAccount(data: AccountDeletion) {
    await meApi.deleteAccount(data);
    clearSession();
    clearScanEntries();
    await clearOfflineData();
  }

  async function logout() {
    const open = !!sessionAccount();
    clearSession();
    // La copie hors ligne (lot E5) et la liste du scanner (audit U-030) appartiennent à l'utilisateur : effacées.
    clearScanEntries();
    await clearOfflineData();
    if (open) {
      try {
        await authApi.logout();
      } catch {
        /* révocation côté serveur impossible (réseau) : la session locale est déjà purgée */
      }
    }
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
    deleteAccount,
    fetchMe,
    logout,
  };
});
