// Package handler holds the HTTP handlers of the API (one file per domain) and the
// router that mounts every route with its middleware group (Router, handler.go):
// public, optional authentication, authenticated, admin or moderator, admin or
// contributor, admin.
// Handlers talk to the database only through store.Store and answer with
// respondJSON / respondError (stable error codes, api/openapi.yaml).
package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
	"github.com/shinsaber/colec/config"
	"github.com/shinsaber/colec/internal/external"
	"github.com/shinsaber/colec/internal/external/connectors"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/pow"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/validator"
)

type Handler struct {
	Store  store.Store
	Auth   *middleware.Auth
	Config *config.Config
	// Connectors to the external sources, one per kind of collection (/external/{id}/…).
	Connectors []external.Connector

	uploads uploadQuota // hourly quota of POST /uploads per account (upload_quota.go)
	files   uploadFiles // placement of the uploaded files (upload_files.go, audit Q-030)
	thumbs  thumbGate   // decodings of thumbnails in flight (thumbnail.go)
	rates   hourlyLimit // hourly limits of the writes per account (rate.go)
	// What an account runs at once (gate.go): requests to the external sources, imports of a collection.
	externals accountGate
	imports   accountGate
	notices   *pow.Issuer // proof of work of the public notices (notice.go)
	// Notices accepted per address and per day (audit S-024, notice.go).
	noticesDaily *middleware.RateLimiter
	// Attempts of POST /auth/login per username, whatever the address (audit S-016, auth.go).
	loginNames *middleware.RateLimiter
}

func New(s store.Store, auth *middleware.Auth, cfg *config.Config) *Handler {
	fetch := external.NewClient(cfg.ExternalUserAgent)
	h := &Handler{Store: s, Auth: auth, Config: cfg, notices: newNoticeIssuer(cfg.JWTSecret),
		externals: accountGate{max: externalAtOnce}, imports: accountGate{max: importsAtOnce},
		loginNames:   middleware.NewRateLimiter(cfg.LoginRateLimit, loginNameWindow),
		noticesDaily: middleware.NewRateLimiter(noticeDailyLimit, 24*time.Hour), Connectors: []external.Connector{
			connectors.New(s, fetch),
			connectors.NewNovels(s, fetch),
			connectors.NewMusic(s, fetch),
			connectors.NewFilms(s, fetch),
			connectors.NewSeries(s, fetch),
			connectors.NewGames(s, fetch),
		}}
	// The authentication reads the account at each request (audits S-022 and S-026).
	auth.UseSessions(h.sessionState)
	return h
}

// sessionState is what Authenticate reads of an account at each request
// (audits S-022 and S-026): an account the store does not know is no account.
func (h *Handler) sessionState(ctx context.Context, userID uuid.UUID) (*model.SessionState, error) {
	st, err := h.Store.SessionState(ctx, userID)
	if errors.Is(err, store.ErrNotFound) {
		return nil, middleware.ErrNoAccount
	}
	return st, err
}

// termsExempt are the writes a member with terms to accept still makes (audit
// S-026): accept them, or leave — delete the account, as the terms promise to
// whoever refuses them; the export is a read. Sign-out and refresh are outside
// the authenticated routes.
var termsExempt = map[string]bool{
	"POST /api/v1/me/terms": true,
	"DELETE /api/v1/me":     true,
}

