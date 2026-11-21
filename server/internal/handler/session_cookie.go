package handler

import (
	"net/http"
	"time"
)

// The refresh token lives in a cookie that only the server reads (Phase 8, lot 5b; decision 12): HttpOnly, so no
// script of the page can read it, Secure, SameSite=Strict, and scoped to /api/v1/auth. The access token, short-lived,
// stays in the memory of the page.
const (
	refreshCookiePath = "/api/v1/auth"
	// ClientHeader is required by /auth/refresh and /auth/logout besides the cookie: a form of another site cannot set
	// it, on top of SameSite=Strict (CSRF).
	ClientHeader = "X-Colec-Client"
)

// refreshCookie is the session cookie, holding token for maxAge seconds (negative: deleted).
func refreshCookie(token string, maxAge int) *http.Cookie {
	return &http.Cookie{
		Name:     "__Secure-colec_refresh",
		Value:    token,
		Path:     refreshCookiePath,
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteStrictMode,
	}
}

func setRefreshCookie(w http.ResponseWriter, token string, ttl time.Duration) {
	http.SetCookie(w, refreshCookie(token, int(ttl.Seconds())))
}

func clearRefreshCookie(w http.ResponseWriter) {
	http.SetCookie(w, refreshCookie("", -1))
}

// sessionToken reads the refresh token of /auth/refresh and /auth/logout: the cookie, sent with the client header.
// It answers itself (403 without the header, 401 without a cookie) and returns false when either lacks.
func sessionToken(w http.ResponseWriter, r *http.Request) (string, bool) {
	if r.Header.Get(ClientHeader) == "" {
		respondError(w, http.StatusForbidden, "forbidden", "the "+ClientHeader+" header is required")
		return "", false
	}
	c, err := r.Cookie(refreshCookie("", 0).Name)
	if err != nil || c.Value == "" {
		respondError(w, http.StatusUnauthorized, "unauthorized", "no session")
		return "", false
	}
	return c.Value, true
}
