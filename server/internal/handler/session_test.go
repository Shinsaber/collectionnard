package handler_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
	"golang.org/x/crypto/bcrypt"
)

// session answers st for every account (audits S-022 and S-026).
func session(st model.SessionState) func(context.Context, uuid.UUID) (*model.SessionState, error) {
	return func(context.Context, uuid.UUID) (*model.SessionState, error) { return &st, nil }
}

// asRole: the account of every token holds role, whatever its token says.
func asRole(role string) func(context.Context, uuid.UUID) (*model.SessionState, error) {
	return session(model.SessionState{Role: role})
}

// codeIs checks the error code of a response.
func codeIs(code string) func(*testing.T, []byte) {
	return func(t *testing.T, b []byte) {
		t.Helper()
		var e model.APIError
		if json.Unmarshal(b, &e) != nil || e.Error != code {
			t.Errorf("code %q, want %q: %s", e.Error, code, b)
		}
	}
}

// Audit S-022: what the access token says gives way to what the account is now.
// A disabled or deleted account, a demoted admin, a password changed since the
// token was issued act at the next request, not when the token expires.
func TestSessionIsReadAtEachRequest(t *testing.T) {
	disabled := &testutil.MockStore{SessionStateFn: session(model.SessionState{Role: model.RoleUser, Disabled: true})}
	deleted := &testutil.MockStore{SessionStateFn: func(context.Context, uuid.UUID) (*model.SessionState, error) {
		return nil, store.ErrNotFound
	}}
	newPassword := &testutil.MockStore{SessionStateFn: session(model.SessionState{Role: model.RoleUser,
		ValidAfter: new(time.Now().Add(time.Hour))})}
	demoted := &testutil.MockStore{SessionStateFn: asRole(model.RoleUser)}
	failing := &testutil.MockStore{SessionStateFn: func(context.Context, uuid.UUID) (*model.SessionState, error) {
		return nil, errors.New("database down")
	}}
	promoted := &testutil.MockStore{
		SessionStateFn: asRole(model.RoleAdmin),
		ListUsersFn: func(context.Context, model.Pagination) ([]model.User, int, error) {
			return []model.User{*testutil.RegularUser()}, 1, nil
		},
	}
	collection := `{"name":"Mes BD","collection_type_id":"` + uuid.NewString() + `"}`
	runRouteCases(t, []routeCase{
		{"compte désactivé", "POST", "/collections", testutil.UserToken(), collection, disabled, http.StatusUnauthorized,
			codeIs("account_disabled")},
		{"compte désactivé, lecture publique", "GET", "/public/users/someone", testutil.UserToken(), "", disabled,
			http.StatusUnauthorized, codeIs("account_disabled")},
		{"compte supprimé", "POST", "/collections", testutil.UserToken(), collection, deleted, http.StatusUnauthorized,
			codeIs("unauthorized")},
		{"mot de passe changé depuis l'émission du jeton", "GET", "/auth/me", testutil.UserToken(), "", newPassword,
			http.StatusUnauthorized, codeIs("unauthorized")},
		{"admin rétrogradé", "DELETE", "/users/" + uuid.NewString(), testutil.AdminToken(), "", demoted,
			http.StatusForbidden, codeIs("forbidden")},
		{"membre promu admin", "GET", "/users", testutil.UserToken(), "", promoted, http.StatusOK, nil},
		{"base injoignable", "GET", "/auth/me", testutil.UserToken(), "", failing, http.StatusInternalServerError,
			codeIs("internal")},
	})
}

// Audit S-026: a member who has not accepted the last version of the terms that
// requires it writes nothing until they do, whatever the client (a tab left
// open, an installed application): they read, accept the terms, or leave.
// Admins included.
func TestWritesWaitForTheTerms(t *testing.T) {
	hash, err := bcrypt.GenerateFromPassword([]byte("le bon"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	pending := func(role string) *testutil.MockStore {
		return &testutil.MockStore{
			SessionStateFn: session(model.SessionState{Role: role, TermsPending: true}),
			GetUserByIDFn: func(context.Context, uuid.UUID) (*model.User, error) {
				return testutil.RegularUser(), nil
			},
			AcceptTermsFn: func(context.Context, uuid.UUID, int) error { return nil },
			GetUserPasswordHashFn: func(context.Context, uuid.UUID) (string, error) {
				return string(hash), nil
			},
		}
	}
	collection := `{"name":"Mes BD","collection_type_id":"` + uuid.NewString() + `"}`
	runRouteCases(t, []routeCase{
		{"écriture refusée", "POST", "/collections", testutil.UserToken(), collection, pending(model.RoleUser),
			http.StatusForbidden, codeIs("terms_pending")},
		{"admin compris", "POST", "/legal/terms", testutil.AdminToken(), `{"body":{"fr":"Texte"}}`, pending(model.RoleAdmin),
			http.StatusForbidden, codeIs("terms_pending")},
		{"lecture permise", "GET", "/auth/me", testutil.UserToken(), "", pending(model.RoleUser), http.StatusOK, nil},
		{"accepter les conditions", "POST", "/me/terms", testutil.UserToken(), `{"version":2}`, pending(model.RoleUser),
			http.StatusNoContent, nil},
		// Reached the handler: the password is checked, the account can go.
		{"supprimer son compte", "DELETE", "/me", testutil.UserToken(), `{"password":"pas le bon"}`,
			pending(model.RoleUser), http.StatusForbidden, codeIs("wrong_password")},
	})
}

// Audit S-024: an address sends noticeDailyLimit notices a day; the next one is
// refused and stored nowhere. A form refused costs nothing.
func TestNoticesPerAddressAndPerDay(t *testing.T) {
	created := 0
	mock := &testutil.MockStore{CreateNoticeFn: func(context.Context, model.NoticeCreate, string) error {
		created++
		return nil
	}}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	short := validNotice(solvedChallenge(t, srv))
	short.Explanation = "court"
	if status, _, raw := callJSON(t, srv, "POST", "/api/v1/notices", "", short); status != http.StatusUnprocessableEntity {
		t.Fatalf("short explanation: %d %s", status, raw)
	}
	for i := range 10 {
		if status, _, raw := callJSON(t, srv, "POST", "/api/v1/notices", "", validNotice(solvedChallenge(t, srv))); status != http.StatusCreated {
			t.Fatalf("notice %d of the day: %d %s", i+1, status, raw)
		}
	}
	status, code, raw := callJSON(t, srv, "POST", "/api/v1/notices", "", validNotice(solvedChallenge(t, srv)))
	if status != http.StatusTooManyRequests || code != "rate_limited" {
		t.Errorf("eleventh notice of the day: %d %s", status, raw)
	}
	if created != 10 {
		t.Errorf("%d notices stored, want 10", created)
	}
}