// requireAcceptedTerms refuses with 403 terms_pending the writes of a member who
// has not accepted the last version of the terms that requires acceptance
// (audit S-026, decision of the maintainer of 2026-12-22): the terms say it
// "must be accepted to go on", and a tab left open or an installed application
// never goes back through the screen of the front. Reads stay open, admins
// included.
func requireAcceptedTerms(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if middleware.TermsPending(r.Context()) && !safeMethod(r.Method) && !termsExempt[r.Method+" "+r.URL.Path] {
			respondError(w, http.StatusForbidden, "terms_pending", "accept the new terms of use first")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// safeMethod tells a read (RFC 9110, § 9.2.1).
func safeMethod(method string) bool {
	return method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions
}

// Router builds the chi router with all routes.
func (h *Handler) Router() chi.Router {
	r := chi.NewRouter()

	// Global middlewares (must be before routes)
	r.Use(chimiddleware.RequestID)
	r.Use(middleware.RequestLogger)
	r.Use(chimiddleware.Recoverer)
	if h.Config.TrustedProxy {
		// Only behind nginx (TRUSTED_PROXY=true): otherwise X-Real-IP is client-controlled.
		r.Use(middleware.TrustedProxyRealIP)
	}

	// Public: liveness/readiness (compose healthcheck, monitoring)
	r.Get("/api/v1/healthz", h.Healthz)
	// Textes légaux (Phase 8) : lus par tous, sans jeton.
	r.Get("/api/v1/legal/{kind}", h.GetLegalDocument)

	// Public, rate-limited per IP (LOGIN_RATE_LIMIT per minute), with three separate
	// counters: the routes that take credentials or one-time tokens (credential
	// stuffing, token guessing), the reports of visitors, and the session routes every
	// device calls each ACCESS_TOKEN_TTL — so that refreshes never eat the login
	// budget, nor the reverse (audit S-002).
	// A route that opens a session requires the client header (audit S-015); the login counts its attempts by
	// username too (audit S-016, Login).
	credentialLimiter := middleware.NewRateLimiter(h.Config.LoginRateLimit, time.Minute)
	r.Group(func(r chi.Router) {
		r.Use(credentialLimiter.Handler)
		r.With(requireClient).Post("/api/v1/auth/login", h.Login)
		r.Get("/api/v1/auth/invitation", h.CheckInvitation)
		r.With(requireClient).Post("/api/v1/auth/register", h.Register)
		r.With(requireClient).Post("/api/v1/auth/reset-password", h.ResetPassword)
	})
	// Signalements de contenus illicites par toute personne (Phase 8) : publics, limités par IP comme la connexion,
	// une preuve de travail en plus pour l'envoi.
	noticeLimiter := middleware.NewRateLimiter(h.Config.LoginRateLimit, time.Minute)
	r.Group(func(r chi.Router) {
		r.Use(noticeLimiter.Handler)
		r.Get("/api/v1/notices/challenge", h.NoticeChallenge)
		r.Post("/api/v1/notices", h.CreateNotice)
		r.Get("/api/v1/notices/status", h.GetNoticeStatus)
	})
	// Every page loaded refreshes once, and a refresh token cannot be guessed: a wider budget than the credentials, so
	// that a browser reopening its tabs or a shared address stays signed in (audit S-036).
	sessionLimiter := middleware.NewRateLimiter(sessionRateFactor*h.Config.LoginRateLimit, time.Minute)
	r.Group(func(r chi.Router) {
		r.Use(sessionLimiter.Handler)
		r.Post("/api/v1/auth/refresh", h.Refresh)
		r.Post("/api/v1/auth/logout", h.Logout)
	})

	// Serve uploaded files (public — img tags can't send Authorization headers)
	uploadsPrefix := "/api/v1/uploads/"
	uploadsDir := http.Dir(h.Config.UploadDir)
	r.Get(uploadsPrefix+"*", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, uploadsPrefix)
		// Prevent directory traversal
		if strings.Contains(name, "..") || strings.Contains(name, "/") {
			http.NotFound(w, r)
			return
		}
		// Only serve files with allowed extensions
		if !servedImageExt(name) {
			http.NotFound(w, r)
			return
		}
		if width := r.URL.Query().Get("w"); width != "" {
			h.serveThumbnail(w, r, name, width)
			return
		}
		http.ServeFile(w, r, filepath.Join(string(uploadsDir), name)) //nolint:gosec // name sans "/" ni "..", extension en liste blanche (ci-dessus)
	})

	// Lectures publiques (P4-2) : authentification facultative, un jeton invalide répond 401.
	// Champs cachés d'une collection retirés pour tout lecteur (handler/sharing.go).
	r.Group(func(r chi.Router) {
		r.Use(h.Auth.OptionalAuthenticate)
		r.Get("/api/v1/public/users/{username}", h.GetPublicProfile)
		r.Get("/api/v1/public/users/{username}/collections", h.ListPublicCollections)
		r.Get("/api/v1/public/collections/{id}", h.GetPublicCollection)
		r.Get("/api/v1/public/collections/{id}/items", h.ListPublicCollectionItems)
		r.Get("/api/v1/public/collections/{id}/groups", h.ListPublicCollectionGroups)
		r.Get("/api/v1/public/collections/{id}/stats", h.GetPublicCollectionStats)
		r.Get("/api/v1/share", h.GetSharedCollection)
		r.Get("/api/v1/share/items", h.ListSharedCollectionItems)
		r.Get("/api/v1/share/groups", h.ListSharedCollectionGroups)
		r.Get("/api/v1/share/stats", h.GetSharedCollectionStats)
		r.Get("/api/v1/public/users/{username}/reviews", h.ListPublicReviews)
		r.Get("/api/v1/items/{id}/reviews", h.ListItemReviews)
		r.Get("/api/v1/items/{id}/reviews/summary", h.GetItemReviewSummary)
		r.Get("/api/v1/reviews/{id}/comments", h.ListReviewComments)
		r.Get("/api/v1/items/{id}/articles", h.ListItemArticles)
		r.Get("/api/v1/articles/{id}/comments", h.ListArticleComments)
	})

	// Authenticated
	r.Group(func(r chi.Router) {
		r.Use(h.Auth.Authenticate, withActor, requireAcceptedTerms)

		r.Get("/api/v1/auth/me", h.GetCurrentUser)
		r.Put("/api/v1/me/profile", h.UpdateProfile)
		r.Put("/api/v1/me/password", h.ChangePassword)
		r.Post("/api/v1/me/terms", h.AcceptTerms)
		r.Get("/api/v1/me/export", h.ExportAccount)
		r.Put("/api/v1/me/email", h.ChangeEmail)
		r.Delete("/api/v1/me", h.DeleteMyAccount)
		// Exposé des motifs d'un masquage et contestation par son auteur (Phase 8, lot 4b).
		r.Get("/api/v1/me/moderation/{kind}/{id}", h.GetModerationDecision)
		r.Post("/api/v1/me/moderation/{kind}/{id}/appeal", h.CreateAppeal)
		// Invitations : admins, ou membres si MEMBER_INVITES (contrôlé par le handler).
		r.Get("/api/v1/invitations", h.ListInvitations)
		r.Post("/api/v1/invitations", h.CreateInvitation)
		r.Delete("/api/v1/invitations/{id}", h.DeleteInvitation)
		r.Get("/api/v1/me/offline", h.GetOfflineSnapshot)
		r.Put("/api/v1/me/offline", h.SetOfflineCopy)
		// Envoi d'images : tout compte connecté (avatar du profil, images des propositions) ;
		// la purge supprime les envois que rien ne référence.
		r.Post("/api/v1/uploads", h.UploadFile)
		r.Get("/api/v1/me/stats", h.GetMyStats)
		r.Get("/api/v1/me/notifications", h.ListNotifications)
		r.Post("/api/v1/me/notifications/read", h.MarkNotificationsRead)
		r.Get("/api/v1/members", h.ListMembers)
		// Recommandations et blocages (I-4).
		r.Post("/api/v1/items/{id}/recommendations", h.CreateRecommendation)
		r.Get("/api/v1/me/recommendations", h.ListMyRecommendations)
		r.Post("/api/v1/me/recommendations/read", h.MarkRecommendationsRead)
		r.Delete("/api/v1/me/recommendations/{id}", h.DeleteMyRecommendation)
		r.Get("/api/v1/me/blocks", h.ListBlocks)
		r.Post("/api/v1/me/blocks", h.CreateBlock)
		r.Delete("/api/v1/me/blocks/{id}", h.DeleteBlock)
		// Amis (P7-2).
		r.Get("/api/v1/me/friends", h.ListFriends)
		r.Post("/api/v1/me/friends", h.RequestFriend)
		r.Delete("/api/v1/me/friends/{id}", h.DeleteFriendship)
		r.Get("/api/v1/me/friend-requests", h.ListFriendRequests)
		r.Post("/api/v1/me/friend-requests/{id}/accept", h.AcceptFriendRequest)
		r.Get("/api/v1/me/friend-links", h.ListFriendLinks)
		r.Post("/api/v1/me/friend-links", h.CreateFriendLink)
		r.Delete("/api/v1/me/friend-links/{id}", h.DeleteFriendLink)
		// Jeton dans l'en-tête X-Token ou dans le corps, jamais dans l'adresse : les journaux la gardent (audit S-010).
		r.Get("/api/v1/friend-links", h.GetFriendLink)
		r.Post("/api/v1/friend-links/accept", h.AcceptFriendLink)

		// Read endpoints (all authenticated users)
		r.Get("/api/v1/item-types", h.ListItemTypes)
		r.Get("/api/v1/item-types/{id}", h.GetItemType)
		r.Get("/api/v1/relation-types", h.ListRelationTypes)
		r.Get("/api/v1/relation-types/{id}", h.GetRelationType)
		r.Get("/api/v1/collection-types", h.ListCollectionTypes)
		r.Get("/api/v1/collection-types/{id}", h.GetCollectionType)
		r.Get("/api/v1/review-types", h.ListReviewTypes)
		r.Get("/api/v1/review-types/{id}", h.GetReviewType)
		r.Get("/api/v1/items", h.ListItems)
		r.Get("/api/v1/items/export", h.ExportItemsCSV)
		r.Get("/api/v1/items/{id}", h.GetItem)
		r.Get("/api/v1/items/{id}/relations", h.ListItemRelations)
		r.Get("/api/v1/items/{id}/graph", h.GetItemGraph)
		r.Get("/api/v1/items/{id}/collections", h.ListItemCollections)
		r.Get("/api/v1/items/{id}/relations/collections", h.ListRelatedItemCollections)
		r.Get("/api/v1/relations/{id}", h.GetRelation)
		r.Get("/api/v1/tags", h.ListTags)
		r.Get("/api/v1/stats", h.GetStats)

		// User collection endpoints
		r.Get("/api/v1/collections", h.ListCollections)
		r.Post("/api/v1/collections", h.CreateCollection)
		r.Post("/api/v1/collections/import", h.ImportCollection)
		r.Get("/api/v1/collections/{id}", h.GetCollection)
		r.Put("/api/v1/collections/{id}", h.UpdateCollection)
		r.Delete("/api/v1/collections/{id}", h.DeleteCollection)
		r.Get("/api/v1/collections/{id}/export", h.ExportCollection)
		r.Get("/api/v1/collections/{id}/stats", h.GetCollectionStats)
		r.Get("/api/v1/collections/{id}/share-links", h.ListShareLinks)
		r.Post("/api/v1/collections/{id}/share-links", h.CreateShareLink)
		r.Delete("/api/v1/collections/{id}/share-links/{linkId}", h.RevokeShareLink)
		r.Get("/api/v1/collections/{id}/items", h.ListCollectionItems)
		r.Get("/api/v1/collections/{id}/groups", h.ListCollectionGroups)
		r.Post("/api/v1/collections/{id}/items", h.AddItemToCollection)
		r.Post("/api/v1/collections/{id}/items/batch", h.AddItemsToCollection)
		r.Post("/api/v1/collections/{collectionId}/lots/batch/update", h.UpdateCollectionLots)
		r.Post("/api/v1/collections/{collectionId}/lots/batch/move", h.MoveCollectionLots)
		r.Post("/api/v1/collections/{collectionId}/lots/batch/remove", h.RemoveCollectionLots)
		r.Put("/api/v1/collections/{collectionId}/lots/{lotId}", h.UpdateCollectionItem)
		r.Delete("/api/v1/collections/{collectionId}/lots/{lotId}", h.RemoveItemFromCollection)
		r.Post("/api/v1/collections/{collectionId}/lots/{lotId}/split", h.SplitCollectionLot)
		r.Post("/api/v1/collections/{collectionId}/lots/{lotId}/merge", h.MergeCollectionLot)
		// Prêts (P7-3).
		r.Get("/api/v1/collections/{collectionId}/lots/{lotId}/loans", h.ListLotLoans)
		r.Post("/api/v1/collections/{collectionId}/lots/{lotId}/loans", h.CreateLoan)
		r.Put("/api/v1/loans/{id}", h.UpdateLoan)
		r.Delete("/api/v1/loans/{id}", h.DeleteLoan)
		r.Get("/api/v1/me/loans", h.ListMyLoans)
		r.Get("/api/v1/me/borrowings", h.ListMyBorrowings)
		// Cadeaux réservés (P7-4).
		r.Post("/api/v1/collections/{collectionId}/lots/{lotId}/reservations", h.CreateReservation)
		r.Put("/api/v1/reservations/{id}", h.UpdateReservation)
		r.Delete("/api/v1/reservations/{id}", h.DeleteReservation)
		r.Post("/api/v1/reservations/{id}/hand-over", h.HandOverReservation)
		r.Post("/api/v1/collections/{collectionId}/gifts/{id}/receive", h.ReceiveGift)
		r.Post("/api/v1/collections/{collectionId}/gifts/{id}/decline", h.DeclineGift)
		r.Get("/api/v1/me/gifts", h.ListMyGifts)
		r.Get("/api/v1/me/received-gifts", h.ListReceivedGifts)

		r.Get("/api/v1/items/{id}/history", h.GetItemHistory)

		// Avis (I-0) : celui du lecteur.
		r.Get("/api/v1/me/reviews", h.ListMyReviews)
		r.Get("/api/v1/items/{id}/reviews/mine", h.GetMyReview)
		r.Put("/api/v1/items/{id}/reviews/mine", h.PutMyReview)
		r.Delete("/api/v1/items/{id}/reviews/mine", h.DeleteMyReview)
		r.Put("/api/v1/reviews/{id}/reactions/{kind}", h.SetReaction)
		r.Delete("/api/v1/reviews/{id}/reactions/{kind}", h.SetReaction)
		r.Post("/api/v1/reports", h.CreateReport)
		r.Post("/api/v1/reviews/{id}/comments", h.CreateReviewComment)
		r.Post("/api/v1/reviews/{id}/comments/close", h.CloseReviewComments)
		r.Post("/api/v1/reviews/{id}/comments/open", h.OpenReviewComments)
		r.Put("/api/v1/comments/{id}", h.UpdateComment)
		r.Delete("/api/v1/comments/{id}", h.DeleteComment)
		r.Post("/api/v1/items/{id}/articles", h.CreateItemArticle)
		r.Put("/api/v1/articles/{id}", h.UpdateArticle)
		r.Delete("/api/v1/articles/{id}", h.DeleteArticle)
		r.Post("/api/v1/articles/{id}/comments", h.CreateArticleComment)
		r.Post("/api/v1/articles/{id}/comments/close", h.CloseArticleComments)
		r.Post("/api/v1/articles/{id}/comments/open", h.OpenArticleComments)

		// Modération des avis (I-1) : admins et modérateurs.
		r.Group(func(r chi.Router) {
			r.Use(h.Auth.RequireRole(model.RoleAdmin, model.RoleModerator))

			r.Get("/api/v1/moderation/count", h.CountModerationQueue)
			r.Get("/api/v1/moderation/queue", h.ListModerationQueue)
			r.Get("/api/v1/moderation/log", h.ListModerationLog)
			r.Get("/api/v1/moderation/notices", h.ListNotices)
			r.Post("/api/v1/moderation/notices/{id}/decide", h.DecideNotice)
			r.Get("/api/v1/moderation/appeals", h.ListAppeals)
			r.Post("/api/v1/moderation/appeals/{id}/decide", h.DecideAppeal)
			r.Get("/api/v1/moderation/users/{id}/history", h.GetModerationHistory)
			r.Post("/api/v1/moderation/reviews/{id}/hide", h.HideReview)
			r.Post("/api/v1/moderation/reviews/{id}/restore", h.RestoreReview)
			r.Post("/api/v1/moderation/reviews/{id}/dismiss", h.DismissReviewReports)
			r.Post("/api/v1/moderation/comments/{id}/hide", h.HideComment)
			r.Post("/api/v1/moderation/comments/{id}/restore", h.RestoreComment)
			r.Post("/api/v1/moderation/comments/{id}/dismiss", h.DismissCommentReports)
			r.Post("/api/v1/moderation/profiles/{id}/hide", h.HideProfile)
			r.Post("/api/v1/moderation/profiles/{id}/restore", h.RestoreProfile)
			r.Post("/api/v1/moderation/profiles/{id}/dismiss", h.DismissProfileReports)
			r.Get("/api/v1/moderation/articles", h.ListPendingArticles)
			r.Post("/api/v1/moderation/articles/{id}/publish", h.PublishArticle)
			r.Post("/api/v1/moderation/articles/{id}/reject", h.RejectArticle)
			r.Post("/api/v1/moderation/articles/{id}/hide", h.HideArticle)
			r.Post("/api/v1/moderation/articles/{id}/restore", h.RestoreArticle)
			r.Post("/api/v1/moderation/articles/{id}/dismiss", h.DismissArticleReports)
		})

		r.Post("/api/v1/items/duplicates", h.FindDuplicates)
		r.Post("/api/v1/items/collections", h.ListItemsCollections)

		// Sources externes (Wikidata, BnF, MusicBrainz, TVmaze) : recherche et aperçu pour tous ;
		// un membre en fait une proposition (P4-3b), un contributeur importe directement.
		r.Get("/api/v1/external/connectors", h.ListConnectors)
		r.Get("/api/v1/external/{connector}/works", h.SearchExternalWorks)
		r.Get("/api/v1/external/{connector}/editions", h.SearchExternalEditions)
		r.Post("/api/v1/external/{connector}/preview", h.PreviewExternal)
		r.Post("/api/v1/external/{connector}/propose", h.ProposeExternal)

		// Propositions (P4-3b) : membres ; modération (admins, contributeurs) contrôlée par le handler.
		r.Get("/api/v1/proposals", h.ListProposals)
		r.Post("/api/v1/proposals", h.CreateProposal)
		r.Get("/api/v1/proposals/review-count", h.CountProposalsToReview)
		r.Get("/api/v1/proposals/quota", h.GetProposalQuota)
		r.Get("/api/v1/proposals/{id}", h.GetProposal)
		r.Put("/api/v1/proposals/{id}", h.UpdateProposal)
		r.Post("/api/v1/proposals/{id}/submit", h.SubmitProposal)
		r.Post("/api/v1/proposals/{id}/withdraw", h.WithdrawProposal)
		r.Get("/api/v1/proposals/{id}/conflicts", h.GetProposalConflicts)
		r.Post("/api/v1/proposals/{id}/accept", h.AcceptProposal)
		r.Post("/api/v1/proposals/{id}/reject", h.RejectProposal)
		r.Post("/api/v1/proposals/{id}/request-changes", h.RequestProposalChanges)
		r.Get("/api/v1/proposals/{id}/comments", h.ListProposalComments)
		r.Post("/api/v1/proposals/{id}/comments", h.CreateProposalComment)

		// Écriture du catalogue : admins et contributeurs (P4-3a), sans suppression d'item.
		r.Group(func(r chi.Router) {
			r.Use(h.Auth.RequireRole(model.RoleAdmin, model.RoleContributor))

			r.Post("/api/v1/items", h.CreateItem)
			r.Put("/api/v1/items/{id}", h.UpdateItem)
			r.Post("/api/v1/items/{id}/revert", h.RevertItem)

			r.Post("/api/v1/relations", h.CreateRelation)
			r.Put("/api/v1/relations/{id}", h.UpdateRelation)
			r.Delete("/api/v1/relations/{id}", h.DeleteRelation)

			// Sources externes : import direct (les membres proposent, ci-dessus).
			r.Post("/api/v1/external/{connector}/import", h.ImportExternal)
		})

		// Admin-only endpoints
		r.Group(func(r chi.Router) {
			r.Use(h.Auth.RequireAdmin)

			r.Get("/api/v1/users", h.ListUsers)
			r.Put("/api/v1/users/{id}", h.UpdateUser)
			r.Post("/api/v1/users/{id}/reset-link", h.CreateResetLink)
			r.Delete("/api/v1/users/{id}", h.DeleteUser)
			r.Delete("/api/v1/reserved-usernames/{username}", h.ReleaseUsername)
			r.Post("/api/v1/legal/{kind}", h.PublishLegalDocument)

			r.Get("/api/v1/export", h.ExportCatalog)
			r.Post("/api/v1/import", h.ImportCatalog)

			r.Post("/api/v1/item-types", h.CreateItemType)
			r.Put("/api/v1/item-types/{id}", h.UpdateItemType)
			r.Delete("/api/v1/item-types/{id}", h.DeleteItemType)

			r.Post("/api/v1/relation-types", h.CreateRelationType)
			r.Put("/api/v1/relation-types/{id}", h.UpdateRelationType)
			r.Delete("/api/v1/relation-types/{id}", h.DeleteRelationType)

			r.Post("/api/v1/collection-types", h.CreateCollectionType)
			r.Put("/api/v1/collection-types/{id}", h.UpdateCollectionType)
			r.Delete("/api/v1/collection-types/{id}", h.DeleteCollectionType)

			r.Post("/api/v1/review-types", h.CreateReviewType)
			r.Put("/api/v1/review-types/{id}", h.UpdateReviewType)
			r.Delete("/api/v1/review-types/{id}", h.DeleteReviewType)

			r.Delete("/api/v1/items/{id}", h.DeleteItem)
			r.Post("/api/v1/items/{id}/merge", h.MergeItems)

			r.Post("/api/v1/uploads/purge", h.PurgeUploads)
			r.Get("/api/v1/domains", h.ListDomains)
			r.Post("/api/v1/domains/{id}/install", h.InstallDomain)
		})
	})

	return r
}

