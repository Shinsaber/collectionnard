// Package middleware holds the chi middlewares of the API: JWT authentication
// (Authenticate, OptionalAuthenticate), role checks (RequireAdmin, RequireRole),
// the per-IP rate limiter of /auth/*, the trusted-proxy real IP and the request logger.
package middleware

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
)

type contextKey string

const (
	UserIDKey       contextKey = "user_id"
	RoleKey         contextKey = "role"
	TermsPendingKey contextKey = "terms_pending"
)

// Issuer is the `iss` claim stamped on every access token.
const Issuer = "collectionnard"

// leeway absorbs small clock drifts between the issuer and the verifier.
const leeway = 30 * time.Second

func GetUserID(ctx context.Context) uuid.UUID {
	id, _ := ctx.Value(UserIDKey).(uuid.UUID)
	return id
}

func GetRole(ctx context.Context) string {
	role, _ := ctx.Value(RoleKey).(string)
	return role
}

// TermsPending tells whether the account of the request has a version of the
// terms to accept before it writes again (audit S-026).
func TermsPending(ctx context.Context) bool {
	pending, _ := ctx.Value(TermsPendingKey).(bool)
	return pending
}

// Claims are the JWT claims carried by an access token.
type Claims struct {
	jwt.RegisteredClaims
	Role string `json:"role"`
}

// ErrNoAccount is what a SessionLookup answers for a token whose account no
// longer exists (deleted) or never signs in.
var ErrNoAccount = errors.New("no such account")

// SessionLookup reads what Authenticate checks of an account at each request
// (audits S-022 and S-026): the token says who, the database says what that
// account may do now.
type SessionLookup func(ctx context.Context, userID uuid.UUID) (*model.SessionState, error)

// Auth issues and verifies short-lived HS256 access tokens.
type Auth struct {
	secret    []byte
	accessTTL time.Duration
	parser    *jwt.Parser
	sessions  SessionLookup
}

// NewAuth builds an Auth that signs tokens with secret and makes them expire after accessTTL.
func NewAuth(secret string, accessTTL time.Duration) *Auth {
	return &Auth{
		secret:    []byte(secret),
		accessTTL: accessTTL,
		parser: jwt.NewParser(
			jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
			jwt.WithExpirationRequired(),
			jwt.WithIssuer(Issuer),
			jwt.WithLeeway(leeway),
		),
	}
}

// AccessTTL returns the lifetime of the access tokens issued by GenerateToken.
func (a *Auth) AccessTTL() time.Duration {
	return a.accessTTL
}

// UseSessions makes Authenticate read the account of each token at each request
// (handler.New wires the store). Without it, the token alone is trusted until it
// expires: only the tests of this package do without.
func (a *Auth) UseSessions(lookup SessionLookup) {
	a.sessions = lookup
}

// Authenticate verifies the JWT token, reads its account (UseSessions) and
// injects the user, the role of the account and its terms to accept into the
// context. A disabled account answers 401 account_disabled, a deleted one or a
// token issued before a new password (sessions_valid_after) 401 unauthorized:
// none of them waits for the token to expire (audit S-022).
func (a *Auth) Authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		if header == "" {
			writeUnauthorized(w, "missing token")
			return
		}
		tokenStr := strings.TrimPrefix(header, "Bearer ")
		if tokenStr == header {
			writeUnauthorized(w, "Bearer token expected")
			return
		}

		claims, err := a.ParseToken(tokenStr)
		if err != nil {
			writeUnauthorized(w, "invalid or expired token")
			return
		}

		userID, err := uuid.Parse(claims.Subject)
		if err != nil {
			writeUnauthorized(w, "invalid token subject")
			return
		}

		role, termsPending := claims.Role, false
		if a.sessions != nil {
			st, err := a.sessions(r.Context(), userID)
			switch {
			case errors.Is(err, ErrNoAccount):
				writeUnauthorized(w, "no such account")
				return
			case err != nil:
				slog.Error("internal error", "err", err, "method", r.Method, "path", r.URL.Path,
					"request_id", chimiddleware.GetReqID(r.Context()))
				writeError(w, http.StatusInternalServerError, "internal", "internal error")
				return
			case st.Disabled:
				w.Header().Set("WWW-Authenticate", `Bearer realm="collectionnard"`)
				writeError(w, http.StatusUnauthorized, "account_disabled", "account disabled")
				return
			case st.ValidAfter != nil && (claims.IssuedAt == nil || claims.IssuedAt.Before(*st.ValidAfter)):
				writeUnauthorized(w, "session revoked")
				return
			}
			role, termsPending = st.Role, st.TermsPending
		}

		ctx := context.WithValue(r.Context(), UserIDKey, userID)
		ctx = context.WithValue(ctx, RoleKey, role)
		ctx = context.WithValue(ctx, TermsPendingKey, termsPending)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// RequireAdmin rejects non-admin users with 403.
func (a *Auth) RequireAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if GetRole(r.Context()) != "admin" {
			writeError(w, http.StatusForbidden, "forbidden", "admin role required")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// ParseToken verifies signature, algorithm, issuer and expiration of an access token.
func (a *Auth) ParseToken(tokenStr string) (*Claims, error) {
	claims := &Claims{}
	token, err := a.parser.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
		return a.secret, nil
	})
	if err != nil {
		return nil, err
	}
	if !token.Valid {
		return nil, jwt.ErrTokenInvalidClaims
	}
	return claims, nil
}

// GenerateToken creates a signed access token for the given user.
func (a *Auth) GenerateToken(userID uuid.UUID, role string) (string, error) {
	now := time.Now()
	claims := Claims{
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    Issuer,
			Subject:   userID.String(),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(a.accessTTL)),
		},
		Role: role,
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(a.secret)
}

func writeUnauthorized(w http.ResponseWriter, message string) {
	w.Header().Set("WWW-Authenticate", `Bearer realm="collectionnard"`)
	writeError(w, http.StatusUnauthorized, "unauthorized", message)
}

// writeError emits a model.APIError as JSON (same shape as the handler package).
func writeError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(model.APIError{Error: code, Message: message})
}

// OptionalAuthenticate lets anonymous requests through (no user in the
// context, GetUserID returns uuid.Nil) but still rejects an invalid token with
// 401, so that a client with an expired token refreshes it instead of being
// silently served the anonymous view (public routes, P4-2).
func (a *Auth) OptionalAuthenticate(next http.Handler) http.Handler {
	strict := a.Authenticate(next)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") == "" {
			next.ServeHTTP(w, r)
			return
		}
		strict.ServeHTTP(w, r)
	})
}

// RequireRole rejects users whose role is not among roles with 403.
func (a *Auth) RequireRole(roles ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			role := GetRole(r.Context())
			for _, ok := range roles {
				if role == ok {
					next.ServeHTTP(w, r)
					return
				}
			}
			writeError(w, http.StatusForbidden, "forbidden", "role not allowed")
		})
	}
}
