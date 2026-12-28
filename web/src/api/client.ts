import axios, { type InternalAxiosRequestConfig } from "axios";
import {
  closeSession,
  getAccessToken,
  isSessionRefused,
  markSessionExpired,
  openSession,
  sessionAccount,
} from "./session";
import type {
  AccountDeletion,
  Appeal,
  AppealDecision,
  Article,
  ModeratedKind,
  ModerationDecision,
  ModerationGround,
  EmailChange,
  LegalDocument,
  Notice,
  NoticeCreate,
  NoticeDecision,
  NoticeStatus,
  PowChallenge,
  LegalDocumentCreate,
  LegalKind,
  ThirdPartyLicense,
  ArticleWrite,
  Block,
  BlockCreate,
  FriendLink,
  GiftReservation,
  Loan,
  LoanCreate,
  LoanStatus,
  LoanUpdate,
  Friendship,
  Comment,
  LoginRequest,
  Recommendation,
  RecommendationCreate,
  RecommendationPage,
  ModerationHistory,
  ModerationItem,
  ModerationLogEntry,
  Report,
  ReportCreate,
  Review,
  ReviewListParams,
  ReviewPut,
  ReviewSummary,
  ReviewType,
  ReviewTypeCreate,
  ReviewTypeUpdate,
  Invitation,
  InvitationCheck,
  InvitationCreate,
  InvitationCreated,
  LoginResponse,
  PasswordChange,
  ProfileUpdate,
  RegisterRequest,
  ResetLink,
  UserUpdate,
  User,
  ItemType,
  ItemTypeCreate,
  ItemTypeUpdate,
  RelationType,
  RelationTypeCreate,
  RelationTypeUpdate,
  CollectionType,
  CollectionTypeCreate,
  CollectionTypeUpdate,
  Item,
  ItemCreate,
  ItemUpdate,
  OfflineSnapshot,
  DomainInfo,
  DomainInstallReport,
  ItemRelation,
  RelatedItemCollections,
  ItemRelationCreate,
  ItemRelationUpdate,
  ItemCollectionMembership,
  Collection,
  CollectionCreate,
  CollectionUpdate,
  CollectionItem,
  CollectionGroups,
  CollectionItemAdd,
  BatchResult,
  CollectionItemUpdate,
  CollectionItemsAdd,
  CollectionLotsMove,
  CollectionLotsUpdate,
  GraphResponse,
  Stats,
  MeStats,
  NotificationPage,
  Duplicate,
  Proposal,
  ProposalComment,
  ProposalConflict,
  ProposalInput,
  ProposalPayload,
  ProposalQuota,
  ItemHistory,
  ItemMerge,
  ItemMergeReport,
  CollectionStats,
  PublicCollection,
  PublicProfile,
  ShareLink,
  ShareLinkCreated,
  Tag,
  PaginatedResponse,
  PaginationParams,
  ItemListParams,
  CsvDelimiter,
  ConnectorInfo,
  ExternalEditionHit,
  ExternalImportReport,
  ExternalImportRequest,
  ExternalPlan,
  ExternalWorkHit,
  ImportReport,
  UploadPurgeReport,
  UploadResponse,
} from "./types";
import { i18n } from "@/i18n";
import { clearOfflineData } from "@/lib/offlineDb";
import { clearScanEntries } from "@/lib/scanEntries";

const BASE_URL = "/api/v1";

const http = axios.create({
  baseURL: BASE_URL,
  headers: { "Content-Type": "application/json" },
});

// Lectures publiques (P4-2) : servies aussi sans compte. Un jeton refusé et non
// renouvelable ne renvoie pas vers /login : la requête est rejouée en anonyme.
declare module "axios" {
  interface AxiosRequestConfig {
    /** Lecture publique : rejouée sans jeton si la session ne se renouvelle pas. */
    publicRead?: boolean;
    _anonymous?: boolean;
  }
}
const publicRead = { publicRead: true };
/** Jeton d'un lien public, en en-tête (Phase 8, lot 5) : ni le chemin ni la requête d'un appel, que les journaux écrivent. */
const linkToken = (token: string) => ({ headers: { "X-Token": token } });

/**
 * En-tête que toute route qui ouvre ou lit une session exige (Phase 8, lot 5b ; audit S-015) : connexion, inscription,
 * nouveau mot de passe, renouvellement, déconnexion. Un formulaire d'un autre site ne peut pas le poser.
 */
const SESSION_HEADER = { "X-Colec-Client": "1" };
const sessionCall = { headers: SESSION_HEADER };

/** Routes d'authentification qui n'ont pas besoin d'une session (connexion, inscription, invitation…). */
const sessionless = (url: string) =>
  url.startsWith("/auth/") && !url.startsWith("/auth/me");