// --- Helpers ---

func respondJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// TokenHeader carries the token of a public link (invitation, sharing, friend link, notice follow-up): never in a path,
// nor in a query string, that the error log of nginx writes whole when the server fails (Phase 8, lot 5).
const TokenHeader = "X-Token"

// tokenOf returns the token of a public link.
func tokenOf(r *http.Request) string {
	return r.Header.Get(TokenHeader)
}

func respondError(w http.ResponseWriter, status int, code, message string) {
	respondJSON(w, status, model.APIError{Error: code, Message: message})
}

func respondValidationError(w http.ResponseWriter, message string, details any) {
	respondJSON(w, http.StatusUnprocessableEntity, model.APIError{
		Error:   "validation_error",
		Message: message,
		Details: details,
	})
}

// maxJSONBody caps the size of JSON request bodies (uploads have their own limit).
const maxJSONBody = 1 << 20 // 1 MiB

func decodeJSON(w http.ResponseWriter, r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxJSONBody)
	defer func() { _ = r.Body.Close() }()
	return json.NewDecoder(r.Body).Decode(v)
}

// respondDecodeError maps a decodeJSON failure to 413 (body too large) or 400.
func respondDecodeError(w http.ResponseWriter, err error) {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		respondError(w, http.StatusRequestEntityTooLarge, "payload_too_large",
			fmt.Sprintf("request body too large (max %d bytes)", tooLarge.Limit))
		return
	}
	respondError(w, http.StatusBadRequest, "bad_request", "invalid JSON body")
}

