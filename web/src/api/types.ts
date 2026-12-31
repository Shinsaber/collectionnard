// Types matching the OpenAPI spec and Go server models

// ---------- Auth ----------
export interface LoginRequest {
  username: string;
  password: string;
}

/** Le refresh token n'y est plus (Phase 8, lot 5b) : il vit dans un cookie HttpOnly que le script ne lit pas. */
export interface LoginResponse {
  token: string; // access token JWT (courte durée), gardé en mémoire
  expires_in: number; // durée de vie de `token` en secondes
  user: User;
}

// ---------- User ----------
/** `contributor` (P4-3) : écrit dans le catalogue sans supprimer d'item, modère les propositions. */
export type Role = "admin" | "contributor" | "moderator" | "user";

export interface User {
  id: string;
  username: string;
  email: string;
  role: Role;
  /** Profil (P4-0) : nom affiché (repli sur username), présentation, avatar (URL d'un envoi). */
  display_name?: string;
  bio?: string;
  avatar?: string;
  /** Compte désactivé depuis cette date. */
  disabled_at?: string;
  /** Motif de la désactivation (Phase 8, lot 4b). */
  disabled_reason?: string;
  /** GET /auth/me seulement : peut créer des invitations. */
  profile_visibility?: Visibility;
  /** Les autres membres peuvent lui recommander des items (I-4). */
  accepts_recommendations?: boolean;
  /** Copie hors ligne demandée, à l'inscription ou dans le compte (audit C-029). */
  offline_copy?: boolean;
  can_invite?: boolean;
  /** GET /auth/me et réponses de connexion : version des conditions d'utilisation à accepter (Phase 8). */
  pending_terms_version?: number;
  /** Profil masqué par la modération (Phase 8, lot 4c) : nom affiché, présentation et avatar sont sa copie mise à l'écart. */
  profile_hidden?: { reason: string; hidden_at: string };
  created_at: string;
  updated_at: string;
}

// ---------- Comptes, invitations, profils (P4-0, docs/decisions.md § 5) ----------
export interface UserUpdate {
  role?: Role;
  disabled?: boolean;
  /** Obligatoire pour désactiver (Phase 8, lot 4b) : montré au titulaire à la connexion. */
  disabled_reason?: string;
}

export interface ProfileUpdate {
  display_name: string;
  bio: string;
  avatar: string;
  profile_visibility: Visibility;
  /** Absent = true. */
  accepts_recommendations?: boolean;
}

export interface PasswordChange {
  current_password: string;
  new_password: string;
}

export type InvitationStatus = "pending" | "used" | "expired";

export interface Invitation {
  id: string;
  role: Role;
  note?: string;
  created_by?: string;
  created_by_username?: string;
  expires_at: string;
  status: InvitationStatus;
  used_at?: string;
  used_by_username?: string;
  created_at: string;
}

export interface InvitationCreate {
  role?: Role;
  note?: string;
  expires_in_days?: number;
}

/** Le jeton n'est montré qu'une fois : le lien `/register?token=…` se construit côté client. */
export interface InvitationCreated {
  invitation: Invitation;
  token: string;
}

export interface InvitationCheck {
  valid: boolean;
  expires_at?: string;
}

export interface RegisterRequest {
  token: string;
  username: string;
  email: string;
  password: string;
  /** Version des conditions d'utilisation acceptée ; requise dès qu'une version est publiée. */
  terms_version?: number;
  /** Demande la copie hors ligne des collections ; absent = non. */
  offline_copy?: boolean;
}

/** PUT /me/email (Phase 8, lot 2). */
export interface EmailChange {
  email: string;
  current_password: string;
}

/** DELETE /me : effacer (vrai) ou anonymiser (faux) avis, commentaires et articles. */
export interface AccountDeletion {
  password: string;
  erase_contributions: boolean;
}

export interface ResetLink {
  token: string;
  expires_at: string;
}

