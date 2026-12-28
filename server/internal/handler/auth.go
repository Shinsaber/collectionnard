package handler

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"golang.org/x/crypto/bcrypt"
)

const refreshTokenBytes = 32

// sessionRateFactor: refresh and logout get this many times LOGIN_RATE_LIMIT per minute and per address (audit S-036).
const sessionRateFactor = 6

// loginNameWindow: POST /auth/login counts LOGIN_RATE_LIMIT attempts per username in this window, from any address
// (audit S-016), every attempt counted, whether the username exists or not (nothing to learn from the 429). An
// attacker can hold back the login of a name as long as they keep trying: the price of a brake on guesses spread
// over many addresses.
const loginNameWindow = 15 * time.Minute

// loginNameKey is the key of a username in the login counter: without case, as the accounts compare them (migration
// 004), and never longer than a username can be (usernameRE), so that a guess does not cost more memory than a name.
func loginNameKey(username string) string {
	key := strings.ToLower(username)
	if len(key) > maxUsernameLength {
		key = key[:maxUsernameLength]
	}
	return key
}

// dummyHash is compared against the submitted password when the username is
// unknown, so that a login attempt costs the same time whether or not the user
// exists (no username enumeration through response timing).
var dummyHash = func() []byte {
	h, err := bcrypt.GenerateFromPassword([]byte("collectionnard-dummy-password"), bcrypt.DefaultCost)
	if err != nil {
		panic(err)
	}
	return h
}()

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var req model.LoginRequest
	if err := decodeJSON(w, r, &req); err != nil {
		respondDecodeError(w, err)
		return
	}
	if req.Username == "" || req.Password == "" {
		respondError(w, http.StatusBadRequest, "bad_request", "username and password are required")
		return
	}
	if !h.loginNames.Admit(w, loginNameKey(req.Username)) {
		return
	}

	user, passwordHash, err := h.Store.GetUserByUsername(r.Context(), req.Username)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(req.Password))
			respondError(w, http.StatusUnauthorized, "unauthorized", "invalid username or password")
			return
		}
		respondInternal(w, r, err, "internal error")
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(passwordHash), []byte(req.Password)); err != nil {
		respondError(w, http.StatusUnauthorized, "unauthorized", "invalid username or password")
		return
	}
	if user.DisabledAt != nil {
		// The password is right: its holder learns why (Phase 8, lot 4b; DSA art. 17).
		var details any
		if user.DisabledReason != nil {
			details = map[string]string{"reason": *user.DisabledReason}
		}
		respondJSON(w, http.StatusUnauthorized, model.APIError{Error: "account_disabled", Message: "this account is disabled", Details: details})
		return
	}

	h.issueTokens(w, r, user)
}

// Refresh exchanges the refresh token of the session cookie for a new access token and a new refresh token, set in
// the cookie (rotation: the presented token is invalidated; Phase 8, lot 5b). A session that no longer opens loses its
// cookie.
func (h *Handler) Refresh(w http.ResponseWriter, r *http.Request) {
	refresh, ok := sessionToken(w, r)
	if !ok {
		return
	}

	next, err := newRefreshToken()
	if err != nil {
		respondInternal(w, r, err, "token generation failed")
		return
	}
	user, err := h.Store.RotateRefreshToken(r.Context(), hashToken(refresh), hashToken(next),
		time.Now().Add(h.Config.RefreshTokenTTL))
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			clearRefreshCookie(w)
			respondError(w, http.StatusUnauthorized, "unauthorized", "invalid or expired refresh token")
			return
		}
		respondInternal(w, r, err, "internal error")
		return
	}
	if user.DisabledAt != nil {
		clearRefreshCookie(w)
		respondError(w, http.StatusUnauthorized, "account_disabled", "this account is disabled")
		return
	}
	// Before anything else can fail: the presented token is gone.
	setRefreshCookie(w, next, h.Config.RefreshTokenTTL)
	h.respondSession(w, r, user)
}

// Logout revokes the refresh token of the session cookie and deletes the cookie. The access token stays valid until
// it expires (the page forgets it).
func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	refresh, ok := sessionToken(w, r)
	if !ok {
		return
	}
	if err := h.Store.DeleteRefreshToken(r.Context(), hashToken(refresh)); err != nil {
		respondInternal(w, r, err, "internal error")
		return
	}
	clearRefreshCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) GetCurrentUser(w http.ResponseWriter, r *http.Request) {
	userID := middleware.GetUserID(r.Context())
	user, err := h.Store.GetUserByID(r.Context(), userID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	user.CanInvite = h.canInvite(r)
	if !h.withPendingTerms(w, r, user) {
		return
	}
	if !h.withHiddenProfile(w, r, user) {
		return
	}
	respondJSON(w, http.StatusOK, user)
}

// issueTokens opens a session: a fresh refresh token, set in the session cookie only (Phase 8, lot 5b), and an access
// token, answered.
func (h *Handler) issueTokens(w http.ResponseWriter, r *http.Request, user *model.User) {
	refresh, err := newRefreshToken()
	if err != nil {
		respondInternal(w, r, err, "token generation failed")
		return
	}
	expiresAt := time.Now().Add(h.Config.RefreshTokenTTL)
	if err := h.Store.CreateRefreshToken(r.Context(), user.ID, hashToken(refresh), expiresAt); err != nil {
		respondInternal(w, r, err, "internal error")
		return
	}
	setRefreshCookie(w, refresh, h.Config.RefreshTokenTTL)
	h.respondSession(w, r, user)
}

// newRefreshToken draws a refresh token; the store only keeps its hash.
func newRefreshToken() (string, error) {
	raw := make([]byte, refreshTokenBytes)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(raw), nil
}

// respondSession answers the access token of a session just opened or renewed, with its account.
func (h *Handler) respondSession(w http.ResponseWriter, r *http.Request, user *model.User) {
	if !h.withPendingTerms(w, r, user) {
		return
	}
	if !h.withHiddenProfile(w, r, user) {
		return
	}
	access, err := h.Auth.GenerateToken(user.ID, user.Role)
	if err != nil {
		respondInternal(w, r, err, "token generation failed")
		return
	}
	respondJSON(w, http.StatusOK, model.LoginResponse{
		Token:     access,
		ExpiresIn: int(h.Auth.AccessTTL().Seconds()),
		User:      *user,
	})
}

// withPendingTerms sets the version of the terms the user must accept (Phase 8);
// it answers 500 itself and returns false on a failure.
func (h *Handler) withPendingTerms(w http.ResponseWriter, r *http.Request, user *model.User) bool {
	pending, err := h.Store.PendingTermsVersion(r.Context(), user.ID)
	if err != nil {
		respondInternal(w, r, err, "internal error")
		return false
	}
	user.PendingTermsVersion = pending
	return true
}

// withHiddenProfile shows its holder a profile hidden by the moderation (Phase 8, lot 4c): the copy set aside, and
// why. Nobody else reads it.
func (h *Handler) withHiddenProfile(w http.ResponseWriter, r *http.Request, user *model.User) bool {
	hidden, err := h.Store.HiddenProfile(r.Context(), user.ID)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return true
	case err != nil:
		respondInternal(w, r, err, "internal error")
		return false
	}
	hidden.Overlay(user)
	return true
}

// hashToken returns the hex SHA-256 of a refresh token: only this value is stored.
func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