// hasAttributes reports whether a JSON `attributes` field was actually provided
// (absent and `null` are both treated as missing).
func hasAttributes(attrs json.RawMessage) bool {
	trimmed := bytes.TrimSpace(attrs)
	return len(trimmed) > 0 && !bytes.Equal(trimmed, []byte("null"))
}

// checkAttributesSchema rejects an invalid attributes_schema with a 422 and reports
// whether the caller may continue.
func checkAttributesSchema(w http.ResponseWriter, schema json.RawMessage) bool {
	if err := validator.CheckSchema(schema); err != nil {
		respondValidationError(w, "invalid attributes JSON Schema", map[string]any{
			"fields": map[string]string{"attributes_schema": err.Error()},
		})
		return false
	}
	return true
}

// respondMissingAttributes emits the 422 used when a PUT omits `attributes`.
func respondMissingAttributes(w http.ResponseWriter) {
	respondValidationError(w, "attributes is required", map[string]any{
		"fields": map[string]string{"attributes": "required"},
	})
}

func parseUUID(w http.ResponseWriter, r *http.Request, param string) (uuid.UUID, bool) {
	raw := chi.URLParam(r, param)
	id, err := uuid.Parse(raw)
	if err != nil {
		respondError(w, http.StatusBadRequest, "bad_request", "invalid UUID: "+param)
		return uuid.Nil, false
	}
	return id, true
}