// ---------- ItemType ----------
export interface ItemType {
  id: string;
  name: string;
  description?: string;
  attributes_schema: Record<string, unknown>;
  /** Ordre d'affichage (petit = en premier, puis par nom) ; défaut 100. */
  display_order: number;
  /** Type d'avis (critères notés) ; `null` = avis fermés sur ce type. */
  review_type_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ItemTypeCreate {
  name: string;
  description?: string;
  attributes_schema: Record<string, unknown>;
  display_order?: number;
  review_type_id?: string | null;
}

export interface ItemTypeUpdate {
  name?: string;
  description?: string;
  attributes_schema?: Record<string, unknown>;
  display_order?: number;
  /** Absent = inchangé ; `null` ferme les avis. */
  review_type_id?: string | null;
}

// ---------- RelationType ----------
export interface RelationType {
  id: string;
  name: string;
  description?: string;
  source_item_type_ids: string[];
  target_item_type_ids: string[];
  source_item_types?: ItemType[];
  target_item_types?: ItemType[];
  attributes_schema: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface RelationTypeCreate {
  name: string;
  description?: string;
  source_item_type_ids: string[];
  target_item_type_ids: string[];
  attributes_schema?: Record<string, unknown>;
}

export interface RelationTypeUpdate {
  name?: string;
  description?: string;
  source_item_type_ids?: string[];
  target_item_type_ids?: string[];
  attributes_schema?: Record<string, unknown>;
}

// ---------- ReviewType et avis (I-0, docs/decisions.md § 6) ----------
export interface ReviewType {
  id: string;
  name: string;
  description?: string;
  /** Ses propriétés sont les critères, chacun un entier de 0 à 10. */
  attributes_schema: Record<string, unknown>;
  /** Relations de l'item noté vers l'édition qu'un avis peut préciser ; vide = pas de choix. */
  context_relation_type_ids: string[];
  /** Libellé de ce choix par langue (« Joué sur »). */
  context_label?: Record<string, string>;
  created_at: string;
  updated_at: string;
}

export interface ReviewTypeCreate {
  name: string;
  description?: string;
  attributes_schema?: Record<string, unknown>;
  context_relation_type_ids?: string[];
  context_label?: Record<string, string>;
}

export interface ReviewTypeUpdate {
  name?: string;
  description?: string;
  attributes_schema?: Record<string, unknown>;
  context_relation_type_ids?: string[];
  context_label?: Record<string, string>;
}

export type ReviewVisibility =
  "private" | "friends" | "members" | "anonymous" | "public";

export interface Review {
  id: string;
  item_id: string;
  review_type_id?: string;
  /** Note de chaque critère ; absent en note globale. */
  criteria?: Record<string, number>;
  /** Édition utilisée ; absente d'un avis non signé pour le lecteur. */
  context_item_id?: string;
  context_item?: Item;
  rating: number;
  body: string;
  spoiler: boolean;
  lang: string;
  visibility: ReviewVisibility;
  /** Présent seulement si l'avis est signé pour le lecteur. */
  author?: { username: string; display_name?: string; avatar?: string };
  /** Listes par utilisateur seulement. */
  item?: Item;
  /** Masqué par la modération (I-1) : visible de son auteur et des modérateurs seulement. */
  hidden_at?: string;
  hidden_reason?: string;
  /** Nombre de chaque réaction, et celles du lecteur. */
  reactions?: Record<string, number>;
  my_reactions?: string[];
  /** Fil de commentaires (I-2). */
  comment_count?: number;
  comments_closed?: boolean;
  created_at: string;
  updated_at: string;
}

/** Une note globale (`rating`) ou celle des critères notés, un au moins (`criteria`), jamais les deux. */
export interface ReviewPut {
  rating?: number;
  criteria?: Record<string, number>;
  context_item_id?: string;
  body: string;
  spoiler: boolean;
  lang: string;
  visibility: ReviewVisibility;
}

export interface ReviewListParams extends PaginationParams {
  sort?: "recent" | "rating" | "interesting";
  lang?: string;
  context_item_id?: string;
}

export interface ReviewSummary {
  enabled: boolean;
  review_type?: ReviewType;
  count: number;
  /** Moyenne ; `null` sous `min_ratings` notes. */
  rating: number | null;
  min_ratings: number;
  note_only_count: number;
  criteria: { key: string; count: number; rating: number | null }[];
  /** Éditions qu'un avis peut préciser (formulaire, filtre). */
  context_items: Item[];
}

// ---------- Modération (I-1) ----------
/** Article sur la fiche d'un item (I-3). */
export interface Article {
  id: string;
  item_id: string;
  author?: { username: string; display_name?: string; avatar?: string };
  mine: boolean;
  title: string;
  url: string;
  message: string;
  lang: string;
  /** L'article d'un membre attend la validation d'un modérateur. */
  status: "pending" | "published" | "rejected";
  reject_reason?: string;
  hidden_at?: string;
  hidden_reason?: string;
  comment_count: number;
  comments_closed: boolean;
  item?: Item;
  created_at: string;
  updated_at: string;
}

export interface ArticleWrite {
  title: string;
  url: string;
  message: string;
  lang: string;
}

/** Commentaire du fil d'un avis (I-2). */
export interface Comment {
  id: string;
  target_kind: "review" | "article";
  target_id: string;
  /** Absent pour l'auteur d'un avis anonyme qui répond dans son fil. */
  author?: { username: string; display_name?: string; avatar?: string };
  /** Écrit par l'auteur de l'avis ou de l'article commenté. */
  target_author: boolean;
  mine: boolean;
  body: string;
  hidden_at?: string;
  hidden_reason?: string;
  /** Trace d'un commentaire supprimé par son auteur (ni texte ni auteur). */
  deleted_at?: string;
  /** Modifié après sa publication. */
  edited_at?: string;
  /** Écrit par un membre que le lecteur a bloqué (ni texte ni auteur). */
  blocked?: boolean;
  created_at: string;
  updated_at: string;
}

// ---------- Recommandations et blocages (I-4) ----------
export interface Recommendation {
  id: string;
  item_id: string;
  item?: Item;
  sender?: { username: string; display_name?: string; avatar?: string };
  /** Texte brut, éventuellement vide. */
  message: string;
  created_at: string;
  read_at?: string;
}

export interface RecommendationCreate {
  /** Nom d'utilisateur du destinataire. */
  to: string;
  message?: string;
}

export interface RecommendationPage extends PaginatedResponse<Recommendation> {
  unread: number;
}

/** Un membre bloqué ; `user` absent quand le bloqueur ne doit pas savoir qui il est. */
export interface Block {
  id: string;
  user?: { username: string; display_name?: string; avatar?: string };
  created_at: string;
}

/** Une amitié ou une demande (P7-2), vue par l'un des deux : `user` est l'autre. */
export interface Friendship {
  id: string;
  status: "pending" | "accepted";
  /** Demande reçue (`false` : envoyée, ou amitié). */
  incoming: boolean;
  user: { username: string; display_name?: string; avatar?: string };
  /** Son profil public m'est ouvert. */
  profile_visible: boolean;
  created_at: string;
  accepted_at?: string;
}

/** Lien d'ami secret (P7-2) : `token` à la création seulement, `user` (son auteur) à l'ouverture. */
export interface FriendLink {
  id: string;
  token?: string;
  user?: { username: string; display_name?: string; avatar?: string };
  created_at: string;
  expires_at: string;
}

/** Contenu qui nomme son auteur au lecteur ; un contenu anonyme ne se bloque pas, il se signale. */
export type BlockContentKind =
  "review" | "comment" | "article" | "recommendation" | "friend_request";

export type BlockCreate =
  { username: string } | { content_kind: BlockContentKind; content_id: string };

export interface ReportCreate {
  target_kind: "review" | "comment" | "article" | "profile";
  /** Contenu signalé ; un profil se désigne par `username` (Phase 8, lot 4c). */
  target_id?: string;
  username?: string;
  reason: string;
  details: string;
}

export interface Report {
  id: string;
  target_kind: string;
  target_id: string;
  reason: string;
  details: string;
  status: "open" | "actioned" | "dismissed";
  reporter_id: string;
  reporter?: { username: string; display_name?: string; avatar?: string };
  /** Signalements du même membre classés sans suite ces 90 derniers jours. */
  reporter_dismissed: number;
  created_at: string;
}

export interface ModerationRecap {
  hidden_90d: number;
  hidden_total: number;
  dismissed_reports_90d: number;
}

export interface ModerationItem {
  target_kind: string;
  target_id: string;
  author_id: string;
  review?: Review;
  /** Commentaire signalé ; `review` ou `article` est alors le contenu de son fil. */
  comment?: Comment;
  /** Article signalé, ou celui du fil d'un commentaire. */
  article?: Article;
  /** Profil signalé (Phase 8, lot 4c). */
  profile?: PublicProfile;
  /** Type d'avis : libellés des critères. */
  review_type?: ReviewType;
  item?: Item;
  reports: Report[];
  author_recap: ModerationRecap;
}

export interface ModerationLogEntry {
  id: string;
  action: "hide" | "restore" | "dismiss";
  target_kind: string;
  target_id: string;
  target_author?: { username: string; display_name?: string };
  author_id?: string;
  moderator?: { username: string; display_name?: string };
  reason: string;
  /** Fondement d'un masquage (Phase 8, lot 4b). */
  ground?: ModerationGround;
  excerpt: string;
  still_hidden: boolean;
  created_at: string;
}

export interface ModerationHistory {
  user: { username: string; display_name?: string };
  recap: ModerationRecap;
  entries: ModerationLogEntry[];
  dismissed_reports: Report[];
}

// ---------- CollectionType ----------
export interface CollectionType {
  id: string;
  name: string;
  description?: string;
  attributes_schema: Record<string, unknown>;
  /** Types d'item permis dans ses collections ; vide = tous. */
  item_type_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface CollectionTypeCreate {
  name: string;
  description?: string;
  attributes_schema?: Record<string, unknown>;
  item_type_ids?: string[];
}

export interface CollectionTypeUpdate {
  name?: string;
  description?: string;
  attributes_schema?: Record<string, unknown>;
  /** Remplace la liste ; `[]` = tous les types. */
  item_type_ids?: string[];
}

// ---------- Tag ----------
export interface Tag {
  id: string;
  name: string;
}

// ---------- Item ----------
export interface Item {
  id: string;
  item_type_id: string;
  item_type?: ItemType;
  attributes: Record<string, unknown>;
  tags?: Tag[];
  created_at: string;
  updated_at: string;
}

export interface ItemCreate {
  item_type_id: string;
  attributes: Record<string, unknown>;
  tags?: string[];
}

export interface ItemUpdate {
  attributes?: Record<string, unknown>;
  tags?: string[];
}

// ---------- ItemRelation ----------
export interface ItemRelation {
  id: string;
  relation_type_id: string;
  relation_type?: RelationType;
  source_item_id: string;
  source_item?: Item;
  target_item_id: string;
  target_item?: Item;
  attributes: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ItemRelationCreate {
  relation_type_id: string;
  source_item_id: string;
  target_item_id: string;
  attributes?: Record<string, unknown>;
}

export interface ItemRelationUpdate {
  attributes: Record<string, unknown>;
}

// ---------- Collection ----------
export interface Collection {
  id: string;
  user_id: string;
  collection_type_id: string;
  collection_type?: CollectionType;
  name: string;
  description?: string;
  /** Items différents (un item formant plusieurs lots compte une fois). */
  item_count: number;
  /** Exemplaires : somme des quantités des lots (P7-1). */
  copy_count: number;
  visibility: Visibility;
  /** Champs cachés aux autres lecteurs ; `null` = les propriétés `x-private` du type. */
  hidden_fields: string[] | null;
  /** Types d'item acceptés (P7-1b), parmi ceux du type de collection ; vide = tous ceux du type. */
  item_type_ids: string[];
  /** Tri des lots à l'ouverture (`sort` de la liste) ; vide = ajout le plus récent. */
  default_sort: string;
  /** Type d'item des parents qui regroupent la collection à l'ouverture (version 1.0, lot 6) ; `null` = liste simple. */
  group_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CollectionCreate {
  collection_type_id: string;
  name: string;
  description?: string;
  item_type_ids?: string[];
  default_sort?: string;
  group_by?: string | null;
}

export interface CollectionUpdate {
  name?: string;
  description?: string;
  visibility?: Visibility;
  /** Absent : inchangé ; `null` : défaut du type (`x-private`). */
  hidden_fields?: string[] | null;
  /** Absent : inchangé ; `[]` : tous ceux du type de collection. */
  item_type_ids?: string[];
  default_sort?: string;
  /** Absent : inchangé ; `null` : liste simple. */
  group_by?: string | null;
}

// ---------- Visibilité et partage (P4-2) : miroir de server/internal/model/sharing.go ----------

/** `friends` : les amis du propriétaire (P7-2). */
export type Visibility = "private" | "friends" | "members" | "public";

export interface Owner {
  username: string;
  display_name?: string;
  avatar?: string;
}

/** Collection lue par un autre que son propriétaire : schéma du type sans les champs cachés. */
export interface PublicCollection {
  id: string;
  name: string;
  description?: string;
  collection_type: CollectionType;
  item_count: number;
  owner: Owner;
  visibility: Visibility;
  created_at: string;
  updated_at: string;
  /** Le lecteur, ami du propriétaire, peut réserver des cadeaux sur cette liste (P7-4). */
  can_reserve?: boolean;
}

export interface PublicProfile {
  username: string;
  display_name?: string;
  bio?: string;
  avatar?: string;
  profile_visibility: Visibility;
  created_at: string;
}

export interface ShareLink {
  id: string;
  collection_id: string;
  created_at: string;
}

export interface ShareLinkCreated {
  share_link: ShareLink;
  token: string;
}

// ---------- CollectionItem ----------
/** Lot d'une collection (P7-1) : `quantity` exemplaires identiques d'un item ; un item peut former plusieurs lots. */
export interface CollectionItem {
  id: string;
  collection_id: string;
  item_id: string;
  item?: Item;
  quantity: number;
  attributes: Record<string, unknown>;
  /** Prêts en cours du lot (P7-3), dans la liste de son propriétaire seulement. */
  loans?: Loan[];
  /** Réservations de cadeau (P7-4), pour un ami du propriétaire seulement, jamais pour lui. */
  reservations?: GiftReservation[];
  /** Cadeaux remis, en attente de confirmation (P7-4b), dans la liste de son propriétaire seulement. */
  gifts?: GiftReservation[];
  created_at: string;
  updated_at: string;
}

/** Prêt d'exemplaires d'un lot (P7-3) ; dates `AAAA-MM-JJ`. */
export interface Loan {
  id: string;
  lot_id: string;
  collection_id: string;
  quantity: number;
  /** L'ami emprunteur ; absent pour un simple nom. */
  borrower?: { username: string; display_name?: string; avatar?: string };
  /** Toujours présent, figé au moment du prêt. */
  borrower_name: string;
  lent_at: string;
  due_at?: string;
  returned_at?: string;
  overdue: boolean;
  note: string;
  /** Le prêteur, donné à l'emprunteur seulement. */
  owner?: { username: string; display_name?: string; avatar?: string };
  item?: Item;
  collection_name?: string;
  created_at: string;
  updated_at: string;
}

/** Réservation de cadeau (P7-4) : `giver` nommé aux autres amis, `note` à l'offrant seul. */
export interface GiftReservation {
  id: string;
  /** Absent quand le lot a quitté la liste (`left_list`). */
  lot_id?: string;
  /** La liste de souhaits du lot, tant qu'il y est (où confirmer une remise). */
  collection_id?: string;
  left_list: boolean;
  item_id: string;
  quantity: number;
  /** `reserved` : secrète ; `given` : remise, en attente du propriétaire ; `received` : reçue (P7-4b). */
  status: "reserved" | "given" | "received";
  given_at?: string;
  received_at?: string;
  /** Dernier jour où une réservation non offerte tient (`AAAA-MM-JJ`). */
  expires_at: string;
  /** Non offerte et échue : ne compte plus, vue de son offrant seul. */
  expired: boolean;
  mine: boolean;
  giver?: { username: string; display_name?: string; avatar?: string };
  note?: string;
  /** Pour qui (dans « Mes cadeaux »). */
  owner?: { username: string; display_name?: string; avatar?: string };
  item?: Item;
  created_at: string;
  updated_at: string;
}

/** Un ami (`borrower_username`) ou un simple nom (`borrower_name`). */
export interface LoanCreate {
  quantity?: number;
  borrower_username?: string;
  borrower_name?: string;
  lent_at?: string;
  due_at?: string;
  note?: string;
}

/** Filtre des listes de prêts : en cours, rendus ; absent : tous. */
export type LoanStatus = "active" | "returned";

/** Champs modifiables, remplacés ; `returned_at` clôt le prêt. */
export interface LoanUpdate {
  quantity: number;
  lent_at?: string;
  due_at?: string;
  returned_at?: string;
  note: string;
}

/** Crée toujours un nouveau lot (`quantity` : 1 par défaut). */
export interface CollectionItemAdd {
  item_id: string;
  attributes?: Record<string, unknown>;
  quantity?: number;
}

export interface CollectionItemUpdate {
  attributes: Record<string, unknown>;
  /** Absente : quantité inchangée. */
  quantity?: number;
}

/** Items ou lots d'une action groupée (`model.MaxBatch`). */
export const MAX_BATCH = 500;

/** Ajout de plusieurs items : un nouveau lot chacun, mêmes attributs, même quantité. */
export interface CollectionItemsAdd {
  item_ids: string[];
  attributes?: Record<string, unknown>;
  quantity?: number;
}

/** Propriétés écrites dans plusieurs lots ; les autres ne changent pas. */
export interface CollectionLotsUpdate {
  lot_ids: string[];
  attributes: Record<string, unknown>;
}

/** Déplacement de lots ; `attributes` remplace les leurs si le type de collection change. */
export interface CollectionLotsMove {
  lot_ids: string[];
  collection_id: string;
  attributes?: Record<string, unknown>;
}

/** Lots créés, modifiés, déplacés ou retirés par une action groupée. */
export interface BatchResult {
  count: number;
}

/** Bornes de `quantity` (CHECK de `collection_items`). */
export const MAX_QUANTITY = 100000;

// ---------- Item Collection Membership ----------
/** Lot d'un item lié dans une collection (une collection revient si l'item y forme plusieurs lots). */
export interface RelatedCollection {
  id: string;
  name: string;
  collection_type_id: string;
  lot_id: string;
  quantity: number;
  attributes: Record<string, unknown>;
}

/** Item lié présent dans des collections de l'utilisateur (GET /items/{id}/relations/collections). */
export interface RelatedItemCollections {
  item_id: string;
  collections: RelatedCollection[];
}

/** Lot d'un item dans une de mes collections (une entrée par lot). */
export interface ItemCollectionMembership {
  collection: Collection;
  lot_id: string;
  quantity: number;
  attributes: Record<string, unknown>;
}

// ---------- Graph ----------
export interface GraphNode {
  id: string;
  type: string;
  label: string;
  attributes: Record<string, unknown>;
  depth: number;
}

export interface GraphEdge {
  source_id: string;
  target_id: string;
  relation_type: string;
  attributes: Record<string, unknown>;
}

export interface GraphResponse {
  root: GraphNode;
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: boolean; // exploration arrêtée par la limite de nœuds du serveur
}

// ---------- Stats ----------
export interface ItemsByType {
  type_id: string;
  type_name: string;
  count: number;
}

// --- Statistiques personnelles (P4-1) : miroir de server/internal/model/stats.go ---

export interface NumberStat {
  field: string;
  count: number;
  sum: number;
  avg: number;
  min: number;
  max: number;
}

export interface ValueCount {
  value: string;
  count: number;
}

export interface Distribution {
  field: string;
  values: ValueCount[];
  missing: number;
}

export interface MonthCount {
  /** « 2026-10 » */
  month: string;
  count: number;
}

export interface Timeline {
  field: string;
  months: MonthCount[];
}

export interface StatsItem {
  id: string;
  item_type_id: string;
  attributes: Record<string, unknown>;
}

export interface Completeness {
  item: StatsItem;
  owned: number;
  total: number;
}

/** Groupe d'une collection : un parent et ce qu'elle en contient (version 1.0, lot 6). */
export interface CollectionGroup extends Completeness {
  /** Lots que la recherche retient. */
  lots: number;
}

export interface CollectionGroups extends PaginatedResponse<CollectionGroup> {
  /** Types d'item qui peuvent regrouper la collection. */
  options: ItemType[];
  /** Type des groupes renvoyés ; `null` = liste simple. */
  group_by: string | null;
  /** Lots sans parent de ce type. */
  without_parent: number;
}

export interface CollectionStats {
  collection_id: string;
  total_items: number;
  items_by_type: ItemsByType[];
  numbers: NumberStat[];
  distributions: Distribution[];
  timelines: Timeline[];
  added: MonthCount[];
  completeness: Completeness[];
  completeness_truncated: boolean;
  /** Types d'item cités (libellés, y compris pour un lecteur anonyme). */
  item_types: ItemType[];
}

export interface CollectionSummary {
  id: string;
  name: string;
  collection_type_id: string;
  item_count: number;
}

export interface MeStats {
  total_collections: number;
  total_entries: number;
  distinct_items: number;
  items_by_type: ItemsByType[];
  collections: CollectionSummary[];
  added: MonthCount[];
}

// ---------- Historique du catalogue (P4-3a) : miroir de server/internal/model/history.go ----------

export interface HistoryAuthor {
  /** `user` : profil visible ; `member` : « un membre » ; `system` : seed, SQL. */
  kind: "user" | "member" | "system";
  user?: Owner;
}

export type HistoryOrigin =
  "direct" | "import" | "external" | "proposal" | "revert" | "merge" | "system";

export interface HistoryEntry {
  /** `merged` : doublon fusionné dans cet item (`entity_id` : le doublon, `before` : ce qu'il disait). */
  kind: "item" | "relation" | "merged";
  entity_id: string;
  version: number;
  origin: HistoryOrigin;
  origin_ref?: string;
  author: HistoryAuthor;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  relation?: {
    relation_type_id: string;
    source_item_id: string;
    target_item_id: string;
  };
  /** Type de l'item changé par cette écriture (un import). */
  type_change?: { from: string; to: string };
  created_at: string;
}

/** Corps de `POST /items/{id}/merge` : l'item du chemin est gardé (version 1.0, lot 7). */
export interface ItemMerge {
  /** Le doublon, qui disparaît. */
  item_id: string;
  /** Attributs de l'item gardé ; absents : les siens, complétés par ceux du doublon. */
  attributes?: Record<string, unknown>;
  dry_run?: boolean;
}

/** Ce qu'une fusion a fait, ou ferait (`dry_run`). */
export interface ItemMergeReport {
  dry_run: boolean;
  kept_id: string;
  retired_id: string;
  attributes: Record<string, unknown>;
  /** Champs que les deux items remplissent différemment. */
  conflicts: string[];
  relations_moved: number;
  relations_merged: number;
  relations_removed: number;
  lots: number;
  reviews_moved: number;
  reviews_removed: number;
  articles: number;
  recommendations: number;
  proposals: number;
}

export interface ItemHistory {
  entries: HistoryEntry[];
  truncated: boolean;
  created?: HistoryEntry;
}

// ---------- Propositions (P4-3b) : miroir de server/internal/model/proposal.go ----------

export type ProposalKind = "catalog" | "schema_suggestion" | "report";
export type ProposalStatus =
  | "draft"
  | "pending"
  | "changes_requested"
  | "accepted"
  | "rejected"
  | "withdrawn";

/** Item d'une charge, au format de l'import du catalogue. */
export interface PayloadItem {
  id: string;
  item_type_id: string;
  attributes: Record<string, unknown>;
  tags?: string[];
}

export interface PayloadRelation {
  id: string;
  relation_type_id: string;
  source_item_id: string;
  target_item_id: string;
  attributes: Record<string, unknown>;
}

/** Charge d'une proposition `catalog` : items et relations seulement. */
export interface ProposalPayload {
  format?: string;
  version?: number;
  items?: PayloadItem[];
  relations?: PayloadRelation[];
}

export interface Proposal {
  id: string;
  kind: ProposalKind;
  status: ProposalStatus;
  title: string;
  description?: string;
  payload?: ProposalPayload;
  base?: {
    items?: Record<string, Record<string, unknown>>;
    relations?: Record<string, Record<string, unknown>>;
    tags?: Record<string, string[]>;
    /** Entités qui ont remplacé un doublon : leur instantané est ce que l'auteur a lu, le doublon. */
    merged?: string[];
  };
  /** Fiches du catalogue que la charge relie sans les modifier (lecture d'une proposition seulement). */
  linked_items?: ProposalItemRef[];
  item_id?: string;
  author: Owner;
  author_disabled?: boolean;
  reviewer?: Owner;
  review_comment?: string;
  comment_count: number;
  created_at: string;
  updated_at: string;
  submitted_at?: string;
  decided_at?: string;
}

export interface ProposalItemRef {
  id: string;
  item_type_id: string;
  label: string;
}

export interface ProposalQuota {
  /** Admin ou contributeur : aucun quota. */
  unlimited: boolean;
  waiting: number;
  limit: number;
  accepted: number;
  base: number;
  max: number;
  today: number;
  daily_limit: number;
}

export interface ProposalInput {
  kind?: ProposalKind;
  title: string;
  description?: string;
  payload?: ProposalPayload;
  item_id?: string;
  submit?: boolean;
}

export interface ProposalConflict {
  kind: "item" | "relation";
  id: string;
  base: Record<string, unknown> | null;
  current: Record<string, unknown> | null;
  proposed: Record<string, unknown> | null;
  /** Étiquettes changées depuis la soumission, quand la proposition en donne. */
  tags?: TagConflict;
}

export interface TagConflict {
  base: string[];
  current: string[];
  proposed: string[];
}

export interface ProposalComment {
  id: string;
  author: Owner;
  body: string;
  created_at: string;
}

export interface Duplicate {
  field: string;
  value: string;
  item: Item;
}

// ---------- Notifications (P4-3c) ----------

export type NotificationKind =
  | "proposal_accepted"
  | "proposal_rejected"
  | "proposal_changes_requested"
  | "proposal_comment"
  | "review_hidden"
  | "review_restored"
  | "review_comment"
  | "review_merged"
  | "comment_hidden"
  | "comment_restored"
  | "article_published"
  | "article_rejected"
  | "article_hidden"
  | "article_restored"
  | "appeal_upheld"
  | "appeal_overturned"
  | "profile_hidden"
  | "profile_restored"
  | "article_comment"
  | "recommendation"
  | "friend_request"
  | "friend_accepted"
  | "loan_started"
  | "loan_overdue"
  | "gift_left_list"
  | "gift_expiring"
  | "gift_given"
  | "gift_received"
  | "gift_declined";

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  payload: {
    proposal_id?: string;
    title?: string;
    by?: string;
    /** Modération d'un avis (I-1) : sa fiche et le motif. */
    item_id?: string;
    reason?: string;
    /** Commentaire de l'auteur d'un avis anonyme : jamais nommé. */
    by_review_author?: boolean;
    /** Émetteur au profil privé : jamais nommé. */
    by_member?: boolean;
    /** Recommandation reçue (I-4). */
    recommendation_id?: string;
    /** Demande ou amitié acceptée (P7-2). */
    friendship_id?: string;
    /** Prêts (P7-3) : le prêt, l'emprunteur (rappel au prêteur) ; `borrowed` : rappel à l'emprunteur. */
    loan_id?: string;
    borrower?: string;
    borrowed?: boolean;
    /** Cadeau (P7-4) : la réservation dont le lot a quitté la liste. */
    reservation_id?: string;
    /** Échéance d'une réservation bientôt expirée. */
    expires_at?: string;
    /** Cadeau remis (P7-4b) : la liste où le confirmer. */
    collection_id?: string;
    /** Masquage et contestation (Phase 8, lot 4b) : le contenu visé, le fondement, la réponse. */
    target_kind?: ModeratedKind;
    target_id?: string;
    ground?: ModerationGround;
    decision?: string;
  };
  created_at: string;
  read_at?: string;
}

export interface NotificationPage extends PaginatedResponse<AppNotification> {
  unread: number;
}

export interface Stats {
  items_by_type: ItemsByType[];
  total_items: number;
  total_collections: number;
  total_relations: number;
}

// ---------- Pagination ----------
export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export interface PaginationParams {
  page?: number;
  per_page?: number;
}

// ---------- Item search (GET /items) ----------
export type ItemListParams = PaginationParams & {
  item_type_id?: string;
  search?: string;
  tag?: string;
  sort?: string;
  related_to?: string;
  relation_type_id?: string;
  /** Sans les types marqués `x-unlisted`. */
  listed?: boolean;
  /** Filtres d'attributs : `attr.<clé>`, `attr.<clé>.gte|lte|contains`. */
  [attr: `attr.${string}`]: string | string[] | undefined;
};

// ---------- API Error ----------
export interface APIError {
  error: string;
  message: string;
  details?: Record<string, unknown>;
}

// ---------- Upload ----------
export interface UploadResponse {
  url: string;
  filename: string;
  size: number;
  /** Fichier identique déjà présent : même URL, rien de réécrit. */
  reused: boolean;
}

// ---------- Purge des images (POST /uploads/purge) ----------
export interface UploadFileInfo {
  filename: string;
  size: number;
  modified_at: string;
}

export interface UploadPurgeReport {
  dry_run: boolean;
  applied: boolean;
  /** Images inutilisées plus anciennes que le délai de grâce (supprimées si `applied`). */
  files: UploadFileInfo[];
  total_size: number;
  referenced: number;
  recent: number;
  grace_hours: number;
}

// ---------- Import / export ----------
export type CsvDelimiter = "comma" | "semicolon" | "tab";

export interface ImportCounts {
  created: number;
  updated: number;
  unchanged: number;
  /** Import de collection : items retirés car absents du fichier. */
  removed?: number;
}

export type ImportEntity =
  | "file"
  | "item_types"
  | "collection_types"
  | "relation_types"
  | "review_types"
  | "items"
  | "relations"
  | "collection";

export interface ImportError {
  entity: ImportEntity;
  /** Position dans la liste (0-based), -1 pour une erreur de fichier. */
  index: number;
  id?: string;
  message: string;
  /** Relation refusée d'un import du catalogue : ce qu'elle relie. */
  relation?: {
    relation_type_id: string;
    source_item_id: string;
    target_item_id: string;
  };
}

/** Rapport de POST /import (200 si appliqué ou simulation sans erreur, 422 sinon). */
export interface ImportReport {
  dry_run: boolean;
  applied: boolean;
  /** Import de collection : collection créée ou mise à jour. */
  collection_id?: string;
  counts: Partial<Record<ImportEntity, ImportCounts>>;
  errors: ImportError[];
}

// ---------- Sources externes (connecteur BD / Manga) ----------
/** Œuvre trouvée sur Wikidata (GET /external/bd-manga/works). */
/** Œuvre trouvée par un connecteur : œuvre Wikidata (livres), groupe de parutions MusicBrainz (album). */
export interface ExternalWorkHit {
  /** Identifiant à la source : le `work` d'une sélection. */
  id: string;
  wikidata_id?: string;
  label: string;
  description?: string;
  item_type_id: string;
  start_year?: number;
  existing_item_id?: string;
  source_url: string;
}

export interface ExternalVolumeHit {
  bnf_ark: string;
  number?: number;
  title: string;
  isbn?: string;
}

/** Édition trouvée par un connecteur : notice BnF (livres), parution MusicBrainz (musique). */
export interface ExternalEditionHit {
  /** Identifiant à la source : l'un des `editions` d'une sélection. */
  id: string;
  bnf_ark?: string;
  title: string;
  publishers: string[];
  start_year?: number;
  /** Langues du texte, plusieurs pour un livre bilingue (ISO 639-1, sinon code BnF à trois lettres). */
  languages?: string[];
  /** Collection éditoriale et numéro : « Folio 2 ». */
  collection?: string;
  /** Roman en un volume : l'ISBN du livre. */
  isbn?: string;
  /** Musique : artiste crédité, supports (« 2×12" Vinyl »), pays, code-barres, référence catalogue. */
  artist?: string;
  format?: string;
  country?: string;
  barcode?: string;
  catalog_number?: string;
  existing_item_id?: string;
  source_url: string;
  /** Recherche par ISBN : le tome qui porte cet ISBN. */
  matched_volume?: ExternalVolumeHit;
}

export interface ExternalImportRequest {
  work?: string;
  editions?: string[];
  /** Œuvre de chaque édition, par clé du nœud de l'édition ; à défaut, celle que le serveur propose. */
  placements?: Record<string, ExternalPlacement>;
  /** Univers des œuvres ; objet vide : aucun. */
  universe?: ExternalUniverse;
  /** Import seulement : clés des nœuds à écrire. */
  selected?: string[];
  /** Import seulement : attributs corrigés dans l'aperçu (clé de nœud → attributs complets). */
  overrides?: Record<string, Record<string, unknown>>;
  /** `propose` seulement : titre de la proposition. */
  title?: string;
}

/** Item du catalogue, ou nouvelle œuvre (type et titre), ou objet vide : l'œuvre choisie à la recherche. */
export interface ExternalPlacement {
  item_id?: string;
  item_type_id?: string;
  title?: string;
}

export interface ExternalUniverse {
  item_id?: string;
  title?: string;
}

export type ExternalNodeRole =
  | "work"
  | "universe"
  | "person"
  | "edition"
  | "season"
  | "publisher"
  | "collection"
  | "volume";

export type ExternalNodeStatus = "new" | "update" | "unchanged";

export interface ExternalNode {
  key: string;
  role: ExternalNodeRole;
  item_type_id: string;
  /** Ce qui serait écrit : valeurs existantes complétées par la source. */
  attributes: Record<string, unknown>;
  existing_item_id?: string;
  status: ExternalNodeStatus;
  /** Sélection par défaut. */
  selected: boolean;
  parent?: string;
  /** Vide pour un item du catalogue et pour un univers proposé. */
  source_url: string;
  note?: "reprint" | "variant" | "no_number" | "numbering";
}

export interface ExternalRelation {
  relation_type_id: string;
  from: string;
  to: string;
  attributes: Record<string, unknown>;
  existing_id?: string;
}

/** Aperçu de POST /external/{connector}/preview. */
export interface ExternalPlan {
  retrieved_at: string;
  nodes: ExternalNode[];
  relations: ExternalRelation[];
  /** Présent quand l'œuvre de chaque édition et l'univers se choisissent. */
  placement?: { work_type_ids: string[]; universe_type_id: string };
  /** Sources d'appoint sans réponse : l'aperçu n'a pas ce qu'elles complètent. */
  unavailable_sources?: "tvmaze"[];
}

/** Rapport de POST /external/{connector}/import : celui de /import + l'id de chaque item écrit. */
export interface ExternalImportReport extends ImportReport {
  item_ids: Record<string, string>;
}

// ---------- Copie hors ligne (GET /me/offline, lot E5) ----------
export interface OfflineEntry {
  /** Identifiant du lot. */
  id: string;
  collection_id: string;
  item_id: string;
  quantity: number;
  attributes: Record<string, unknown>;
  added_at: string;
}

export interface OfflineSnapshot {
  generated_at: string;
  user: User;
  item_types: ItemType[];
  collection_types: CollectionType[];
  /** Sans `collection_type` joint (voir `collection_types`). */
  collections: Collection[];
  /** Une fois chacun, sans `item_type` joint (voir `item_types`). */
  items: Item[];
  entries: OfflineEntry[];
}

// ---------- Domaines installables (lot P3-0) ----------
export interface DomainInfo {
  id: string;
  title: Record<string, string>;
  description: Record<string, string>;
  package_version: number;
  installed_version?: number;
  /** Paquets requis, installés avant celui-ci. */
  requires: string[];
  status: "not_installed" | "up_to_date" | "update_available";
  /** Au moins un type installé diffère de la version du paquet. */
  modified_locally: boolean;
  item_types: number;
  relation_types: number;
  collection_types: number;
  review_types: number;
}

export type DomainOutcome =
  "created" | "updated" | "merged" | "unchanged" | "skipped";

export interface DomainInstallEntry {
  entity: "item_types" | "collection_types" | "relation_types";
  id: string;
  name: string;
  outcome: DomainOutcome;
  /** Chemins modifiés des deux côtés : valeur locale gardée. */
  conflicts?: string[];
  missing_types?: string[];
  /** Propriétés retirées par le paquet, et nombre d'instances dont la valeur est effacée. */
  removed?: { property: string; instances: number }[];
}

export interface DomainInstallReport {
  dry_run: boolean;
  applied: boolean;
  domain: string;
  from_version?: number;
  to_version: number;
  entries: DomainInstallEntry[];
  errors: ImportReport["errors"];
  /** Paquets requis non installés : installés d'abord, dans la même transaction. */
  required?: DomainInstallReport[];
  /** Autres paquets installés qui ne se fusionnent plus après celui-ci (audit Q-047). */
  not_refreshed?: DomainInstallReport[];
}

/** Connecteur de sources externes (GET /external/connectors). */
export interface ConnectorInfo {
  id: string;
  /** Paquet de domaine qui porte les types écrits par le connecteur. */
  domain: string;
  /** Les éditions se listent depuis une œuvre (`editions?work=`). */
  editions_by_work: boolean;
  /** Code de recherche d'une édition : `editions?isbn=` ou `editions?barcode=`. */
  edition_code: "isbn" | "barcode";
}

// ---------- Textes légaux (Phase 8, lot 1 : docs/decisions.md § 11) ----------
export type LegalKind = "legal_notice" | "terms" | "privacy" | "sources";

/** Une version publiée : Markdown par langue de l'interface (au moins une). */
export interface LegalDocument {
  kind: LegalKind;
  version: number;
  body: Record<string, string>;
  /** Conditions seulement : cette version demande une nouvelle acceptation. */
  requires_acceptance: boolean;
  published_at: string;
}

export interface LegalDocumentCreate {
  body: Record<string, string>;
  requires_acceptance?: boolean;
}

/** Un logiciel embarqué dans le front et sa licence (`/third-party-licenses.json`, produit à la construction). */
export interface ThirdPartyLicense {
  name: string;
  version: string;
  license: string;
  homepage?: string;
}

// ---------- Signalements de contenus illicites par toute personne (Phase 8, lot 4) ----------
/** Défi anti-robot : trouver `number` < `max` tel que SHA-256(`salt` + `number`) = `hash`. */
export interface PowChallenge {
  salt: string;
  hash: string;
  max: number;
  expires: number;
  signature: string;
}

export type PowSolution = Omit<PowChallenge, "max"> & { number: number };

export type NoticeCategory =
  | "hate"
  | "harassment"
  | "defamation"
  | "child_abuse"
  | "terrorism"
  | "intellectual_property"
  | "privacy"
  | "other";

export interface NoticeCreate {
  url: string;
  category: NoticeCategory;
  explanation: string;
  name: string;
  email: string;
  good_faith: boolean;
  challenge: PowSolution;
}

export type NoticeState = "open" | "actioned" | "dismissed";

export interface NoticeStatus {
  category: NoticeCategory;
  status: NoticeState;
  decision?: string;
  created_at: string;
  decided_at?: string;
}

export interface Notice {
  id: string;
  url: string;
  category: NoticeCategory;
  explanation: string;
  name?: string;
  email?: string;
  status: NoticeState;
  decision?: string;
  decided_at?: string;
  created_at: string;
}

export interface NoticeDecision {
  status: "actioned" | "dismissed";
  decision: string;
}

// ---------- Exposé des motifs et contestation d'un masquage (Phase 8, lot 4b) ----------
/** Fondement d'un masquage : une règle des conditions d'utilisation, ou un contenu illicite. */
export type ModerationGround = "terms" | "illegal";
export type ModeratedKind = "review" | "comment" | "article" | "profile";

export interface Appeal {
  id: string;
  target_kind: ModeratedKind;
  target_id: string;
  message: string;
  status: "open" | "upheld" | "overturned";
  decision?: string;
  decided_at?: string;
  created_at: string;
  /** Pour la modération seulement : auteur et masquage contesté (avec son modérateur). */
  author?: { username: string; display_name?: string };
  hide?: ModerationLogEntry;
}

export interface AppealDecision {
  outcome: "upheld" | "overturned";
  decision: string;
}

/** Exposé des motifs du dernier masquage d'un contenu, tel que son auteur le lit (DSA art. 17). */
export interface ModerationDecision {
  target_kind: ModeratedKind;
  target_id: string;
  item_id?: string;
  hidden: boolean;
  reason: string;
  ground?: ModerationGround;
  excerpt: string;
  decided_at: string;
  appeal?: Appeal;
}