// Jeton d'accès de chaque appel. La page n'en a pas au chargement (il vit en mémoire, Phase 8 lot 5b) : si une
// session est ouverte sur l'appareil, le cookie en redonne un avant l'appel. Serveur injoignable : l'appel échoue avec
// cette erreur (une lecture publique part sans jeton), et la session reste ouverte.
// `Accept-Language` : langue de l'interface, dans laquelle le serveur trie les textes par langue.
http.interceptors.request.use(async (config) => {
  config.headers["Accept-Language"] = i18n.global.locale.value;
  if (config._anonymous) return config;
  if (!getAccessToken() && sessionAccount() && !sessionless(config.url ?? "")) {
    const { failure } = await refreshOnce();
    if (failure && !config.publicRead) throw failure;
  }
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// ── Refresh automatique ──────────────────────────────────────────────
// Sur un 401, on tente une fois de renouveler l'access token par le cookie de
// session, puis on rejoue la requête. Un seul refresh est en vol à la fois
// (les requêtes concurrentes attendent la même promesse). Refusée par le serveur,
// la session est purgée et l'utilisateur renvoyé sur /login ; la copie hors ligne
// quitte l'appareil avec elle (audit S-012). Un renouvellement qui n'aboutit pas pour
// une autre raison ne dit rien de la session : l'appel échoue, elle reste (audit S-036).

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

// Endpoints dont un 401 ne doit pas déclencher de refresh.
const NO_REFRESH_PATHS = ["/auth/login", "/auth/refresh", "/auth/logout"];

/** Jeton renouvelé, ou `null` ; `failure` : l'erreur qui l'a empêché, quand ce n'est pas un refus du serveur. */
interface Refreshed {
  token: string | null;
  failure?: unknown;
}

let refreshing: Promise<Refreshed> | null = null;

/**
 * Sortie de la page vers la connexion (rechargement complet : l'état de l'application part avec la session).
 * Objet remplaçable : jsdom ne navigue pas, les tests y posent un espion pour affirmer la redirection (audit Q-024).
 */
export const navigation = {
  toLogin(): void {
    window.location.href = "/login";
  },
};

/**
 * Nouveau jeton d'accès par le cookie de session, qu'il remplace (rotation). Un onglet à la fois (Web Locks) : un
 * second onglet présenterait sinon un cookie que le premier vient de consommer, et perdrait sa session. Un refus du
 * serveur (401, 403) ferme la session de l'appareil ; une coupure, un 429 ou un 5xx la laissent.
 */
async function refreshAccessToken(): Promise<Refreshed> {
  if (!sessionAccount()) return { token: null };
  const run = async (): Promise<Refreshed> => {
    try {
      // axios « nu » : on ne veut pas repasser par les intercepteurs de `http`. Le cookie part seul (même origine).
      const { data } = await axios.post<LoginResponse>(
        `${BASE_URL}/auth/refresh`,
        undefined,
        { headers: SESSION_HEADER },
      );
      openSession(data.token, data.user.id);
      return { token: data.token };
    } catch (e) {
      if (!isSessionRefused(e)) return { token: null, failure: e };
      closeSession();
      return { token: null };
    }
  };
  return typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("colec-session-refresh", run)
    : run();
}

/** Le renouvellement en vol, partagé par les appels qui l'attendent. */
function refreshOnce(): Promise<Refreshed> {
  refreshing ??= refreshAccessToken().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function sessionExpired(error: unknown): Promise<never> {
  markSessionExpired(error);
  redirectToLogin();
  return Promise.reject(error);
}

/**
 * Session fermée par le serveur (expirée, révoquée, compte désactivé) : jetons purgés, retour à la connexion. Elle
 * emporte la copie hors ligne et les couvertures gardées, comme une déconnexion volontaire (audit S-012).
 */
function redirectToLogin(): void {
  closeSession();
  const leave = () => {
    if (window.location.pathname !== "/login") navigation.toLogin();
  };
  // L'effacement d'abord : quitter la page l'interromprait. La liste du scanner (audit U-030) part avec.
  clearScanEntries();
  void clearOfflineData().finally(leave);
}

/**
 * Conditions d'utilisation à accepter (audit S-026) : le serveur refuse les écritures d'un membre qui n'a pas accepté
 * la dernière version qui le demande (403 `terms_pending`), même depuis un onglet resté ouvert. Le routeur y branche
 * le retour vers `/accept-terms` ; l'erreur suit son cours vers l'appelant, qui l'affiche.
 */
export const termsGate = {
  onPending(): void | Promise<void> {},
};

http.interceptors.response.use(
  (r) => r,
  async (error) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 403 &&
      (error.response.data as { error?: string } | undefined)?.error ===
        "terms_pending"
    ) {
      void termsGate.onPending();
      return Promise.reject(error);
    }
    if (!axios.isAxiosError(error) || error.response?.status !== 401) {
      return Promise.reject(error);
    }
    const config = error.config as RetriableConfig | undefined;
    const url = config?.url ?? "";
    if (NO_REFRESH_PATHS.some((p) => url.startsWith(p))) {
      // Identifiants invalides ou refresh token mort : pas de retry.
      if (!url.startsWith("/auth/login")) redirectToLogin();
      return Promise.reject(error);
    }
    if (!config || config._retried) return sessionExpired(error);
    config._retried = true;

    const { token: newToken, failure } = await refreshOnce();
    if (!newToken && config.publicRead) {
      // Session refusée par le serveur : la copie hors ligne part avec elle, même sans quitter la page.
      if (!failure) {
        closeSession();
        void clearOfflineData();
      }
      config._anonymous = true;
      delete config.headers.Authorization;
      return http(config);
    }
    if (failure) return Promise.reject(failure);
    if (!newToken) return sessionExpired(error);
    config.headers.Authorization = `Bearer ${newToken}`;
    return http(config);
  },
);

/** Instance HTTP, exposée aux seuls tests (adaptateur simulé) : les vues passent par les `*Api`. */
export const httpForTests = http;

// ── API Error Helper ──────────────────────────────────────────────────
/**
 * Erreur d'appel API prête à afficher : le code `error` de la réponse est traduit
 * (`errors.api.<code>`) ; à défaut, le `message` du serveur (en anglais), puis celui d'axios.
 * `code` vaut `network` quand le serveur n'a pas répondu.
 */
export function extractApiError(e: unknown): {
  code?: string;
  message: string;
  fieldErrors?: Record<string, string>;
  /** Motif d'une désactivation, donné à la connexion (`account_disabled`, Phase 8 lot 4b). */
  reason?: string;
  /** Item qui a remplacé celui demandé (`item_merged`, version 1.0 lot 7). */
  mergedInto?: string;
} {
  const { t, te } = i18n.global;
  if (axios.isAxiosError(e) && e.response?.data) {
    const data = e.response.data as Record<string, unknown>;
    const code = typeof data.error === "string" ? data.error : undefined;
    const key = `errors.api.${code}`;
    const details = data.details as
      | {
          fields?: Record<string, string>;
          missing?: string[];
          reason?: string;
          merged_into?: string;
        }
      | undefined;
    // `missing` (connector_unavailable) : noms introuvables, insérés dans le message traduit.
    const params = { missing: details?.missing?.join(", ") ?? "?" };
    const message =
      code && te(key)
        ? t(key, params)
        : ((data.message as string) ?? e.message);
    return {
      code,
      message,
      reason: typeof details?.reason === "string" ? details.reason : undefined,
      mergedInto: details?.merged_into,
      fieldErrors: details?.fields
        ? Object.fromEntries(
            Object.entries(details.fields).map(([k, v]) => [
              k.replace(/^\//, ""),
              v,
            ]),
          )
        : undefined,
    };
  }
  if (axios.isAxiosError(e) && !e.response && e.request) {
    return { code: "network", message: t("errors.network") };
  }
  return { message: e instanceof Error ? e.message : t("errors.unknown") };
}

// ── Auth ──────────────────────────────────────────────────────────────
export const authApi = {
  login: (data: LoginRequest) =>
    http
      .post<LoginResponse>("/auth/login", data, sessionCall)
      .then((r) => r.data),
  /** Révoque la session du cookie et l'efface (le renouvellement, lui, est le fait de l'intercepteur). */
  logout: () => http.post<void>("/auth/logout", undefined, sessionCall),
  me: () => http.get<User>("/auth/me").then((r) => r.data),
  /** Invitation encore utilisable ? (public) */
  checkInvitation: (token: string) =>
    http
      .get<InvitationCheck>("/auth/invitation", linkToken(token))
      .then((r) => r.data),
  /** Crée le compte d'une invitation et connecte (public). */
  register: (data: RegisterRequest) =>
    http
      .post<LoginResponse>("/auth/register", data, sessionCall)
      .then((r) => r.data),
  /** Nouveau mot de passe depuis un lien de réinitialisation (public). */
  resetPassword: (token: string, password: string) =>
    http.post<void>("/auth/reset-password", { token, password }, sessionCall),
};

// ── Mon compte, invitations, comptes (P4-0) ──────────────────────────
export const meApi = {
  updateProfile: (data: ProfileUpdate) =>
    http.put<User>("/me/profile", data).then((r) => r.data),
  /** Révoque toutes les sessions ; renvoie les nouveaux jetons de la session courante. */
  changePassword: (data: PasswordChange) =>
    http.put<LoginResponse>("/me/password", data).then((r) => r.data),
  /** Phase 8, lot 2 (RGPD) : tout ce qui nomme le compte, en fichier JSON. */
  exportAccount: () =>
    download("/me/export", {}, "collectionnard-account.json"),
  changeEmail: (data: EmailChange) =>
    http.put<User>("/me/email", data).then((r) => r.data),
  /** Supprime le compte ; ses sessions avec lui. */
  deleteAccount: (data: AccountDeletion) =>
    http.delete<void>("/me", { data }).then(() => undefined),
};

export const invitationApi = {
  list: () => http.get<Invitation[]>("/invitations").then((r) => r.data),
  create: (data: InvitationCreate) =>
    http.post<InvitationCreated>("/invitations", data).then((r) => r.data),
  delete: (id: string) => http.delete(`/invitations/${id}`),
};

export const userApi = {
  list: (params?: PaginationParams) =>
    http.get<PaginatedResponse<User>>("/users", { params }).then((r) => r.data),
  update: (id: string, data: UserUpdate) =>
    http.put<User>(`/users/${id}`, data).then((r) => r.data),
  resetLink: (id: string) =>
    http.post<ResetLink>(`/users/${id}/reset-link`).then((r) => r.data),
  /** Supprime un compte ; ses avis, commentaires et articles sont effacés (Phase 8). */
  delete: (id: string) =>
    http.delete<void>(`/users/${id}`).then(() => undefined),
  /** Libère le nom d'un compte supprimé, réservé un an (audit S-023) ; 404 `not_found` s'il ne l'est pas. */
  releaseUsername: (username: string) =>
    http
      .delete<void>(`/reserved-usernames/${encodeURIComponent(username)}`)
      .then(() => undefined),
};

// ── Item Types ────────────────────────────────────────────────────────
export const itemTypeApi = {
  list: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<ItemType>>("/item-types", { params })
      .then((r) => r.data),
  get: (id: string) =>
    http.get<ItemType>(`/item-types/${id}`).then((r) => r.data),
  create: (data: ItemTypeCreate) =>
    http.post<ItemType>("/item-types", data).then((r) => r.data),
  update: (id: string, data: ItemTypeUpdate) =>
    http.put<ItemType>(`/item-types/${id}`, data).then((r) => r.data),
  delete: (id: string) => http.delete(`/item-types/${id}`),
};

// ── Relation Types ────────────────────────────────────────────────────
export const relationTypeApi = {
  list: (
    params?: PaginationParams & {
      source_item_type_id?: string;
      target_item_type_id?: string;
    },
  ) =>
    http
      .get<PaginatedResponse<RelationType>>("/relation-types", { params })
      .then((r) => r.data),
  get: (id: string) =>
    http.get<RelationType>(`/relation-types/${id}`).then((r) => r.data),
  create: (data: RelationTypeCreate) =>
    http.post<RelationType>("/relation-types", data).then((r) => r.data),
  update: (id: string, data: RelationTypeUpdate) =>
    http.put<RelationType>(`/relation-types/${id}`, data).then((r) => r.data),
  delete: (id: string) => http.delete(`/relation-types/${id}`),
};

// ── Review Types et avis (I-0) ────────────────────────────────────────
export const reviewTypeApi = {
  list: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<ReviewType>>("/review-types", { params })
      .then((r) => r.data),
  get: (id: string) =>
    http.get<ReviewType>(`/review-types/${id}`).then((r) => r.data),
  create: (data: ReviewTypeCreate) =>
    http.post<ReviewType>("/review-types", data).then((r) => r.data),
  update: (id: string, data: ReviewTypeUpdate) =>
    http.put<ReviewType>(`/review-types/${id}`, data).then((r) => r.data),
  delete: (id: string) => http.delete(`/review-types/${id}`),
};

export const reviewApi = {
  summary: (itemId: string) =>
    http
      .get<ReviewSummary>(`/items/${itemId}/reviews/summary`, publicRead)
      .then((r) => r.data),
  list: (itemId: string, params?: ReviewListParams) =>
    http
      .get<PaginatedResponse<Review>>(`/items/${itemId}/reviews`, {
        ...publicRead,
        params,
      })
      .then((r) => r.data),
  /** Mon avis, `null` si je n'en ai pas écrit. */
  mine: (itemId: string) =>
    http
      .get<Review>(`/items/${itemId}/reviews/mine`)
      .then((r) => r.data)
      .catch((e) => {
        if (e?.response?.status === 404) return null;
        throw e;
      }),
  put: (itemId: string, data: ReviewPut) =>
    http.put<Review>(`/items/${itemId}/reviews/mine`, data).then((r) => r.data),
  remove: (itemId: string) => http.delete(`/items/${itemId}/reviews/mine`),
  listMine: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<Review>>("/me/reviews", { params })
      .then((r) => r.data),
  /** Ajoute (`on`) ou retire une réaction (I-1). */
  react: (reviewId: string, kind: string, on: boolean) =>
    on
      ? http.put(`/reviews/${reviewId}/reactions/${kind}`)
      : http.delete(`/reviews/${reviewId}/reactions/${kind}`),
};

// ── Signalements et modération (I-1) ──────────────────────────────────
export const reportApi = {
  create: (data: ReportCreate) =>
    http.post<Report>("/reports", data).then((r) => r.data),
};

export const moderationApi = {
  /** Contenus signalés, articles en attente, signalements de visiteurs et contestations à décider. */
  count: () =>
    http
      .get<{
        count: number;
        pending_articles: number;
        open_notices: number;
        open_appeals: number;
      }>("/moderation/count")
      .then((r) => r.data),
  pendingArticles: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<Article>>("/moderation/articles", { params })
      .then((r) => r.data),
  reviewArticle: (id: string, publish: boolean, reason = "") =>
    http.post(`/moderation/articles/${id}/${publish ? "publish" : "reject"}`, {
      reason,
    }),
  queue: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<ModerationItem>>("/moderation/queue", { params })
      .then((r) => r.data),
  log: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<ModerationLogEntry>>("/moderation/log", { params })
      .then((r) => r.data),
  history: (userId: string) =>
    http
      .get<ModerationHistory>(`/moderation/users/${userId}/history`)
      .then((r) => r.data),
  /** Le fondement (`ground`) n'est envoyé que pour masquer (Phase 8, lot 4b). */
  act: (
    kind: ModeratedKind,
    id: string,
    action: "hide" | "restore" | "dismiss",
    reason = "",
    ground?: ModerationGround,
  ) => http.post(`/moderation/${kind}s/${id}/${action}`, { reason, ground }),
};

// ── Exposé des motifs et contestation d'un masquage (Phase 8, lot 4b) ──
export const appealApi = {
  /** Décision sur un de mes contenus : motif, fondement, état, contestation. */
  decision: (kind: ModeratedKind, id: string) =>
    http
      .get<ModerationDecision>(`/me/moderation/${kind}/${id}`)
      .then((r) => r.data),
  create: (kind: ModeratedKind, id: string, message: string) =>
    http
      .post<Appeal>(`/me/moderation/${kind}/${id}/appeal`, { message })
      .then((r) => r.data),
  /** Modération : contestations, ouvertes d'abord. */
  list: (params?: PaginationParams & { status?: string }) =>
    http
      .get<PaginatedResponse<Appeal>>("/moderation/appeals", { params })
      .then((r) => r.data),
  decide: (id: string, data: AppealDecision) =>
    http
      .post<Appeal>(`/moderation/appeals/${id}/decide`, data)
      .then((r) => r.data),
};

// ── Commentaires (I-2) ────────────────────────────────────────────────
export const commentApi = {
  list: (kind: "review" | "article", id: string, params?: PaginationParams) =>
    http
      .get<PaginatedResponse<Comment>>(`/${kind}s/${id}/comments`, {
        ...publicRead,
        params,
      })
      .then((r) => r.data),
  create: (kind: "review" | "article", id: string, body: string) =>
    http
      .post<Comment>(`/${kind}s/${id}/comments`, { body })
      .then((r) => r.data),
  update: (id: string, body: string) =>
    http.put<Comment>(`/comments/${id}`, { body }).then((r) => r.data),
  remove: (id: string) => http.delete(`/comments/${id}`),
  setClosed: (kind: "review" | "article", id: string, closed: boolean) =>
    http.post(`/${kind}s/${id}/comments/${closed ? "close" : "open"}`),
};

// ── Articles (I-3) ────────────────────────────────────────────────────
export const articleApi = {
  list: (itemId: string, params?: PaginationParams) =>
    http
      .get<PaginatedResponse<Article>>(`/items/${itemId}/articles`, {
        ...publicRead,
        params,
      })
      .then((r) => r.data),
  create: (itemId: string, data: ArticleWrite) =>
    http.post<Article>(`/items/${itemId}/articles`, data).then((r) => r.data),
  update: (id: string, data: ArticleWrite) =>
    http.put<Article>(`/articles/${id}`, data).then((r) => r.data),
  remove: (id: string) => http.delete(`/articles/${id}`),
};

// ── Collection Types ──────────────────────────────────────────────────
export const collectionTypeApi = {
  list: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<CollectionType>>("/collection-types", { params })
      .then((r) => r.data),
  get: (id: string) =>
    http.get<CollectionType>(`/collection-types/${id}`).then((r) => r.data),
  create: (data: CollectionTypeCreate) =>
    http.post<CollectionType>("/collection-types", data).then((r) => r.data),
  update: (id: string, data: CollectionTypeUpdate) =>
    http
      .put<CollectionType>(`/collection-types/${id}`, data)
      .then((r) => r.data),
  delete: (id: string) => http.delete(`/collection-types/${id}`),
};

// ── Items ─────────────────────────────────────────────────────────────
/** Notifications dans l'application (P4-3c). */
export const notificationApi = {
  list: (params?: PaginationParams) =>
    http
      .get<NotificationPage>("/me/notifications", { params })
      .then((r) => r.data),
  /** `ids` absent : toutes. */
  read: (ids?: string[]) =>
    http.post("/me/notifications/read", ids ? { ids } : {}),
};

/** Propositions et modération (P4-3b). */
export const proposalApi = {
  list: (
    params: PaginationParams & { scope?: "mine" | "review"; status?: string },
  ) =>
    http
      .get<PaginatedResponse<Proposal>>("/proposals", { params })
      .then((r) => r.data),
  create: (data: ProposalInput) =>
    http.post<Proposal>("/proposals", data).then((r) => r.data),
  get: (id: string) =>
    http.get<Proposal>(`/proposals/${id}`).then((r) => r.data),
  update: (id: string, data: ProposalInput) =>
    http.put<Proposal>(`/proposals/${id}`, data).then((r) => r.data),
  submit: (id: string) =>
    http.post<Proposal>(`/proposals/${id}/submit`).then((r) => r.data),
  withdraw: (id: string) =>
    http.post<Proposal>(`/proposals/${id}/withdraw`).then((r) => r.data),
  conflicts: (id: string) =>
    http
      .get<ProposalConflict[]>(`/proposals/${id}/conflicts`)
      .then((r) => r.data),
  accept: (
    id: string,
    body: {
      payload?: ProposalPayload;
      conflicts_resolved?: boolean;
      comment?: string;
    } = {},
  ) => http.post<Proposal>(`/proposals/${id}/accept`, body).then((r) => r.data),
  reject: (id: string, comment: string) =>
    http
      .post<Proposal>(`/proposals/${id}/reject`, { comment })
      .then((r) => r.data),
  requestChanges: (id: string, comment: string) =>
    http
      .post<Proposal>(`/proposals/${id}/request-changes`, { comment })
      .then((r) => r.data),
  comments: (id: string, params: PaginationParams) =>
    http
      .get<PaginatedResponse<ProposalComment>>(`/proposals/${id}/comments`, {
        params,
      })
      .then((r) => r.data),
  comment: (id: string, body: string) =>
    http
      .post<ProposalComment>(`/proposals/${id}/comments`, { body })
      .then((r) => r.data),
  /** Mon quota : en attente / limite, créations des 24 dernières heures. */
  quota: () => http.get<ProposalQuota>("/proposals/quota").then((r) => r.data),
  reviewCount: () =>
    http
      .get<{ count: number }>("/proposals/review-count")
      .then((r) => r.data.count),
};

export const itemApi = {
  /** Items du même type portant déjà un identifiant (`x-identifier`) des attributs (P4-3b). */
  duplicates: (
    itemTypeId: string,
    attributes: Record<string, unknown>,
    excludeId?: string,
  ) =>
    http
      .post<Duplicate[]>("/items/duplicates", {
        item_type_id: itemTypeId,
        attributes,
        exclude_id: excludeId,
      })
      .then((r) => r.data),
  /** Historique de l'item et de ses relations (P4-3a). */
  history: (id: string) =>
    http.get<ItemHistory>(`/items/${id}/history`).then((r) => r.data),
  /** Fusion d'un doublon dans l'item `id`, ou son aperçu (`dry_run`) (admin). */
  merge: (id: string, data: ItemMerge) =>
    http.post<ItemMergeReport>(`/items/${id}/merge`, data).then((r) => r.data),
  /** Retour à une version (admins, contributeurs). */
  revert: (id: string, version: number) =>
    http.post<Item>(`/items/${id}/revert`, { version }).then((r) => r.data),
  /** Recherche avancée : `attr.<clé>[.<op>]`, `related_to`, `sort=attr.<clé>` (voir lib/itemSearch). */
  list: (params?: ItemListParams) =>
    http
      .get<PaginatedResponse<Item>>("/items", {
        params,
        // Filtres répétés en `attr.k=a&attr.k=b` (et non `attr.k[]=a`), comme l'attend l'API.
        paramsSerializer: { indexes: null },
      })
      .then((r) => r.data),
  get: (id: string) => http.get<Item>(`/items/${id}`).then((r) => r.data),
  create: (data: ItemCreate) =>
    http.post<Item>("/items", data).then((r) => r.data),
  update: (id: string, data: ItemUpdate) =>
    http.put<Item>(`/items/${id}`, data).then((r) => r.data),
  delete: (id: string) => http.delete(`/items/${id}`),
  /**
   * Relations d'un item, paginées (100 par page par défaut), sans les méta-types joints :
   * les compléter avec `lib/relations.ts` (`withTypes`) depuis le cache `useMetaTypes`.
   */
  relations: (
    id: string,
    params?: {
      relation_type_id?: string;
      page?: number;
      per_page?: number;
      /** Seulement l'appartenance : relations entrantes de composition (audit Q-022). */
      part_of?: boolean;
    },
  ) =>
    http
      .get<PaginatedResponse<ItemRelation>>(`/items/${id}/relations`, {
        params,
      })
      .then((r) => r.data),
  /** Ceux de ces items que contiennent mes collections (`MAX_BATCH` au plus). */
  ownedAmong: (itemIds: string[]) =>
    http
      .post<RelatedItemCollections[]>("/items/collections", {
        item_ids: itemIds,
      })
      .then((r) => r.data),
  /** Items liés présents dans mes collections (indicateur de la liste des relations). */
  relatedCollections: (id: string) =>
    http
      .get<RelatedItemCollections[]>(`/items/${id}/relations/collections`)
      .then((r) => r.data),
  graph: (
    id: string,
    params?: { max_depth?: number; relation_type_ids?: string },
  ) =>
    http
      .get<GraphResponse>(`/items/${id}/graph`, { params })
      .then((r) => r.data),
  collections: (id: string) =>
    http
      .get<ItemCollectionMembership[]>(`/items/${id}/collections`)
      .then((r) => r.data),
};

// ── Relations ─────────────────────────────────────────────────────────
export const relationApi = {
  get: (id: string) =>
    http.get<ItemRelation>(`/relations/${id}`).then((r) => r.data),
  create: (data: ItemRelationCreate) =>
    http.post<ItemRelation>("/relations", data).then((r) => r.data),
  update: (id: string, data: ItemRelationUpdate) =>
    http.put<ItemRelation>(`/relations/${id}`, data).then((r) => r.data),
  delete: (id: string) => http.delete(`/relations/${id}`),
};

// ── Collections ───────────────────────────────────────────────────────
export const collectionApi = {
  list: (params?: PaginationParams & { collection_type_id?: string }) =>
    http
      .get<PaginatedResponse<Collection>>("/collections", { params })
      .then((r) => r.data),
  get: (id: string) =>
    http.get<Collection>(`/collections/${id}`).then((r) => r.data),
  create: (data: CollectionCreate) =>
    http.post<Collection>("/collections", data).then((r) => r.data),
  update: (id: string, data: CollectionUpdate) =>
    http.put<Collection>(`/collections/${id}`, data).then((r) => r.data),
  delete: (id: string) => http.delete(`/collections/${id}`),
  listItems: (
    collectionId: string,
    params?: PaginationParams & { item_type_id?: string; sort?: string },
  ) =>
    http
      .get<PaginatedResponse<CollectionItem>>(
        `/collections/${collectionId}/items`,
        { params },
      )
      .then((r) => r.data),
  /** Groupes par parent (version 1.0, lot 6) ; les lots d'un groupe : `listItems` avec `parent`. */
  groups: (collectionId: string, params?: Record<string, unknown>) =>
    http
      .get<CollectionGroups>(`/collections/${collectionId}/groups`, { params })
      .then((r) => r.data),
  addItem: (collectionId: string, data: CollectionItemAdd) =>
    http
      .post<CollectionItem>(`/collections/${collectionId}/items`, data)
      .then((r) => r.data),
  /** Actions groupées, tout ou rien (`MAX_BATCH` au plus). */
  addItems: (collectionId: string, data: CollectionItemsAdd) =>
    http
      .post<BatchResult>(`/collections/${collectionId}/items/batch`, data)
      .then((r) => r.data),
  updateLots: (collectionId: string, data: CollectionLotsUpdate) =>
    http
      .post<BatchResult>(`/collections/${collectionId}/lots/batch/update`, data)
      .then((r) => r.data),
  moveLots: (collectionId: string, data: CollectionLotsMove) =>
    http
      .post<BatchResult>(`/collections/${collectionId}/lots/batch/move`, data)
      .then((r) => r.data),
  removeLots: (collectionId: string, lotIds: string[]) =>
    http
      .post<BatchResult>(`/collections/${collectionId}/lots/batch/remove`, {
        lot_ids: lotIds,
      })
      .then((r) => r.data),
  /** Lot (P7-1) : routes adressées par l'identifiant du lot, pas de l'item. */
  updateLot: (
    collectionId: string,
    lotId: string,
    data: CollectionItemUpdate,
  ) =>
    http
      .put<CollectionItem>(`/collections/${collectionId}/lots/${lotId}`, data)
      .then((r) => r.data),
  removeLot: (collectionId: string, lotId: string) =>
    http.delete(`/collections/${collectionId}/lots/${lotId}`),
  splitLot: (
    collectionId: string,
    lotId: string,
    data: { quantity: number; attributes?: Record<string, unknown> },
  ) =>
    http
      .post<CollectionItem>(
        `/collections/${collectionId}/lots/${lotId}/split`,
        data,
      )
      .then((r) => r.data),
  mergeLot: (collectionId: string, lotId: string, into: string) =>
    http
      .post<CollectionItem>(
        `/collections/${collectionId}/lots/${lotId}/merge`,
        {
          into,
        },
      )
      .then((r) => r.data),
};

// ── Tags ──────────────────────────────────────────────────────────────
export const tagApi = {
  list: (params?: { search?: string }) =>
    http.get<Tag[]>("/tags", { params }).then((r) => r.data),
};

// ── Stats ─────────────────────────────────────────────────────────────
/** Liens de partage d'une de mes collections (P4-2). */
export const shareLinkApi = {
  list: (collectionId: string) =>
    http
      .get<ShareLink[]>(`/collections/${collectionId}/share-links`)
      .then((r) => r.data),
  create: (collectionId: string) =>
    http
      .post<ShareLinkCreated>(`/collections/${collectionId}/share-links`)
      .then((r) => r.data),
  revoke: (collectionId: string, linkId: string) =>
    http.delete(`/collections/${collectionId}/share-links/${linkId}`),
};

/** Lectures publiques (P4-2) : champs cachés déjà retirés par le serveur. */
export const publicApi = {
  reviews: (username: string, params?: PaginationParams) =>
    http
      .get<PaginatedResponse<Review>>(
        `/public/users/${encodeURIComponent(username)}/reviews`,
        { ...publicRead, params },
      )
      .then((r) => r.data),
  profile: (username: string) =>
    http
      .get<PublicProfile>(
        `/public/users/${encodeURIComponent(username)}`,
        publicRead,
      )
      .then((r) => r.data),
  collections: (username: string) =>
    http
      .get<PublicCollection[]>(
        `/public/users/${encodeURIComponent(username)}/collections`,
        publicRead,
      )
      .then((r) => r.data),
  collection: (id: string) =>
    http
      .get<PublicCollection>(`/public/collections/${id}`, publicRead)
      .then((r) => r.data),
  items: (id: string, params?: PaginationParams) =>
    http
      .get<PaginatedResponse<CollectionItem>>(
        `/public/collections/${id}/items`,
        {
          ...publicRead,
          params,
        },
      )
      .then((r) => r.data),
  groups: (id: string, params?: Record<string, unknown>) =>
    http
      .get<CollectionGroups>(`/public/collections/${id}/groups`, {
        ...publicRead,
        params,
      })
      .then((r) => r.data),
  stats: (id: string) =>
    http
      .get<CollectionStats>(`/public/collections/${id}/stats`, publicRead)
      .then((r) => r.data),
};

/** Collection ouverte par un lien de partage (jeton dans l'en-tête `X-Token`, `linkToken`). */
export const sharedApi = {
  collection: (token: string) =>
    http
      .get<PublicCollection>("/share", { ...publicRead, ...linkToken(token) })
      .then((r) => r.data),
  items: (token: string, params?: PaginationParams) =>
    http
      .get<PaginatedResponse<CollectionItem>>("/share/items", {
        ...publicRead,
        params,
        ...linkToken(token),
      })
      .then((r) => r.data),
  groups: (token: string, params?: Record<string, unknown>) =>
    http
      .get<CollectionGroups>("/share/groups", {
        ...publicRead,
        params,
        ...linkToken(token),
      })
      .then((r) => r.data),
  stats: (token: string) =>
    http
      .get<CollectionStats>("/share/stats", {
        ...publicRead,
        ...linkToken(token),
      })
      .then((r) => r.data),
};

/** Recommandations (I-4) : envoyer un item à un membre, celles que j'ai reçues. */
export const recommendationApi = {
  create: (itemId: string, data: RecommendationCreate) =>
    http
      .post<Recommendation>(`/items/${itemId}/recommendations`, data)
      .then((r) => r.data),
  mine: (params?: PaginationParams) =>
    http
      .get<RecommendationPage>("/me/recommendations", { params })
      .then((r) => r.data),
  /** Sans ids : toutes. */
  markRead: (ids?: string[]) =>
    http.post("/me/recommendations/read", ids ? { ids } : {}),
  remove: (id: string) => http.delete(`/me/recommendations/${id}`),
};

/** Membres bloqués (I-4). */
export const blockApi = {
  list: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<Block>>("/me/blocks", { params })
      .then((r) => r.data),
  create: (data: BlockCreate) =>
    http.post<Block>("/me/blocks", data).then((r) => r.data),
  remove: (id: string) => http.delete(`/me/blocks/${id}`),
};

/** Amis (P7-2) : demandes par nom d'utilisateur exact, acceptation, refus, annulation ou rupture. */
export const friendApi = {
  list: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<Friendship>>("/me/friends", { params })
      .then((r) => r.data),
  requests: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<Friendship>>("/me/friend-requests", { params })
      .then((r) => r.data),
  /** Vaut acceptation si ce membre m'avait invité. */
  request: (username: string) =>
    http.post<Friendship>("/me/friends", { username }).then((r) => r.data),
  accept: (id: string) =>
    http
      .post<Friendship>(`/me/friend-requests/${id}/accept`)
      .then((r) => r.data),
  remove: (id: string) => http.delete(`/me/friends/${id}`),
};

/**
 * Liens d'ami (P7-2) : à usage unique, transmis hors de l'application ; le jeton n'est montré qu'à la création.
 * Il ne va jamais dans le chemin d'une requête, que les journaux gardent (audit S-010) : chaîne de requête pour
 * ouvrir le lien, corps pour l'accepter.
 */
export const friendLinkApi = {
  list: () => http.get<FriendLink[]>("/me/friend-links").then((r) => r.data),
  create: () => http.post<FriendLink>("/me/friend-links").then((r) => r.data),
  remove: (id: string) => http.delete(`/me/friend-links/${id}`),
  open: (token: string) =>
    http.get<FriendLink>("/friend-links", linkToken(token)).then((r) => r.data),
  accept: (token: string) =>
    http
      .post<Friendship>("/friend-links/accept", { token })
      .then((r) => r.data),
};

/** Prêts (P7-3) : par lot pour le propriétaire, et ses listes « prêtés » / « empruntés ». */
export const loanApi = {
  /** En cours d'abord, puis l'historique ; liste paginée (audit Q-020). */
  listLot: (collectionId: string, lotId: string, params?: PaginationParams) =>
    http
      .get<PaginatedResponse<Loan>>(
        `/collections/${collectionId}/lots/${lotId}/loans`,
        { params },
      )
      .then((r) => r.data),
  create: (collectionId: string, lotId: string, data: LoanCreate) =>
    http
      .post<Loan>(`/collections/${collectionId}/lots/${lotId}/loans`, data)
      .then((r) => r.data),
  update: (id: string, data: LoanUpdate) =>
    http.put<Loan>(`/loans/${id}`, data).then((r) => r.data),
  remove: (id: string) => http.delete(`/loans/${id}`),
  mine: (params?: PaginationParams & { status?: LoanStatus }) =>
    http
      .get<PaginatedResponse<Loan>>("/me/loans", { params })
      .then((r) => r.data),
  borrowings: (params?: PaginationParams & { status?: LoanStatus }) =>
    http
      .get<PaginatedResponse<Loan>>("/me/borrowings", { params })
      .then((r) => r.data),
};

/** Cadeaux réservés (P7-4) : sur la liste de souhaits d'un ami ; jamais lus pour le propriétaire de la liste. */
export const giftApi = {
  reserve: (
    collectionId: string,
    lotId: string,
    data: { quantity: number; expires_at?: string; note?: string },
  ) =>
    http
      .post<GiftReservation>(
        `/collections/${collectionId}/lots/${lotId}/reservations`,
        data,
      )
      .then((r) => r.data),
  /** Tant que la réservation n'est pas remise. */
  update: (
    id: string,
    data: { quantity: number; expires_at?: string; note: string },
  ) =>
    http.put<GiftReservation>(`/reservations/${id}`, data).then((r) => r.data),
  cancel: (id: string) => http.delete(`/reservations/${id}`),
  /** « Je l'ai remis » (P7-4b) : le propriétaire est prévenu. */
  handOver: (id: string) =>
    http
      .post<GiftReservation>(`/reservations/${id}/hand-over`)
      .then((r) => r.data),
  /** « Bien reçu » (propriétaire) : vers une autre collection, ou simplement retiré de la liste. */
  receive: (
    collectionId: string,
    id: string,
    data: { collection_id?: string; attributes?: Record<string, unknown> },
  ) => http.post(`/collections/${collectionId}/gifts/${id}/receive`, data),
  /** « Pas reçu » (propriétaire) : la réservation est invalidée. */
  decline: (collectionId: string, id: string) =>
    http.post(`/collections/${collectionId}/gifts/${id}/decline`),
  /** Cadeaux qu'on m'a offerts (P7-4c) : à confirmer (`given`) ou reçus. */
  received: (params?: PaginationParams & { status?: "given" | "received" }) =>
    http
      .get<PaginatedResponse<GiftReservation>>("/me/received-gifts", { params })
      .then((r) => r.data),
  mine: (params?: PaginationParams & { status?: "open" | "received" }) =>
    http
      .get<PaginatedResponse<GiftReservation>>("/me/gifts", { params })
      .then((r) => r.data),
};

/** Annuaire des membres (profils visibles des membres ou publics). */
export const memberApi = {
  list: (params?: PaginationParams) =>
    http
      .get<PaginatedResponse<PublicProfile>>("/members", { params })
      .then((r) => r.data),
};

export const statsApi = {
  get: () => http.get<Stats>("/stats").then((r) => r.data),
  /** Synthèse de mes collections (P4-1). */
  mine: () => http.get<MeStats>("/me/stats").then((r) => r.data),
  /** Statistiques d'une de mes collections (P4-1). */
  collection: (id: string) =>
    http.get<CollectionStats>(`/collections/${id}/stats`).then((r) => r.data),
};

// ── Domaines installables ───────────────────────────────────────────────
export const domainApi = {
  list: () => http.get<DomainInfo[]>("/domains").then((r) => r.data),
  /** Installe ou met à jour par fusion ; `dryRun` simule. Le rapport revient aussi en 422. */
  install: (id: string, dryRun: boolean) =>
    http
      .post<DomainInstallReport>(`/domains/${id}/install`, null, {
        params: { dry_run: dryRun },
        validateStatus: (s) => s === 200 || s === 422,
      })
      .then((r) => r.data),
};

// ── Copie hors ligne ───────────────────────────────────────────────────
export const offlineApi = {
  /** Demande ou arrête la copie hors ligne, pour tous les appareils du compte (audit C-029). */
  setEnabled: (enabled: boolean) =>
    http.put<void>("/me/offline", { enabled }).then(() => undefined),
  /** Mes collections, leurs items et les méta-types, pour la consultation sans réseau. */
  snapshot: () => http.get<OfflineSnapshot>("/me/offline").then((r) => r.data),
};

// ── Uploads ───────────────────────────────────────────────────────────
export const uploadApi = {
  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return http
      .post<UploadResponse>("/uploads", form, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },
  /**
   * Contenu d'une image déjà envoyée (`/api/v1/uploads/<nom>`), en fichier : point de départ
   * d'un nouveau recadrage. L'original n'est pas modifié ; le résultat est un nouvel envoi.
   */
  file: (url: string) => {
    const name = url.split("/").pop() || "image";
    return http
      .get<Blob>(url.replace(/^\/api\/v1/, ""), { responseType: "blob" })
      .then((r) => new File([r.data], name, { type: r.data.type }));
  },
  /** Images qu'aucun attribut ne référence (admin) ; `dryRun` liste sans supprimer. */
  purge: (dryRun: boolean) =>
    http
      .post<UploadPurgeReport>("/uploads/purge", null, {
        params: { dry_run: dryRun },
      })
      .then((r) => r.data),
};

// ── Import / export ───────────────────────────────────────────────────
/** Nom de fichier de l'en-tête Content-Disposition (`attachment; filename="x.csv"`). */
export function filenameFromDisposition(
  header: string | undefined,
  fallback: string,
): string {
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header ?? "");
  return m ? decodeURIComponent(m[1]!) : fallback;
}

/** Télécharge une réponse en pièce jointe (le JWT impose de passer par axios, pas par un lien). */
async function download(
  url: string,
  params: object,
  fallbackName: string,
): Promise<void> {
  const res = await http
    .get<Blob>(url, {
      params,
      responseType: "blob",
      paramsSerializer: { indexes: null },
    })
    .catch(async (e: unknown) => {
      // En `blob`, le corps d'une erreur (APIError JSON) arrive aussi en Blob : on le relit
      // pour que extractApiError / notifyError affichent le code traduit.
      if (axios.isAxiosError(e) && e.response?.data instanceof Blob) {
        try {
          e.response.data = JSON.parse(await e.response.data.text());
        } catch {
          /* corps non JSON : erreur laissée telle quelle */
        }
      }
      throw e;
    });
  const name = filenameFromDisposition(
    res.headers["content-disposition"] as string | undefined,
    fallbackName,
  );
  const href = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export const importExportApi = {
  /** Catalogue complet en JSON (admin). */
  exportCatalog: () => download("/export", {}, "collectionnard-catalog.json"),
  /**
   * Importe un fichier d'export (admin). Renvoie le rapport aussi pour un 422 (erreurs de
   * validation, rien d'appliqué) ; les autres erreurs sont levées.
   */
  importCatalog: (file: Blob, dryRun: boolean) =>
    http
      .post<ImportReport>("/import", file, {
        params: { dry_run: dryRun },
        headers: { "Content-Type": "application/json" },
        validateStatus: (s) => s === 200 || s === 422,
      })
      .then((r) => r.data),
  /** Importe un export de collection dans le compte courant (même contrat que importCatalog). */
  importCollection: (file: Blob, dryRun: boolean) =>
    http
      .post<ImportReport>("/collections/import", file, {
        params: { dry_run: dryRun },
        headers: { "Content-Type": "application/json" },
        validateStatus: (s) => s === 200 || s === 422,
      })
      .then((r) => r.data),
  /** Items d'un type en CSV, avec les filtres de la recherche (item_type_id requis). */
  exportItemsCsv: (
    params: ItemListParams & { delimiter?: CsvDelimiter; lang?: string },
  ) => download("/items/export", params, "items.csv"),
  /** Une collection de l'utilisateur, en JSON ou CSV. */
  exportCollection: (
    id: string,
    format: "json" | "csv",
    opts: { delimiter?: CsvDelimiter; lang?: string } = {},
  ) =>
    download(
      `/collections/${id}/export`,
      { format, ...opts },
      `collection.${format}`,
    ),
};

// ── Sources externes (un connecteur par sorte de collection, admin) ───
const external = (connector: string) => `/external/${connector}`;

export const externalApi = {
  /** Connecteurs disponibles et domaine (paquet de types) de chacun. */
  connectors: () =>
    http.get<ConnectorInfo[]>("/external/connectors").then((r) => r.data),
  /** Œuvres (Wikidata, albums MusicBrainz…), par titre. */
  searchWorks: (connector: string, q: string) =>
    http
      .get<ExternalWorkHit[]>(`${external(connector)}/works`, {
        params: { q },
      })
      .then((r) => r.data),
  /** Éditions, par titre (`q`), ISBN, code-barres ou œuvre. */
  searchEditions: (
    connector: string,
    params:
      { q: string } | { isbn: string } | { barcode: string } | { work: string },
  ) =>
    http
      .get<ExternalEditionHit[]>(`${external(connector)}/editions`, { params })
      .then((r) => r.data),
  /** Items et relations proposés pour une sélection, rapprochés du catalogue. */
  preview: (connector: string, req: ExternalImportRequest) =>
    http
      .post<ExternalPlan>(`${external(connector)}/preview`, req)
      .then((r) => r.data),
  /** Simule ou importe les nœuds de `req.selected` ; renvoie aussi le rapport d'un 422. */
  importSelection: (
    connector: string,
    req: ExternalImportRequest,
    dryRun: boolean,
  ) =>
    http
      .post<ExternalImportReport>(`${external(connector)}/import`, req, {
        params: { dry_run: dryRun },
        validateStatus: (s) => s === 200 || s === 422,
      })
      .then((r) => r.data),
  /** Membre (P4-3b) : la sélection devient une proposition soumise. */
  propose: (connector: string, req: ExternalImportRequest) =>
    http
      .post<Proposal>(`${external(connector)}/propose`, req)
      .then((r) => r.data),
};

// ── Textes légaux (Phase 8, lot 1) ────────────────────────────────────
export const legalApi = {
  /** Dernière version publiée, ou `version` (public, sans session). */
  get: (kind: LegalKind, version?: number) =>
    http
      .get<LegalDocument>(`/legal/${kind}`, {
        ...publicRead,
        params: version ? { version } : undefined,
      })
      .then((r) => r.data),
  /** Admin : publie la version suivante. */
  publish: (kind: LegalKind, data: LegalDocumentCreate) =>
    http.post<LegalDocument>(`/legal/${kind}`, data).then((r) => r.data),
  /** Le membre accepte cette version des conditions d'utilisation. */
  acceptTerms: (version: number) =>
    http.post<void>("/me/terms", { version }).then(() => undefined),
  /** Logiciels embarqués et leurs licences : fichier statique produit à la construction (lot 1b). */
  thirdParty: () =>
    http
      .get<ThirdPartyLicense[]>("/third-party-licenses.json", {
        ...publicRead,
        baseURL: "/",
      })
      .then((r) => r.data),
};

// ── Signalements de contenus illicites par toute personne (Phase 8, lot 4) ─────
export const noticeApi = {
  /** Défi anti-robot à résoudre avant l'envoi (public). */
  challenge: () =>
    http
      .get<PowChallenge>("/notices/challenge", publicRead)
      .then((r) => r.data),
  /** Envoie le signalement ; renvoie le jeton du lien de suivi, montré une fois. */
  create: (data: NoticeCreate) =>
    http
      .post<{ token: string }>("/notices", data, publicRead)
      .then((r) => r.data.token),
  /** État et décision d'un signalement, par son jeton (dans l'en-tête `X-Token`, `linkToken`). */
  status: (token: string) =>
    http
      .get<NoticeStatus>("/notices/status", {
        ...publicRead,
        ...linkToken(token),
      })
      .then((r) => r.data),
  /** Modération : signalements de visiteurs, en attente d'abord. */
  list: (params?: PaginationParams & { status?: string }) =>
    http
      .get<PaginatedResponse<Notice>>("/moderation/notices", { params })
      .then((r) => r.data),
  decide: (id: string, data: NoticeDecision) =>
    http
      .post<Notice>(`/moderation/notices/${id}/decide`, data)
      .then((r) => r.data),
};
