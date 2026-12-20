package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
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
	resp, err := http.Post(srv.URL+"/api/v1/auth/login", "application/json", bytes.NewReader(body))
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
	resp, err := http.Post(srv.URL+"/api/v1/auth/login", "application/json", bytes.NewReader(body))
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
	resp, err := http.Post(srv.URL+"/api/v1/auth/login", "application/json", bytes.NewReader(body))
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
	resp, err := http.Post(srv.URL+"/api/v1/auth/login", "application/json", bytes.NewReader(body))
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
		ConsumeRefreshTokenFn: func(_ context.Context, tokenHash string) (uuid.UUID, error) {
			consumed = append(consumed, tokenHash)
			return testutil.UserID, nil
		},
		GetUserByIDFn: func(_ context.Context, id uuid.UUID) (*model.User, error) {
			if id == testutil.UserID {
				return testutil.RegularUser(), nil
			}
			return nil, store.ErrNotFound
		},
		CreateRefreshTokenFn: func(_ context.Context, userID uuid.UUID, tokenHash string, _ time.Time) error {
			created = append(created, tokenHash)
			return nil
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

// A session that no longer opens (unknown token, deleted or disabled account) answers 401 and loses its cookie.
func TestRefresh_ClosedSessions(t *testing.T) {
	at := time.Now()
	for name, mock := range map[string]*testutil.MockStore{
		"jeton inconnu": {}, // ConsumeRefreshToken → ErrNotFound by default
		"compte supprimé": {
			ConsumeRefreshTokenFn: func(context.Context, string) (uuid.UUID, error) { return testutil.UserID, nil },
		},
		"compte désactivé": {
			ConsumeRefreshTokenFn: func(context.Context, string) (uuid.UUID, error) { return testutil.UserID, nil },
			GetUserByIDFn: func(context.Context, uuid.UUID) (*model.User, error) {
				u := testutil.RegularUser()
				u.DisabledAt = &at
				return u, nil
			},
		},
	} {
		srv := testutil.NewTestServer(mock)
		resp := postSession(t, srv, "/api/v1/auth/refresh", "whatever", false)
		if c := cookieOf(resp); resp.StatusCode != http.StatusUnauthorized ||
			(name != "compte supprimé" && (c == nil || c.MaxAge >= 0)) {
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

// --- Rate limiting ---

func TestLogin_RateLimited(t *testing.T) {
	cfg := testutil.TestConfig()
	cfg.LoginRateLimit = 3
	srv := testutil.NewTestServerFromHandler(testutil.NewTestHandlerWithConfig(&testutil.MockStore{}, cfg))
	defer srv.Close()

	body, _ := json.Marshal(model.LoginRequest{Username: "ghost", Password: "x"})
	var last *http.Response
	for i := 0; i < 4; i++ {
		resp, err := http.Post(srv.URL+"/api/v1/auth/login", "application/json", bytes.NewReader(body))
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
		resp, err := http.Post(srv.URL+"/api/v1/auth/login", "application/json", bytes.NewReader(login))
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
	for i := 0; i < 2; i++ {
		postSession(t, srv, "/api/v1/auth/refresh", "unknown", false)
	}
	resp = postSession(t, srv, "/api/v1/auth/refresh", "unknown", false)
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Errorf("refresh keeps its own limit: %d, want 429", resp.StatusCode)
	}
}
