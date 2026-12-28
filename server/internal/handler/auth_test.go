package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/handler"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
	"golang.org/x/crypto/bcrypt"
)

func TestLogin_Success(t *testing.T) {
	hash, _ := bcrypt.GenerateFromPassword([]byte("secret"), bcrypt.DefaultCost)
	mock := &testutil.MockStore{
		GetUserByUsernameFn: func(_ context.Context, username string) (*model.User, string, error) {
			if username == "admin" {
				return testutil.AdminUser(), string(hash), nil
			}
			return nil, "", store.ErrNotFound
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	body, _ := json.Marshal(model.LoginRequest{Username: "admin", Password: "secret"})
	resp, err := postLogin(srv, body)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		t.Fatalf("expected 200, got %d: %s", resp.StatusCode, string(b))
	}

	var result model.LoginResponse
	json.NewDecoder(resp.Body).Decode(&result)
	if result.Token == "" {
		t.Error("expected non-empty token")
	}
	if result.User.Username != "admin" {
		t.Errorf("expected admin, got %s", result.User.Username)
	}
}

func TestLogin_BadCredentials(t *testing.T) {
	hash, _ := bcrypt.GenerateFromPassword([]byte("secret"), bcrypt.DefaultCost)
	mock := &testutil.MockStore{
		GetUserByUsernameFn: func(_ context.Context, username string) (*model.User, string, error) {
			return testutil.AdminUser(), string(hash), nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	body, _ := json.Marshal(model.LoginRequest{Username: "admin", Password: "wrong"})
	resp, err := postLogin(srv, body)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", resp.StatusCode)
	}
}

func TestLogin_UnknownUser(t *testing.T) {
	mock := &testutil.MockStore{} // default returns ErrNotFound
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	body, _ := json.Marshal(model.LoginRequest{Username: "ghost", Password: "x"})
	resp, err := postLogin(srv, body)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", resp.StatusCode)
	}
}

func TestGetCurrentUser_Success(t *testing.T) {
	mock := &testutil.MockStore{
		GetUserByIDFn: func(_ context.Context, id uuid.UUID) (*model.User, error) {
			if id == testutil.AdminID {
				return testutil.AdminUser(), nil
			}
			return nil, store.ErrNotFound
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	req, _ := http.NewRequest("GET", srv.URL+"/api/v1/auth/me", nil)
	req.Header = testutil.AuthHeader(testutil.AdminToken())
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
}

func TestGetCurrentUser_NoToken(t *testing.T) {
	mock := &testutil.MockStore{}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/api/v1/auth/me")
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", resp.StatusCode)
	}
}

// --- Refresh tokens: a cookie only the server reads (Phase 8, lot 5b; decision 12) ---

const sessionCookie = "__Secure-colec_refresh"

// postSession sends POST path (/auth/refresh, /auth/logout) as the page does: the session cookie, if any, and the
// client header, unless withoutHeader.
func postSession(t *testing.T, srv *httptest.Server, path, refresh string, withoutHeader bool) *http.Response {
	t.Helper()
	req, _ := http.NewRequest("POST", srv.URL+path, nil)
	if refresh != "" {
		req.AddCookie(&http.Cookie{Name: sessionCookie, Value: refresh})
	}
	if !withoutHeader {
		req.Header.Set("X-Colec-Client", "1")
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	t.Cleanup(func() { _ = resp.Body.Close() })
	return resp
}

// cookieOf returns the session cookie a response sets, or nil.
func cookieOf(resp *http.Response) *http.Cookie {
	for _, c := range resp.Cookies() {
		if c.Name == sessionCookie {
			return c
		}
	}
	return nil
}

func TestLogin_SetsTheSessionCookie(t *testing.T) {
	hash, _ := bcrypt.GenerateFromPassword([]byte("secret"), bcrypt.MinCost)
	var storedHash string
	mock := &testutil.MockStore{
		GetUserByUsernameFn: func(_ context.Context, username string) (*model.User, string, error) {
			return testutil.AdminUser(), string(hash), nil
		},
		CreateRefreshTokenFn: func(_ context.Context, userID uuid.UUID, tokenHash string, expiresAt time.Time) error {
			if userID != testutil.AdminID {
				t.Errorf("expected admin user id, got %s", userID)
			}
			if time.Until(expiresAt) < 23*time.Hour {
				t.Errorf("expected ~24h refresh TTL, got %s", time.Until(expiresAt))
			}
			storedHash = tokenHash
			return nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	body, _ := json.Marshal(model.LoginRequest{Username: "admin", Password: "secret"})
	resp, err := postLogin(srv, body)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
	var result model.LoginResponse
	_ = json.Unmarshal(raw, &result)
	if result.ExpiresIn != int(testutil.TestAccessTTL.Seconds()) || result.Token == "" {
		t.Errorf("access token: %+v", result)
	}
	// The refresh token never reaches a script of the page: only the cookie carries it.
	if bytes.Contains(raw, []byte("refresh")) {
		t.Errorf("the answer names a refresh token: %s", raw)
	}
	c := cookieOf(resp)
	if c == nil || c.Value == "" || !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode ||
		c.Path != "/api/v1/auth" || c.MaxAge < 23*3600 {
		t.Fatalf("session cookie: %+v", c)
	}
	if storedHash == "" || storedHash == c.Value || len(storedHash) != 64 {
		t.Errorf("the store must receive the hex SHA-256 of the token, got %q", storedHash)
	}
}

func TestRefresh_Success_Rotates(t *testing.T) {
	consumed := []string{}
	created := []string{}
	mock := &testutil.MockStore{
		RotateRefreshTokenFn: func(_ context.Context, tokenHash, newHash string, _ time.Time) (*model.User, error) {
			consumed, created = append(consumed, tokenHash), append(created, newHash)
			return testutil.RegularUser(), nil
		},
		GetUserByIDFn: func(_ context.Context, id uuid.UUID) (*model.User, error) {
			if id == testutil.UserID {
				return testutil.RegularUser(), nil
			}
			return nil, store.ErrNotFound
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	resp := postSession(t, srv, "/api/v1/auth/refresh", "old-refresh-token", false)
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		t.Fatalf("expected 200, got %d: %s", resp.StatusCode, string(b))
	}
	var result model.LoginResponse
	_ = json.NewDecoder(resp.Body).Decode(&result)
	if c := cookieOf(resp); result.Token == "" || c == nil || c.Value == "" || c.Value == "old-refresh-token" {
		t.Errorf("expected a new access token and a new cookie: %+v %+v", result, c)
	}
	if result.User.ID != testutil.UserID {
		t.Errorf("expected user %s, got %s", testutil.UserID, result.User.ID)
	}
	if len(consumed) != 1 || len(created) != 1 || consumed[0] == created[0] {
		t.Fatalf("rotation: consumed %v, created %v", consumed, created)
	}

	// The new access token must be usable.
	req, _ := http.NewRequest("GET", srv.URL+"/api/v1/auth/me", nil)
	req.Header = testutil.AuthHeader(result.Token)
	resp2, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp2.Body.Close()
	if resp2.StatusCode != http.StatusOK {
		t.Errorf("expected 200 with refreshed token, got %d", resp2.StatusCode)
	}
}

// Audit S-041 : le jeton présenté est consommé dès la rotation ; une erreur ensuite garde la session, dont le cookie
// porte déjà le suivant.
func TestRefresh_KeepsTheSessionOnALaterFailure(t *testing.T) {
	srv := testutil.NewTestServer(&testutil.MockStore{
		RotateRefreshTokenFn: func(context.Context, string, string, time.Time) (*model.User, error) {
			return testutil.RegularUser(), nil
		},
		PendingTermsVersionFn: func(context.Context, uuid.UUID) (*int, error) { return nil, errors.New("base coupée") },
	})
	defer srv.Close()
	resp := postSession(t, srv, "/api/v1/auth/refresh", "old", false)
	if c := cookieOf(resp); resp.StatusCode != http.StatusInternalServerError || c == nil || c.Value == "" || c.MaxAge <= 0 {
		t.Errorf("%d, cookie %+v: want 500 with the new session cookie", resp.StatusCode, c)
	}
}

// A session that no longer opens (unknown token, deleted or disabled account) answers 401 and loses its cookie.
func TestRefresh_ClosedSessions(t *testing.T) {
	at := time.Now()
	for name, mock := range map[string]*testutil.MockStore{
		"jeton inconnu ou compte supprimé": {}, // RotateRefreshToken → ErrNotFound by default
		"compte désactivé": {
			RotateRefreshTokenFn: func(context.Context, string, string, time.Time) (*model.User, error) {
				u := testutil.RegularUser()
				u.DisabledAt = &at
				return u, nil
			},
		},
	} {
		srv := testutil.NewTestServer(mock)
		resp := postSession(t, srv, "/api/v1/auth/refresh", "whatever", false)
		if c := cookieOf(resp); resp.StatusCode != http.StatusUnauthorized || c == nil || c.MaxAge >= 0 {
			t.Errorf("%s: %d, cookie %+v", name, resp.StatusCode, c)
		}
		srv.Close()
	}
}

// Without the client header, a request another site could forge: refused (CSRF); without a cookie, no session.
func TestSessionRoutes_HeaderAndCookie(t *testing.T) {
	srv := testutil.NewTestServer(&testutil.MockStore{})
	defer srv.Close()
	for _, path := range []string{"/api/v1/auth/refresh", "/api/v1/auth/logout"} {
		if resp := postSession(t, srv, path, "tok", true); resp.StatusCode != http.StatusForbidden {
			t.Errorf("%s without the client header: %d", path, resp.StatusCode)
		}
		if resp := postSession(t, srv, path, "", false); resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s without a cookie: %d", path, resp.StatusCode)
		}
	}
}

func TestLogout_RevokesTheSession(t *testing.T) {
	deleted := ""
	mock := &testutil.MockStore{
		DeleteRefreshTokenFn: func(_ context.Context, tokenHash string) error {
			deleted = tokenHash
			return nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	resp := postSession(t, srv, "/api/v1/auth/logout", "my-refresh-token", false)
	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("expected 204, got %d", resp.StatusCode)
	}
	if deleted == "" || deleted == "my-refresh-token" {
		t.Error("expected the store to receive the token hash")
	}
	if c := cookieOf(resp); c == nil || c.MaxAge >= 0 {
		t.Errorf("the cookie must be deleted: %+v", c)
	}
	mock.DeleteRefreshTokenFn = func(context.Context, string) error { return errors.New("database down") }
	if resp := postSession(t, srv, "/api/v1/auth/logout", "my-refresh-token", false); resp.StatusCode != http.StatusInternalServerError {
		t.Errorf("store failure: %d", resp.StatusCode)
	}
}

// postLogin posts a login as the application does: with the client header (audit S-015).
func postLogin(srv *httptest.Server, body []byte) (*http.Response, error) {
	req, err := http.NewRequest(http.MethodPost, srv.URL+"/api/v1/auth/login", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(handler.ClientHeader, "1")
	return http.DefaultClient.Do(req)
}

// --- Rate limiting ---

func TestLogin_RateLimited(t *testing.T) {
	cfg := testutil.TestConfig()
	cfg.LoginRateLimit = 3
	srv := testutil.NewTestServerFromHandler(testutil.NewTestHandlerWithConfig(&testutil.MockStore{}, cfg))
	defer srv.Close()

	body, _ := json.Marshal(model.LoginRequest{Username: "ghost", Password: "x"})
	var last *http.Response
	for i := 0; i < 4; i++ {
		resp, err := postLogin(srv, body)
		if err != nil {
			t.Fatalf("request %d failed: %v", i+1, err)
		}
		resp.Body.Close()
		if i < 3 && resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("request %d: expected 401, got %d", i+1, resp.StatusCode)
		}
		last = resp
	}
	if last.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("4th request: expected 429, got %d", last.StatusCode)
	}
	if last.Header.Get("Retry-After") == "" {
		t.Error("expected Retry-After header on 429")
	}
}

// S-002 : le compteur des identifiants (login) et celui des sessions (refresh, logout)
// sont distincts : épuiser l'un ne bloque pas l'autre.
func TestRateLimit_SeparateCounters(t *testing.T) {
	cfg := testutil.TestConfig()
	cfg.LoginRateLimit = 2
	srv := testutil.NewTestServerFromHandler(testutil.NewTestHandlerWithConfig(&testutil.MockStore{}, cfg))
	defer srv.Close()

	login, _ := json.Marshal(model.LoginRequest{Username: "ghost", Password: "x"})
	for i := 0; i < 3; i++ {
		resp, err := postLogin(srv, login)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		want := http.StatusUnauthorized
		if i == 2 {
			want = http.StatusTooManyRequests
		}
		if resp.StatusCode != want {
			t.Fatalf("login %d: %d, want %d", i+1, resp.StatusCode, want)
		}
	}
	resp := postSession(t, srv, "/api/v1/auth/refresh", "unknown", false)
	if resp.StatusCode == http.StatusTooManyRequests {
		t.Error("refresh blocked by the login counter")
	}
	// Audit S-036 : six fois plus d'appels que la connexion, pour les onglets rouverts et les adresses partagées.
	for i := 1; i < 12; i++ {
		if resp := postSession(t, srv, "/api/v1/auth/refresh", "unknown", false); resp.StatusCode == http.StatusTooManyRequests {
			t.Fatalf("refresh %d limited: want 12 calls", i+1)
		}
	}
	resp = postSession(t, srv, "/api/v1/auth/refresh", "unknown", false)
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Errorf("refresh keeps its own limit: %d, want 429", resp.StatusCode)
	}
}

// Audit S-015 : une route qui ouvre une session exige l'en-tête client. Sans lui, un formulaire d'un autre site
// (text/plain, navigation de premier niveau) poserait dans le navigateur de la victime le cookie de session du compte
// de son auteur (CSRF de connexion) : 403 forbidden, aucun cookie.
func TestOpeningASessionRequiresTheClientHeader(t *testing.T) {
	srv := testutil.NewTestServer(&testutil.MockStore{})
	defer srv.Close()
	for path, body := range map[string]any{
		"/api/v1/auth/login":          model.LoginRequest{Username: "admin", Password: "secret"},
		"/api/v1/auth/register":       model.RegisterRequest{Token: "t", Username: "eve", Email: "eve@example.org", Password: "longenough"},
		"/api/v1/auth/reset-password": model.ResetPasswordRequest{Token: "t", Password: "brand-new-pass"},
	} {
		raw, _ := json.Marshal(body)
		req, _ := http.NewRequest(http.MethodPost, srv.URL+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "text/plain")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		out, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		var e model.APIError
		_ = json.Unmarshal(out, &e)
		if resp.StatusCode != http.StatusForbidden || e.Error != "forbidden" || len(resp.Cookies()) != 0 {
			t.Errorf("%s without the client header: %d %s, cookies %v", path, resp.StatusCode, out, resp.Cookies())
		}
		if status, _, _ := callClient(t, srv, path, body); status == http.StatusForbidden {
			t.Errorf("%s with the client header: 403", path)
		}
	}
}

// Audit S-016 : la connexion compte ses essais par nom d'utilisateur, quelle que soit l'adresse : des essais répartis
// sur de nombreuses adresses restent freinés. Le nom se compare sans casse ; un autre nom garde son compteur.
func TestLogin_LimitedPerUsername(t *testing.T) {
	cfg := testutil.TestConfig()
	cfg.LoginRateLimit = 3
	cfg.TrustedProxy = true
	srv := testutil.NewTestServerFromHandler(testutil.NewTestHandlerWithConfig(&testutil.MockStore{}, cfg))
	defer srv.Close()
	try := func(name string, from int) *http.Response {
		t.Helper()
		body, _ := json.Marshal(model.LoginRequest{Username: name, Password: "x"})
		req, _ := http.NewRequest(http.MethodPost, srv.URL+"/api/v1/auth/login", bytes.NewReader(body))
		req.Header.Set(handler.ClientHeader, "1")
		req.Header.Set("X-Real-IP", "198.51.100."+strconv.Itoa(from))
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp
	}
	for i, name := range []string{"alice", "Alice", "ALICE"} {
		if resp := try(name, i+1); resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("attempt %d: %d, want 401", i+1, resp.StatusCode)
		}
	}
	if resp := try("alice", 9); resp.StatusCode != http.StatusTooManyRequests || resp.Header.Get("Retry-After") == "" {
		t.Errorf("4th attempt on the same name from a new address: %d, want 429 with Retry-After", resp.StatusCode)
	}
	if resp := try("bob", 10); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("another name: %d, want 401", resp.StatusCode)
	}
}
