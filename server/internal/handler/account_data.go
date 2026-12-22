package handler

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"golang.org/x/crypto/bcrypt"
)

// Rights of a member on their data (Phase 8, lot 2): export, email, deletion.

// ExportAccount answers GET /me/export: everything that names the account, as
// a JSON attachment (format collectionnard.account), written as the store reads
// it (accountStream, audit Q-028).
func (h *Handler) ExportAccount(w http.ResponseWriter, r *http.Request) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(accountExportDeadline))
	out := &accountStream{w: w}
	err := h.Store.ExportAccount(r.Context(), middleware.GetUserID(r.Context()), out)
	if err == nil {
		err = out.close()
	}
	switch {
	case err == nil:
	case !out.started():
		handleStoreError(w, r, err)
	default:
		// L'en-tête est parti : un fichier tronqué passerait pour complet, la connexion est coupée.
		slog.Error("account export cut short", "err", err, "request_id", chimiddleware.GetReqID(r.Context()))
		panic(http.ErrAbortHandler)
	}
}

// checkOwnPassword answers 403 wrong_password and returns false unless
// password is the one of the account of the request; past ratePasswordChecks
// checks in the hour, 429 rate_limited, whatever the role (audit S-025): the
// holder of a stolen access token cannot try passwords.
func (h *Handler) checkOwnPassword(w http.ResponseWriter, r *http.Request, password string) bool {
	id := middleware.GetUserID(r.Context())
	if ok, retry := h.rates.allow(id, "password checks", ratePasswordChecks, rateWindow); !ok {
		respondRateLimited(w, "password checks", ratePasswordChecks, "hour", retry)
		return false
	}
	current, err := h.Store.GetUserPasswordHash(r.Context(), id)
	if err != nil {
		handleStoreError(w, r, err)
		return false
	}
	if bcrypt.CompareHashAndPassword([]byte(current), []byte(password)) != nil {
		respondError(w, http.StatusForbidden, "wrong_password", "current password is incorrect")
		return false
	}
	return true
}

// ChangeEmail answers PUT /me/email: a new email, the password asked.
func (h *Handler) ChangeEmail(w http.ResponseWriter, r *http.Request) {
	var in model.EmailChange
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	in.Email = strings.TrimSpace(in.Email)
	if !validEmail(in.Email) {
		respondError(w, http.StatusBadRequest, "invalid_email", "invalid email address")
		return
	}
	if !h.checkOwnPassword(w, r, in.CurrentPassword) {
		return
	}
	user, previous, err := h.Store.ChangeEmail(r.Context(), middleware.GetUserID(r.Context()), in.Email)
	if errors.Is(err, store.ErrConflict) {
		respondError(w, http.StatusConflict, "account_exists", "email already in use")
		return
	}
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	// Audit C-026 : la trace garde l'ancienne adresse (décision du mainteneur du 2026-12-22).
	h.recordTrace(r, model.Trace{UserID: user.ID, Operation: model.TraceEmail, Action: model.TraceUpdate,
		ContentRef: user.ID.String(), PreviousEmail: previous})
	respondJSON(w, http.StatusOK, user)
}

// DeleteMyAccount answers DELETE /me: the member deletes their account, the
// password asked, and chooses to erase or anonymise their contributions.
func (h *Handler) DeleteMyAccount(w http.ResponseWriter, r *http.Request) {
	var in model.AccountDeletion
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if !h.checkOwnPassword(w, r, in.Password) {
		return
	}
	h.deleteAccount(w, r, middleware.GetUserID(r.Context()), in.EraseContributions, false)
}

// DeleteUser answers DELETE /users/{id} (admins): the contributions are erased;
// an admin deletes their own account by DELETE /me.
func (h *Handler) DeleteUser(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	if id == middleware.GetUserID(r.Context()) {
		respondError(w, http.StatusConflict, "self_lockout", "an admin deletes their own account from their profile")
		return
	}
	h.deleteAccount(w, r, id, true, true)
}

func (h *Handler) deleteAccount(w http.ResponseWriter, r *http.Request, id uuid.UUID, erase, byAdmin bool) {
	err := h.Store.DeleteAccount(r.Context(), id, erase, byAdmin)
	switch {
	case errors.Is(err, store.ErrLastAdmin):
		respondError(w, http.StatusConflict, "last_admin", "the instance must keep an active admin")
	case err != nil:
		handleStoreError(w, r, err)
	default:
		// Au nom de qui supprime : le membre lui-même (lu dans closed_accounts) ou l'admin.
		h.trace(r, middleware.GetUserID(r.Context()), model.TraceAccount, model.TraceDelete, id.String())
		// Le journal (six mois, hors des sauvegardes) permet de refaire la suppression après une restauration
		// (docs/exploitation.md § 4) : le chemin de DELETE /me ne nomme pas le compte.
		slog.InfoContext(r.Context(), "account deleted", "account", id.String(), "erase", erase, "by_admin", byAdmin)
		w.WriteHeader(http.StatusNoContent)
	}
}

// ReleaseUsername answers DELETE /reserved-usernames/{username} (admins; audit S-023): the username of a deleted
// account, reserved a year, can be taken again — by its former holder, whom the admin recognised before inviting them.
// The log keeps who freed which name.
func (h *Handler) ReleaseUsername(w http.ResponseWriter, r *http.Request) {
	name := chi.URLParam(r, "username")
	if err := h.Store.ReleaseUsername(r.Context(), name); err != nil {
		handleStoreError(w, r, err)
		return
	}
	slog.InfoContext(r.Context(), "username released", "username", strings.ToLower(name),
		"by", middleware.GetUserID(r.Context()).String())
	w.WriteHeader(http.StatusNoContent)
}