func parsePagination(r *http.Request) model.Pagination {
	return parsePaginationDefault(r, defaultPerPage)
}

// parsePaginationDefault reads page and per_page, with the given page size when per_page
// is absent; page and per_page never exceed maxPage and maxPerPage.
func parsePaginationDefault(r *http.Request, def int) model.Pagination {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	page = min(max(page, 1), maxPage)
	perPage, _ := strconv.Atoi(r.URL.Query().Get("per_page"))
	if perPage < 1 {
		perPage = def
	}
	if perPage > maxPerPage {
		perPage = maxPerPage
	}
	return model.Pagination{Page: page, PerPage: perPage}
}

const (
	defaultPerPage  = 20
	maxPerPage      = 100
	maxSearchLength = 200
	// maxPage keeps the offset of a page far from an overflow (audit Q-043): past the last page, a list is empty.
	maxPage = 1_000_000
)

// parseOptionalUUID reads an optional UUID query parameter. An absent parameter
// yields (nil, true); an invalid one answers 400 and yields (nil, false).
func parseOptionalUUID(w http.ResponseWriter, r *http.Request, param string) (*uuid.UUID, bool) {
	raw := r.URL.Query().Get(param)
	if raw == "" {
		return nil, true
	}
	id, err := uuid.Parse(raw)
	if err != nil {
		respondError(w, http.StatusBadRequest, "bad_request", "invalid UUID: "+param)
		return nil, false
	}
	return &id, true
}

func containsUUID(ids []uuid.UUID, target uuid.UUID) bool {
	for _, id := range ids {
		if id == target {
			return true
		}
	}
	return false
}

func handleStoreError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		respondError(w, http.StatusNotFound, "not_found", "resource not found")
	case errors.Is(err, store.ErrConflict):
		respondError(w, http.StatusConflict, "conflict", "resource already exists")
	case store.UnstorableText(err) != "":
		respondValidationError(w, store.UnstorableText(err), nil)
	default:
		respondInternal(w, r, err, "internal error")
	}
}

// respondInternal logs the underlying error (with the request id) and answers 500
// with a generic message: the cause never reaches the client.
func respondInternal(w http.ResponseWriter, r *http.Request, err error, message string) {
	slog.Error("internal error",
		"err", err,
		"method", r.Method,
		"path", r.URL.Path,
		"request_id", chimiddleware.GetReqID(r.Context()),
	)
	respondError(w, http.StatusInternalServerError, "internal", message)
}
