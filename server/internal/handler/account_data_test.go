package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
	"golang.org/x/crypto/bcrypt"
)

// Droits sur ses données (Phase 8, lot 2) : export, adresse e-mail, suppression du compte.

// withPassword makes "secret" the password of every account of the mock.
func withPassword(t *testing.T, mock *testutil.MockStore) {
	t.Helper()
	hash, err := bcrypt.GenerateFromPassword([]byte("secret"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	mock.GetUserPasswordHashFn = func(context.Context, uuid.UUID) (string, error) { return string(hash), nil }
}

func TestExportAccount(t *testing.T) {
	var got uuid.UUID
	mock := &testutil.MockStore{
		ExportAccountFn: func(_ context.Context, id uuid.UUID, out store.AccountWriter) error {
			got = id
			if id == testutil.AdminID {
				return store.ErrNotFound
			}
			for _, step := range []func() error{
				func() error { return out.Account(json.RawMessage(`{"username":"camille"}`)) },
				func() error { return out.Section("reviews") },
				func() error { return out.Row(json.RawMessage(`{"rating":8}`)) },
				func() error { return out.Row(json.RawMessage(`{"rating":6}`)) },
				func() error { return out.Section("collections") },
			} {
				if err := step(); err != nil {
					return err
				}
			}
			return nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	req, _ := http.NewRequest("GET", srv.URL+"/api/v1/me/export", nil)
	req.Header = testutil.AuthHeader(testutil.UserToken())
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var body struct {
		Format      string           `json:"format"`
		ExportedAt  string           `json:"exported_at"`
		Users       map[string]any   `json:"users"`
		Reviews     []map[string]any `json:"reviews"`
		Collections []map[string]any `json:"collections"`
	}
	raw, _ := io.ReadAll(resp.Body)
	if err := json.Unmarshal(raw, &body); err != nil {
		t.Fatalf("not a JSON document: %v\n%s", err, raw)
	}
	if resp.StatusCode != http.StatusOK || got != testutil.UserID || body.Format != model.AccountFormat ||
		body.Users["username"] != "camille" || len(body.Reviews) != 2 || body.Reviews[0]["rating"] != 8.0 ||
		body.Collections == nil || len(body.Collections) != 0 || body.ExportedAt == "" {
		t.Fatalf("export: %d %s", resp.StatusCode, raw)
	}
	// Indenté comme avant l'écriture en flux (audit Q-028).
	for _, layout := range []string{
		"{\n  \"format\": \"" + model.AccountFormat + "\",\n",
		"\n  \"reviews\": [\n    {\n      \"rating\": 8\n    },\n    {\n      \"rating\": 6\n    }\n  ],\n",
		"\n  \"collections\": []\n}\n",
	} {
		if !strings.Contains(string(raw), layout) {
			t.Errorf("layout: %q not in\n%s", layout, raw)
		}
	}
	if cd := resp.Header.Get("Content-Disposition"); !strings.Contains(cd, `filename="collectionnard-account-`) {
		t.Errorf("Content-Disposition: %q", cd)
	}
	if status, code, raw := callJSON(t, srv, "GET", "/api/v1/me/export", "", nil); status != 401 || code != "unauthorized" {
		t.Errorf("no token: %d %s", status, raw)
	}
	if status, code, raw := callJSON(t, srv, "GET", "/api/v1/me/export", testutil.AdminToken(), nil); status != 404 || code != "not_found" {
		t.Errorf("account gone: %d %s", status, raw)
	}
}

func TestChangeEmail(t *testing.T) {
	var got string
	mock := &testutil.MockStore{
		ChangeEmailFn: func(_ context.Context, id uuid.UUID, email string) (*model.User, string, error) {
			got = email
			if email == "pris@example.org" {
				return nil, "", store.ErrConflict
			}
			return &model.User{ID: id, Username: "camille", Email: email}, "ancienne@example.org", nil
		},
	}
	withPassword(t, mock)
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	status, _, raw := callJSON(t, srv, "PUT", "/api/v1/me/email", testutil.UserToken(),
		model.EmailChange{Email: " nouvelle@example.org ", CurrentPassword: "secret"})
	var u model.User
	_ = json.Unmarshal(raw, &u)
	if status != http.StatusOK || got != "nouvelle@example.org" || u.Email != got {
		t.Fatalf("change: %d %s", status, raw)
	}
	for _, c := range []struct {
		name, token string
		body        any
		status      int
		code        string
	}{
		{"sans jeton", "", model.EmailChange{Email: "a@b.org", CurrentPassword: "secret"}, 401, "unauthorized"},
		{"adresse invalide", testutil.UserToken(), model.EmailChange{Email: "nope", CurrentPassword: "secret"}, 400, "invalid_email"},
		{"JSON invalide", testutil.UserToken(), "pas un objet", 400, "bad_request"},
		{"mauvais mot de passe", testutil.UserToken(), model.EmailChange{Email: "a@b.org", CurrentPassword: "faux"}, 403, "wrong_password"},
		{"adresse prise", testutil.UserToken(), model.EmailChange{Email: "pris@example.org", CurrentPassword: "secret"}, 409, "account_exists"},
	} {
		if status, code, raw := callJSON(t, srv, "PUT", "/api/v1/me/email", c.token, c.body); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}
	mock.GetUserPasswordHashFn = nil // compte disparu
	if status, code, raw := callJSON(t, srv, "PUT", "/api/v1/me/email", testutil.UserToken(),
		model.EmailChange{Email: "a@b.org", CurrentPassword: "secret"}); status != 404 || code != "not_found" {
		t.Errorf("account gone: %d %s", status, raw)
	}
}

func TestDeleteMyAccount(t *testing.T) {
	type call struct {
		id             uuid.UUID
		erase, byAdmin bool
	}
	var calls []call
	mock := &testutil.MockStore{
		DeleteAccountFn: func(_ context.Context, id uuid.UUID, erase, byAdmin bool) error {
			calls = append(calls, call{id, erase, byAdmin})
			if id == testutil.AdminID {
				return store.ErrLastAdmin
			}
			return nil
		},
	}
	withPassword(t, mock)
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	for _, erase := range []bool{false, true} {
		calls = nil
		status, _, raw := callJSON(t, srv, "DELETE", "/api/v1/me", testutil.UserToken(),
			model.AccountDeletion{Password: "secret", EraseContributions: erase})
		if status != http.StatusNoContent || len(calls) != 1 || calls[0] != (call{testutil.UserID, erase, false}) {
			t.Errorf("erase=%v: %d %s %+v", erase, status, raw, calls)
		}
	}
	calls = nil
	for _, c := range []struct {
		name, token string
		body        any
		status      int
		code        string
	}{
		{"sans jeton", "", model.AccountDeletion{Password: "secret"}, 401, "unauthorized"},
		{"JSON invalide", testutil.UserToken(), "pas un objet", 400, "bad_request"},
		{"mauvais mot de passe", testutil.UserToken(), model.AccountDeletion{Password: "faux"}, 403, "wrong_password"},
		{"dernier admin", testutil.AdminToken(), model.AccountDeletion{Password: "secret"}, 409, "last_admin"},
	} {
		if status, code, raw := callJSON(t, srv, "DELETE", "/api/v1/me", c.token, c.body); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}
	if len(calls) != 1 { // seul le dernier admin atteint le store
		t.Errorf("a refused deletion must not reach the store: %+v", calls)
	}
	mock.DeleteAccountFn = nil // compte disparu entre-temps
	if status, code, raw := callJSON(t, srv, "DELETE", "/api/v1/me", testutil.UserToken(),
		model.AccountDeletion{Password: "secret"}); status != 404 || code != "not_found" {
		t.Errorf("account gone: %d %s", status, raw)
	}
}

func TestDeleteUser(t *testing.T) {
	target := uuid.New()
	var got struct {
		id             uuid.UUID
		erase, byAdmin bool
	}
	mock := &testutil.MockStore{
		DeleteAccountFn: func(_ context.Context, id uuid.UUID, erase, byAdmin bool) error {
			got.id, got.erase, got.byAdmin = id, erase, byAdmin
			if id == testutil.UserID {
				return store.ErrLastAdmin
			}
			if id != target {
				return store.ErrNotFound
			}
			return nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	if status, _, raw := callJSON(t, srv, "DELETE", "/api/v1/users/"+target.String(), testutil.AdminToken(), nil); status != http.StatusNoContent || got.id != target || !got.erase || !got.byAdmin {
		t.Fatalf("delete: %d %s %+v", status, raw, got)
	}
	for _, c := range []struct {
		name, path, token string
		status            int
		code              string
	}{
		{"sans jeton", "/api/v1/users/" + target.String(), "", 401, "unauthorized"},
		{"membre", "/api/v1/users/" + target.String(), testutil.UserToken(), 403, "forbidden"},
		{"identifiant invalide", "/api/v1/users/pas-un-uuid", testutil.AdminToken(), 400, "bad_request"},
		{"inconnu", "/api/v1/users/" + uuid.NewString(), testutil.AdminToken(), 404, "not_found"},
		{"soi-même", "/api/v1/users/" + testutil.AdminID.String(), testutil.AdminToken(), 409, "self_lockout"},
		{"dernier admin", "/api/v1/users/" + testutil.UserID.String(), testutil.AdminToken(), 409, "last_admin"},
	} {
		if status, code, raw := callJSON(t, srv, "DELETE", c.path, c.token, nil); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}
}

// Phase 8, lot 7 : une suppression de compte s'écrit au journal avec le compte et son choix, pour être refaite après
// une restauration (docs/exploitation.md § 4) ; le chemin de DELETE /me ne nomme pas le compte.
func TestAccountDeletionIsLogged(t *testing.T) {
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	mock := &testutil.MockStore{DeleteAccountFn: func(context.Context, uuid.UUID, bool, bool) error { return nil }}
	withPassword(t, mock)
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	if status, _, raw := callJSON(t, srv, "DELETE", "/api/v1/me", testutil.UserToken(),
		model.AccountDeletion{Password: "secret", EraseContributions: true}); status != http.StatusNoContent {
		t.Fatalf("delete: %d %s", status, raw)
	}
	var found bool
	for line := range strings.SplitSeq(strings.TrimSpace(buf.String()), "\n") {
		var rec map[string]any
		if json.Unmarshal([]byte(line), &rec) == nil && rec["msg"] == "account deleted" {
			found = rec["account"] == testutil.UserID.String() && rec["erase"] == true && rec["by_admin"] == false
		}
	}
	if !found {
		t.Errorf("no deletion record in the log:\n%s", buf.String())
	}
}

// Audit S-025 : le mot de passe actuel se vérifie dix fois par heure et par compte, les trois routes ensemble, admins
// compris : qui détient un jeton d'accès volé ne peut pas essayer des mots de passe.
func TestPasswordChecksAreLimited(t *testing.T) {
	mock := &testutil.MockStore{}
	withPassword(t, mock)
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	for who, token := range map[string]string{"membre": testutil.UserToken(), "admin": testutil.AdminToken()} {
		calls := []func() (int, string, []byte){
			func() (int, string, []byte) {
				return callJSON(t, srv, "PUT", "/api/v1/me/email", token,
					model.EmailChange{Email: "new@example.org", CurrentPassword: "wrong"})
			},
			func() (int, string, []byte) {
				return callJSON(t, srv, "PUT", "/api/v1/me/password", token,
					model.PasswordChange{CurrentPassword: "wrong", NewPassword: "brand-new-pass"})
			},
			func() (int, string, []byte) {
				return callJSON(t, srv, "DELETE", "/api/v1/me", token, model.AccountDeletion{Password: "wrong"})
			},
		}
		for i := range 10 {
			if status, code, raw := calls[i%len(calls)](); status != http.StatusForbidden || code != "wrong_password" {
				t.Fatalf("%s, check %d: %d %s", who, i+1, status, raw)
			}
		}
		for i, call := range calls {
			if status, code, raw := call(); status != http.StatusTooManyRequests || code != "rate_limited" {
				t.Errorf("%s, route %d past the limit: %d %s", who, i+1, status, raw)
			}
		}
	}
}

// Audit S-023 : un admin libère le nom d'un compte supprimé, que l'inscription refuse un an ; qui l'a libéré, et quel
// nom, s'écrit au journal.
func TestReleaseUsername(t *testing.T) {
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	var got string
	mock := &testutil.MockStore{ReleaseUsernameFn: func(_ context.Context, name string) error {
		got = name
		if name != "Alice" {
			return store.ErrNotFound
		}
		return nil
	}}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	if status, _, raw := callJSON(t, srv, "DELETE", "/api/v1/reserved-usernames/Alice", testutil.AdminToken(), nil); status != http.StatusNoContent || got != "Alice" {
		t.Fatalf("release: %d %s (store got %q)", status, raw, got)
	}
	if !strings.Contains(buf.String(), `"msg":"username released","username":"alice","by":"`+testutil.AdminID.String()) {
		t.Errorf("no release record in the log:\n%s", buf.String())
	}
	for _, c := range []struct {
		name, token string
		status      int
		code        string
	}{
		{"sans jeton", "", 401, "unauthorized"},
		{"membre", testutil.UserToken(), 403, "forbidden"},
	} {
		if status, code, raw := callJSON(t, srv, "DELETE", "/api/v1/reserved-usernames/Alice", c.token, nil); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}
	if status, code, raw := callJSON(t, srv, "DELETE", "/api/v1/reserved-usernames/bob", testutil.AdminToken(), nil); status != 404 || code != "not_found" {
		t.Errorf("a name not reserved: %d %s", status, raw)
	}
}

// Audit Q-028 : l'export s'écrit à mesure qu'il se lit ; une erreur après le début de l'envoi coupe la connexion, au
// lieu de laisser au membre un fichier tronqué qui passerait pour complet. Une erreur avant reste une réponse 500.
func TestExportAccount_ErrorWhileWriting(t *testing.T) {
	var late bool
	mock := &testutil.MockStore{
		ExportAccountFn: func(_ context.Context, _ uuid.UUID, out store.AccountWriter) error {
			if !late {
				return errors.New("database unreachable")
			}
			if err := out.Account(json.RawMessage(`{"username":"camille"}`)); err != nil {
				return err
			}
			if err := out.Section("reviews"); err != nil {
				return err
			}
			return errors.New("connection to the database lost")
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	if status, code, raw := callJSON(t, srv, "GET", "/api/v1/me/export", testutil.UserToken(), nil); status != 500 || code != "internal" {
		t.Errorf("error before writing: %d %s", status, raw)
	}

	late = true
	req, _ := http.NewRequest("GET", srv.URL+"/api/v1/me/export", nil)
	req.Header = testutil.AuthHeader(testutil.UserToken())
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return // coupée avant même l'en-tête : rien de lisible, c'est ce qu'on veut
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err == nil {
		t.Errorf("the export cut short reads as a whole file (%d):\n%s", resp.StatusCode, raw)
	}
}
