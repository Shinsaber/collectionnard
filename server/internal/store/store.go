// Package store is the persistence layer: the Store interface (store.go) and its
// PostgreSQL implementation on pgx (one file per domain). It returns ErrNotFound and
// ErrConflict, never HTTP; every catalogue write opens its transaction with begin so
// that the history triggers know the actor.
package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/itemquery"
	"github.com/shinsaber/colec/internal/model"
)

var (
	ErrNotFound = errors.New("not found")
	ErrConflict = errors.New("conflict")
)

// ItemFilters are the criteria of ListItems. Attrs and SortAttr come from the
// itemquery package, already validated against the schema of ItemTypeID.
type ItemFilters struct {
	ItemTypeID *uuid.UUID
	Search     string // full text (prefix terms, accent- and case-insensitive)
	Tag        string
	Sort       string // created_at | updated_at | relevance, optional "-" prefix
	SortAttr   *itemquery.Sort
	Attrs      []itemquery.Filter
	// RelatedTo keeps the items linked to this item, in either direction,
	// optionally through RelationTypeID only.
	RelatedTo      *uuid.UUID
	RelationTypeID *uuid.UUID
	// Listed leaves out the types marked `x-unlisted` (seasons, volumes…).
	Listed bool
}

// CollectionItemFilters searches the lots of a collection (P7-1): the item part
// is the catalogue search (type, text, attributes, attribute sort); Sort also
// accepts quantity.
type CollectionItemFilters struct {
	ItemFilters
	Multiple bool      // lots of more than one copy only
	Group    *LotGroup // one group of the collection (version 1.0, lot 6)
}

// Store defines all data operations.
type Store interface {
	// Health
	Ping(ctx context.Context) error

	// User
	GetUserByUsername(ctx context.Context, username string) (*model.User, string, error)
	GetUserByID(ctx context.Context, id uuid.UUID) (*model.User, error)
	GetUserPasswordHash(ctx context.Context, id uuid.UUID) (string, error)

	// Accounts, invitations, password resets (P4-0, docs/decisions.md § 5)
	ListUsers(ctx context.Context, pg model.Pagination) ([]model.User, int, error)
	UpdateUser(ctx context.Context, id uuid.UUID, in model.UserUpdate) (*model.User, error)
	UpdateProfile(ctx context.Context, id uuid.UUID, in model.ProfileUpdate) (*model.User, error)
	SetOfflineCopy(ctx context.Context, id uuid.UUID, enabled bool) error
	// SetPassword and ResetPassword also refuse the access tokens issued before (sessions_valid_after, audit S-022).
	SetPassword(ctx context.Context, id uuid.UUID, passwordHash string) error
	// SessionState: what Authenticate reads of an account at each request (audits S-022 and S-026).
	SessionState(ctx context.Context, userID uuid.UUID) (*model.SessionState, error)
	CreateInvitation(ctx context.Context, tokenHash string, createdBy uuid.UUID, role, note string, expiresAt time.Time) (*model.Invitation, error)
	GetInvitation(ctx context.Context, id uuid.UUID) (*model.Invitation, error)
	ListInvitations(ctx context.Context, createdBy *uuid.UUID) ([]model.Invitation, error)
	DeleteInvitation(ctx context.Context, id uuid.UUID) error
	CheckInvitation(ctx context.Context, tokenHash string) (time.Time, error)
	RegisterWithInvitation(ctx context.Context, tokenHash, username, email, passwordHash string, termsVersion *int, offlineCopy bool) (*model.User, error)
	CreatePasswordReset(ctx context.Context, userID uuid.UUID, tokenHash string, createdBy uuid.UUID, expiresAt time.Time) error
	// ResetPassword returns the account of the link (audit C-026: its trace).
	ResetPassword(ctx context.Context, tokenHash, passwordHash string) (uuid.UUID, error)

	// Rights of a member on their data (Phase 8, lot 2)
	// ChangeEmail returns the account and the address it replaced (audit C-026: the trace keeps it).
	ChangeEmail(ctx context.Context, id uuid.UUID, email string) (*model.User, string, error)
	ExportAccount(ctx context.Context, id uuid.UUID, out AccountWriter) error
	DeleteAccount(ctx context.Context, id uuid.UUID, erase, byAdmin bool) error
	// Username of a deleted account, reserved a year (audit S-023): freed by an admin.
	ReleaseUsername(ctx context.Context, username string) error

	// Notices of illegal content from anyone (Phase 8, lot 4)
	CreateNotice(ctx context.Context, in model.NoticeCreate, tokenHash string) error
	NoticeStatusByToken(ctx context.Context, tokenHash string) (*model.NoticeStatus, error)
	ListNotices(ctx context.Context, status string, pg model.Pagination) ([]model.Notice, int, error)
	CountOpenNotices(ctx context.Context) (int, error)
	DecideNotice(ctx context.Context, id, by uuid.UUID, in model.NoticeDecision) (*model.Notice, error)

	// Statement of reasons and appeals of a hide (Phase 8, lot 4b)
	ModerationDecisionOf(ctx context.Context, kind string, targetID, authorID uuid.UUID) (*model.ModerationDecision, error)
	CreateAppeal(ctx context.Context, kind string, targetID, authorID uuid.UUID, message string) (*model.Appeal, error)
	GetAppeal(ctx context.Context, id uuid.UUID) (*model.Appeal, error)
	ListAppeals(ctx context.Context, status string, pg model.Pagination) ([]model.Appeal, int, error)
	CountOpenAppeals(ctx context.Context) (int, error)
	DecideAppeal(ctx context.Context, id, moderatorID uuid.UUID, in model.AppealDecision) (*model.Appeal, error)
	HiddenProfile(ctx context.Context, userID uuid.UUID) (*model.HiddenProfile, error)

	// Retention (Phase 8, lot 3)
	RecordTrace(ctx context.Context, tr model.Trace) error
	PurgeExpired(ctx context.Context, now time.Time) (map[string]int64, error)

	// Legal documents and acceptance of the terms (Phase 8, lot 1)
	GetLegalDocument(ctx context.Context, kind string, version int) (*model.LegalDocument, error)
	PublishLegalDocument(ctx context.Context, kind string, in model.LegalDocumentCreate, by uuid.UUID) (*model.LegalDocument, error)
	TermsStatus(ctx context.Context) (model.TermsStatus, error)
	PendingTermsVersion(ctx context.Context, userID uuid.UUID) (*int, error)
	AcceptTerms(ctx context.Context, userID uuid.UUID, version int) error

	// RefreshToken (hash SHA-256 du token, jamais le token brut)
	CreateRefreshToken(ctx context.Context, userID uuid.UUID, tokenHash string, expiresAt time.Time) error
	RotateRefreshToken(ctx context.Context, tokenHash, newHash string, expiresAt time.Time) (*model.User, error)
	DeleteRefreshToken(ctx context.Context, tokenHash string) error
	DeleteExpiredRefreshTokens(ctx context.Context) (int64, error)

	// ItemType
	ListItemTypes(ctx context.Context, pg model.Pagination) ([]model.ItemType, int, error)
	GetItemType(ctx context.Context, id uuid.UUID) (*model.ItemType, error)
	CreateItemType(ctx context.Context, in model.ItemTypeCreate) (*model.ItemType, error)
	UpdateItemType(ctx context.Context, id uuid.UUID, in model.ItemTypeUpdate) (*model.ItemType, error)
	DeleteItemType(ctx context.Context, id uuid.UUID) error

	// RelationType
	ListRelationTypes(ctx context.Context, pg model.Pagination, sourceTypeID, targetTypeID *uuid.UUID) ([]model.RelationType, int, error)
	GetRelationType(ctx context.Context, id uuid.UUID) (*model.RelationType, error)
	CreateRelationType(ctx context.Context, in model.RelationTypeCreate) (*model.RelationType, error)
	UpdateRelationType(ctx context.Context, id uuid.UUID, in model.RelationTypeUpdate) (*model.RelationType, error)
	DeleteRelationType(ctx context.Context, id uuid.UUID) error

	// CollectionType
	ListCollectionTypes(ctx context.Context, pg model.Pagination) ([]model.CollectionType, int, error)
	GetCollectionType(ctx context.Context, id uuid.UUID) (*model.CollectionType, error)
	CreateCollectionType(ctx context.Context, in model.CollectionTypeCreate) (*model.CollectionType, error)
	UpdateCollectionType(ctx context.Context, id uuid.UUID, in model.CollectionTypeUpdate) (*model.CollectionType, error)
	DeleteCollectionType(ctx context.Context, id uuid.UUID) error

	// ReviewTypes
	ListReviewTypes(ctx context.Context, pg model.Pagination) ([]model.ReviewType, int, error)
	GetReviewType(ctx context.Context, id uuid.UUID) (*model.ReviewType, error)
	CreateReviewType(ctx context.Context, in model.ReviewTypeCreate) (*model.ReviewType, error)
	UpdateReviewType(ctx context.Context, id uuid.UUID, in model.ReviewTypeUpdate) (*model.ReviewType, error)
	DeleteReviewType(ctx context.Context, id uuid.UUID) error

	// Reviews (I-0)
	GetItemReviewType(ctx context.Context, itemID uuid.UUID) (*model.ReviewType, error)
	ListReviewContextItems(ctx context.Context, reviewTypeID, itemID uuid.UUID) ([]model.Item, error)
	IsReviewContext(ctx context.Context, reviewTypeID, itemID, contextID uuid.UUID) (bool, error)
	ListItemReviews(ctx context.Context, itemID uuid.UUID, p model.ReviewListParams, pg model.Pagination) ([]model.Review, int, error)
	GetReviewStats(ctx context.Context, itemID, viewer uuid.UUID, levels []string) (*model.ReviewStats, error)
	GetMyReview(ctx context.Context, itemID, userID uuid.UUID) (*model.Review, error)
	PutReview(ctx context.Context, itemID, userID uuid.UUID, in model.ReviewWrite) (*model.Review, error)
	DeleteReview(ctx context.Context, itemID, userID uuid.UUID) (uuid.UUID, error)
	ListUserReviews(ctx context.Context, userID uuid.UUID, levels []string, pg model.Pagination) ([]model.Review, int, error)

	// Moderation and reactions (I-1)
	GetReview(ctx context.Context, id uuid.UUID) (*model.Review, error)
	CreateReport(ctx context.Context, reporterID uuid.UUID, in model.ReportCreate) (*model.Report, error)
	CountModerationQueue(ctx context.Context) (int, error)
	ListModerationQueue(ctx context.Context, pg model.Pagination) ([]model.ModerationItem, int, error)
	ModerationRecap(ctx context.Context, userID uuid.UUID) (*model.ModerationRecap, error)
	Moderate(ctx context.Context, kind string, targetID, moderatorID uuid.UUID, action, reason, ground string) (*model.ModerationResult, error)

	// Comments (I-2)
	ListComments(ctx context.Context, kind string, targetID, viewer uuid.UUID, pg model.Pagination) ([]model.Comment, int, error)
	GetComment(ctx context.Context, id uuid.UUID) (*model.Comment, error)
	CreateComment(ctx context.Context, kind string, targetID, authorID uuid.UUID, body string) (*model.Comment, error)
	UpdateComment(ctx context.Context, id, authorID uuid.UUID, body string) (*model.Comment, error)
	DeleteComment(ctx context.Context, id, authorID uuid.UUID) error
	CommentParticipants(ctx context.Context, kind string, targetID uuid.UUID) ([]uuid.UUID, error)
	SetReviewCommentsClosed(ctx context.Context, reviewID, userID uuid.UUID, closed bool) error

	// Articles (I-3)
	ListItemArticles(ctx context.Context, itemID, viewer uuid.UUID, pg model.Pagination) ([]model.Article, int, error)
	GetArticle(ctx context.Context, id uuid.UUID) (*model.Article, error)
	CreateArticle(ctx context.Context, itemID, authorID uuid.UUID, in model.ArticleWrite, status string) (*model.Article, error)
	UpdateArticle(ctx context.Context, id, authorID uuid.UUID, in model.ArticleWrite, status string) (*model.Article, error)
	DeleteArticle(ctx context.Context, id, authorID uuid.UUID) error
	CountPendingArticles(ctx context.Context) (int, error)
	ListPendingArticles(ctx context.Context, pg model.Pagination) ([]model.Article, int, error)
	ReviewArticle(ctx context.Context, id, moderatorID uuid.UUID, publish bool, reason string) (*model.Article, error)
	SetArticleCommentsClosed(ctx context.Context, id, userID uuid.UUID, closed bool) error

	// Recommendations and blocks (I-4)
	CreateRecommendation(ctx context.Context, senderID, recipientID, itemID uuid.UUID, message string) (*model.Recommendation, error)
	GetRecommendation(ctx context.Context, id, recipientID uuid.UUID) (*model.Recommendation, error)
	ListRecommendations(ctx context.Context, recipientID uuid.UUID, pg model.Pagination) ([]model.Recommendation, int, int, error)
	MarkRecommendationsRead(ctx context.Context, recipientID uuid.UUID, ids []uuid.UUID) error
	DeleteRecommendation(ctx context.Context, id, recipientID uuid.UUID) error
	BlockUser(ctx context.Context, blockerID, blockedID uuid.UUID) (*model.Block, error)
	ListBlocks(ctx context.Context, blockerID uuid.UUID, pg model.Pagination) ([]model.Block, int, error)
	DeleteBlock(ctx context.Context, blockerID, id uuid.UUID) error
	BlockedBy(ctx context.Context, blockerID uuid.UUID) ([]uuid.UUID, error)
	Blockers(ctx context.Context, blockedID uuid.UUID, users []uuid.UUID) ([]uuid.UUID, error)
	IsBlocked(ctx context.Context, blockerID, blockedID uuid.UUID) (bool, error)

	// Friends (P7-2)
	FriendIDs(ctx context.Context, userID uuid.UUID) ([]uuid.UUID, error)
	ListFriendships(ctx context.Context, userID uuid.UUID, status string, pg model.Pagination) ([]model.Friendship, int, error)
	RequestFriend(ctx context.Context, from, to uuid.UUID) (*model.Friendship, error)
	GetFriendRequest(ctx context.Context, userID, id uuid.UUID) (*model.Friendship, error)
	AcceptFriendRequest(ctx context.Context, userID, id uuid.UUID) (*model.Friendship, error)
	DeleteFriendship(ctx context.Context, userID, id uuid.UUID) error
	CreateFriendLink(ctx context.Context, userID uuid.UUID, tokenHash string, expiresAt time.Time) (*model.FriendLink, error)
	ListFriendLinks(ctx context.Context, userID uuid.UUID) ([]model.FriendLink, error)
	DeleteFriendLink(ctx context.Context, userID, id uuid.UUID) error
	GetFriendLink(ctx context.Context, tokenHash string) (*model.FriendLink, error)
	UseFriendLink(ctx context.Context, tokenHash string, userID uuid.UUID) (*model.Friendship, error)

	// Loans (P7-3)
	GetCollectionLot(ctx context.Context, collectionID, lotID uuid.UUID) (*model.CollectionItem, error)
	CreateLoan(ctx context.Context, lotID uuid.UUID, in model.LoanInput) (*model.Loan, error)
	GetLoan(ctx context.Context, id uuid.UUID) (*model.Loan, error)
	UpdateLoan(ctx context.Context, id uuid.UUID, in model.LoanInput) (*model.Loan, error)
	DeleteLoan(ctx context.Context, id uuid.UUID) error
	ListLotLoans(ctx context.Context, lotID uuid.UUID, pg model.Pagination) ([]model.Loan, int, error)
	ActiveLoans(ctx context.Context, lotIDs []uuid.UUID) (map[uuid.UUID][]model.Loan, error)
	ListLoans(ctx context.Context, ownerID uuid.UUID, status string, pg model.Pagination) ([]model.Loan, int, error)
	ListBorrowings(ctx context.Context, borrowerID uuid.UUID, status string, pg model.Pagination) ([]model.Loan, int, error)
	OverdueLoans(ctx context.Context, limit int) ([]model.Loan, error)
	MarkLoansReminded(ctx context.Context, ids []uuid.UUID) error

	// Gift reservations (P7-4): never read for the owner of the list
	CreateReservation(ctx context.Context, lotID, giverID uuid.UUID, quantity int, expiresAt, note string) (*model.GiftReservation, error)
	GetReservation(ctx context.Context, id uuid.UUID) (*model.GiftReservation, error)
	UpdateReservation(ctx context.Context, id uuid.UUID, in model.ReservationUpdate) (*model.GiftReservation, error)
	DeleteReservation(ctx context.Context, id uuid.UUID) error
	LotReservations(ctx context.Context, lotIDs []uuid.UUID) (map[uuid.UUID][]model.GiftReservation, error)
	ListGifts(ctx context.Context, giverID uuid.UUID, status string, pg model.Pagination) ([]model.GiftReservation, int, error)
	LeftReservations(ctx context.Context, limit int) ([]model.GiftReservation, error)
	MarkReservationsNotified(ctx context.Context, ids []uuid.UUID) error
	ExpiringReservations(ctx context.Context, limit int) ([]model.GiftReservation, error)
	MarkReservationsExpiryReminded(ctx context.Context, ids []uuid.UUID) error
	HandOverReservation(ctx context.Context, id uuid.UUID) (*model.GiftReservation, error)
	GivenGifts(ctx context.Context, lotIDs []uuid.UUID) (map[uuid.UUID][]model.GiftReservation, error)
	ReceiveGift(ctx context.Context, id uuid.UUID, into *uuid.UUID, attrs json.RawMessage) (*model.GiftReservation, error)
	DeclineGift(ctx context.Context, id uuid.UUID) error
	ListReceivedGifts(ctx context.Context, ownerID uuid.UUID, status string, pg model.Pagination) ([]model.GiftReservation, int, error)

	ListModerationLog(ctx context.Context, pg model.Pagination) ([]model.ModerationLogEntry, int, error)
	ModerationHistory(ctx context.Context, userID uuid.UUID) (*model.ModerationHistory, error)
	SetReaction(ctx context.Context, reviewID, userID uuid.UUID, kind string, on bool) error
	ReactionsOf(ctx context.Context, reviewIDs []uuid.UUID, viewer uuid.UUID) (map[uuid.UUID]map[string]int, map[uuid.UUID][]string, error)

	// Item
	ListItems(ctx context.Context, pg model.Pagination, f ItemFilters) ([]model.Item, int, error)
	GetItem(ctx context.Context, id uuid.UUID) (*model.Item, error)
	CreateItem(ctx context.Context, in model.ItemCreate) (*model.Item, error)
	UpdateItem(ctx context.Context, id uuid.UUID, in model.ItemUpdate) (*model.Item, error)
	DeleteItem(ctx context.Context, id uuid.UUID) error
	MergeItems(ctx context.Context, keptID uuid.UUID, in model.ItemMerge, check func(schema, attrs json.RawMessage) error) (*model.ItemMergeReport, error)
	MergedInto(ctx context.Context, id uuid.UUID) (uuid.UUID, error)

	// Relation
	ListItemRelations(ctx context.Context, itemID uuid.UUID, relationTypeID *uuid.UUID) ([]model.ItemRelation, error)
	// ListItemRelationsPage: one page of the relations of an item (GET /items/{id}/relations), with their total.
	ListItemRelationsPage(ctx context.Context, itemID uuid.UUID, relationTypeID *uuid.UUID, pg model.Pagination) ([]model.ItemRelation, int, error)
	// ListPartOfPage: one page of the membership of an item, its incoming composition relations (part_of=true).
	ListPartOfPage(ctx context.Context, itemID uuid.UUID, pg model.Pagination) ([]model.ItemRelation, int, error)
	GetRelation(ctx context.Context, id uuid.UUID) (*model.ItemRelation, error)
	CreateRelation(ctx context.Context, in model.ItemRelationCreate) (*model.ItemRelation, error)
	UpdateRelation(ctx context.Context, id uuid.UUID, in model.ItemRelationUpdate) (*model.ItemRelation, error)
	DeleteRelation(ctx context.Context, id uuid.UUID) error

	// Graph
	GetItemGraph(ctx context.Context, itemID uuid.UUID, maxDepth, maxNodes int, relationTypeIDs []uuid.UUID) (*model.GraphResponse, error)

	// Collection
	ListCollections(ctx context.Context, userID uuid.UUID, pg model.Pagination, collectionTypeID *uuid.UUID) ([]model.Collection, int, error)
	GetCollection(ctx context.Context, id uuid.UUID) (*model.Collection, error)
	CreateCollection(ctx context.Context, userID uuid.UUID, in model.CollectionCreate) (*model.Collection, error)
	UpdateCollection(ctx context.Context, id uuid.UUID, in model.CollectionUpdate) (*model.Collection, error)
	DeleteCollection(ctx context.Context, id uuid.UUID) error

	// CollectionItem
	// Grouping by parent (version 1.0, lot 6, store/collection_groups.go).
	ListCollectionGroupings(ctx context.Context, collectionID uuid.UUID) ([]model.ItemType, error)
	ListCollectionGroups(ctx context.Context, collectionID, parentType uuid.UUID, f CollectionItemFilters) ([]model.CollectionGroup, int, error)
	ListCollectionItems(ctx context.Context, collectionID uuid.UUID, pg model.Pagination, f CollectionItemFilters) ([]model.CollectionItem, int, error)
	AddCollectionItem(ctx context.Context, collectionID uuid.UUID, in model.CollectionItemAdd) (*model.CollectionItem, error)
	UpdateCollectionItem(ctx context.Context, collectionID, lotID uuid.UUID, in model.CollectionItemUpdate) (*model.CollectionItem, error)
	RemoveCollectionItem(ctx context.Context, collectionID, lotID uuid.UUID) error
	// Batch actions, all or nothing (collection_batch.go).
	AddCollectionItems(ctx context.Context, collectionID uuid.UUID, in model.CollectionItemsAdd, accepted []uuid.UUID) (int, error)
	UpdateCollectionLots(ctx context.Context, collectionID uuid.UUID, in model.CollectionLotsUpdate, check func(attrs json.RawMessage) error) (int, error)
	MoveCollectionLots(ctx context.Context, collectionID uuid.UUID, lotIDs []uuid.UUID, to LotDestination) (int, error)
	RemoveCollectionLots(ctx context.Context, collectionID uuid.UUID, lotIDs []uuid.UUID) (int, error)
	ListItemsCollections(ctx context.Context, userID uuid.UUID, itemIDs []uuid.UUID) ([]model.RelatedItemCollections, error)
	SplitCollectionLot(ctx context.Context, collectionID, lotID uuid.UUID, quantity int, attrs json.RawMessage) (*model.CollectionItem, error)
	MergeCollectionLots(ctx context.Context, collectionID, lotID, into uuid.UUID, galleries []string) (*model.CollectionItem, error)

	// Item collection membership
	ListItemCollections(ctx context.Context, userID, itemID uuid.UUID) ([]model.ItemCollectionMembership, error)
	// ListRelatedItemCollections: items linked to itemID (either direction) that are in
	// collections of userID, with those collections.
	ListRelatedItemCollections(ctx context.Context, userID, itemID uuid.UUID) ([]model.RelatedItemCollections, error)
	// GetOfflineSnapshot: the user's collections, items and entries plus every meta-type
	// (offline copy of the mobile app).
	GetOfflineSnapshot(ctx context.Context, userID uuid.UUID) (*model.OfflineSnapshot, error)

	// Domain packages (P3-0): state on the instance, install / update by merge.
	ListDomains(ctx context.Context) ([]model.DomainInfo, error)
	InstallDomain(ctx context.Context, pkg *model.DomainPackage, dryRun bool) (*model.DomainInstallReport, error)
	RefreshInstalledDomains(ctx context.Context, except string) ([]*model.DomainInstallReport, error)

	// Tag
	ListTags(ctx context.Context, search string) ([]model.Tag, error)

	// Stats
	GetStats(ctx context.Context) (*model.Stats, error)
	GetCollectionStats(ctx context.Context, collectionID uuid.UUID, hidden []string) (*model.CollectionStats, error)

	// Visibilité et partage (P4-2)
	ListVisibleCollections(ctx context.Context, ownerID uuid.UUID, levels []string) ([]model.Collection, error)
	CreateShareLink(ctx context.Context, collectionID uuid.UUID, tokenHash string) (*model.ShareLink, error)
	ListShareLinks(ctx context.Context, collectionID uuid.UUID) ([]model.ShareLink, error)
	RevokeShareLink(ctx context.Context, collectionID, linkID uuid.UUID) error
	GetSharedCollectionID(ctx context.Context, tokenHash string) (uuid.UUID, error)
	ListMembers(ctx context.Context, pg model.Pagination) ([]model.User, int, error)

	// Historique du catalogue (P4-3a)
	GetItemHistory(ctx context.Context, itemID uuid.UUID) (*model.ItemHistory, error)
	GetItemVersion(ctx context.Context, itemID uuid.UUID, version int) (json.RawMessage, error)

	// Propositions et modération (P4-3b)
	CreateProposal(ctx context.Context, authorID uuid.UUID, in model.ProposalInput) (*model.Proposal, error)
	GetProposal(ctx context.Context, id uuid.UUID) (*model.Proposal, error)
	ListProposals(ctx context.Context, f model.ProposalFilter, pg model.Pagination) ([]model.Proposal, int, error)
	UpdateProposal(ctx context.Context, id uuid.UUID, in model.ProposalInput) (*model.Proposal, error)
	SubmitProposal(ctx context.Context, id uuid.UUID, base *model.ProposalBase) (*model.Proposal, error)
	WithdrawProposal(ctx context.Context, id uuid.UUID) (*model.Proposal, error)
	ReviewProposal(ctx context.Context, id uuid.UUID, status string, reviewerID uuid.UUID, comment string) (*model.Proposal, error)
	AcceptCatalogProposal(ctx context.Context, id, reviewerID uuid.UUID, payload *model.CatalogExport, seen *model.ProposalBase, comment string) (*model.ImportReport, error)
	ProposalQuotaUsage(ctx context.Context, authorID uuid.UUID) (waiting, accepted, today int, err error)
	CountProposalsToReview(ctx context.Context, reviewerID uuid.UUID) (int, error)
	EntitySnapshot(ctx context.Context, itemIDs, relationIDs []uuid.UUID) (*model.ProposalBase, error)
	// ItemRefs names the given items that exist, in the language lang.
	ItemRefs(ctx context.Context, ids []uuid.UUID, lang string) ([]model.ProposalItemRef, error)
	ListProposalComments(ctx context.Context, proposalID uuid.UUID, pg model.Pagination) ([]model.ProposalComment, int, error)
	ProposalCommenters(ctx context.Context, proposalID uuid.UUID) ([]uuid.UUID, error)
	CreateProposalComment(ctx context.Context, proposalID, authorID uuid.UUID, body string) (*model.ProposalComment, error)

	// Notifications (P4-3c)
	CreateNotifications(ctx context.Context, userIDs []uuid.UUID, kind string, payload any) error
	ListNotifications(ctx context.Context, userID uuid.UUID, pg model.Pagination) ([]model.Notification, int, int, error)
	MarkNotificationsRead(ctx context.Context, userID uuid.UUID, ids []uuid.UUID) error
	GetUserStats(ctx context.Context, userID uuid.UUID) (*model.MeStats, error)

	// Import / export (catalogue only: meta-types, items, relations, tags)
	ExportCatalog(ctx context.Context) (*model.CatalogExport, error)
	// ImportCatalog upserts the catalogue by id in one transaction, rolled back on
	// any validation error or when dryRun is set. A returned error is an
	// infrastructure failure; validation problems are in the report.
	ImportCatalog(ctx context.Context, cat *model.CatalogExport, dryRun bool) (*model.ImportReport, error)
	// ImportCollection restores a collection export into the account of userID
	// (same contract as ImportCatalog: validation errors are in the report).
	ImportCollection(ctx context.Context, userID uuid.UUID, exp *model.CollectionExport, dryRun bool) (*model.ImportReport, error)

	// External sources (matching of the items proposed by a connector)
	FindItemsByAttribute(ctx context.Context, itemTypeID uuid.UUID, path, values []string, fold bool) ([]model.Item, error)
	ListRelationsBetween(ctx context.Context, ids []uuid.UUID) ([]model.ItemRelation, error)

	// Uploads: file names (without path) referenced by any attribute (items,
	// relations, collection items), for the purge of unused images.
	ReferencedUploads(ctx context.Context) ([]string, error)
	// Cumulated quota of the images an account stores (Phase 8, lot 5)
	RecordUpload(ctx context.Context, userID uuid.UUID, name string, size, limit int64) (bool, error)
	UploadUsage(ctx context.Context, userID uuid.UUID) (int64, error)
	ForgetUploads(ctx context.Context, names []string) error
}
