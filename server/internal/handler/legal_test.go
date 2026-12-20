package handler_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// Textes légaux et acceptation des conditions (Phase 8, lot 1).

func TestGetLegalDocument(t *testing.T) {
	var gotKind string
	var gotVersion int
	mock := &testutil.MockStore{
		GetLegalDocumentFn: func(_ context.Context, kind string, version int) (*model.LegalDocument, error) {
			gotKind, gotVersion = kind, version
			if kind == model.LegalPrivacy {
				return nil, store.ErrNotFound
			}
			return &model.LegalDocument{Kind: kind, Version: 3, Body: map[string]string{"fr": "## Éditeur"}, PublishedAt: time.Now()}, nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	// Sans jeton : un visiteur lit les textes.
	status, _, raw := callJSON(t, srv, "GET", "/api/v1/legal/terms", "", nil)
	var doc model.LegalDocument
	_ = json.Unmarshal(raw, &doc)
	if status != http.StatusOK || doc.Version != 3 || doc.Body["fr"] != "## Éditeur" || gotKind != "terms" || gotVersion != 0 {
		t.Fatalf("last version: %d %s (kind %q, version %d)", status, raw, gotKind, gotVersion)
	}
	if status, _, raw := callJSON(t, srv, "GET", "/api/v1/legal/legal_notice?version=2", "", nil); status != http.StatusOK || gotVersion != 2 {
		t.Errorf("past version: %d %s (version %d)", status, raw, gotVersion)
	}
	for _, c := range []struct {
		path   string
		status int
		code   string
	}{
		{"/api/v1/legal/cookies", 404, "not_found"},
		{"/api/v1/legal/privacy", 404, "not_found"},
		{"/api/v1/legal/terms?version=0", 400, "bad_request"},
		{"/api/v1/legal/terms?version=deux", 400, "bad_request"},
	} {
		if status, code, raw := callJSON(t, srv, "GET", c.path, "", nil); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.path, status, raw)
		}
	}
}

func TestPublishLegalDocument(t *testing.T) {
	var got model.LegalDocumentCreate
	var gotBy uuid.UUID
	mock := &testutil.MockStore{
		PublishLegalDocumentFn: func(_ context.Context, kind string, in model.LegalDocumentCreate, by uuid.UUID) (*model.LegalDocument, error) {
			got, gotBy = in, by
			if in.Body["fr"] == "en même temps" {
				return nil, store.ErrConflict
			}
			return &model.LegalDocument{Kind: kind, Version: 1, Body: in.Body, RequiresAcceptance: in.RequiresAcceptance}, nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	body := model.LegalDocumentCreate{Body: map[string]string{"fr": "## Règles", "en": "## Rules"}, RequiresAcceptance: true}
	status, _, raw := callJSON(t, srv, "POST", "/api/v1/legal/terms", testutil.AdminToken(), body)
	if status != http.StatusCreated || !got.RequiresAcceptance || gotBy != testutil.AdminID {
		t.Fatalf("publish terms: %d %s (by %s)", status, raw, gotBy)
	}
	// Seules les conditions demandent une acceptation.
	if status, _, raw := callJSON(t, srv, "POST", "/api/v1/legal/privacy", testutil.AdminToken(), body); status != http.StatusCreated || got.RequiresAcceptance {
		t.Errorf("privacy must not require acceptance: %d %s", status, raw)
	}

	text := func(fr string) model.LegalDocumentCreate {
		return model.LegalDocumentCreate{Body: map[string]string{"fr": fr}}
	}
	for _, c := range []struct {
		name, path, token string
		body              any
		status            int
		code              string
	}{
		{"sans jeton", "/api/v1/legal/terms", "", body, 401, "unauthorized"},
		{"membre", "/api/v1/legal/terms", testutil.UserToken(), body, 403, "forbidden"},
		{"modérateur", "/api/v1/legal/terms", testutil.ModeratorToken(), body, 403, "forbidden"},
		{"sorte inconnue", "/api/v1/legal/cookies", testutil.AdminToken(), body, 404, "not_found"},
		{"JSON invalide", "/api/v1/legal/terms", testutil.AdminToken(), "pas un objet", 400, "bad_request"},
		{"corps vide", "/api/v1/legal/terms", testutil.AdminToken(), model.LegalDocumentCreate{}, 422, "validation_error"},
		{"langue inconnue", "/api/v1/legal/terms", testutil.AdminToken(), model.LegalDocumentCreate{Body: map[string]string{"de": "Text"}}, 422, "validation_error"},
		{"texte vide", "/api/v1/legal/terms", testutil.AdminToken(), text("  \n"), 422, "validation_error"},
		{"texte trop long", "/api/v1/legal/terms", testutil.AdminToken(), text(strings.Repeat("é", model.MaxLegalText+1)), 422, "validation_error"},
		{"publiée en même temps", "/api/v1/legal/terms", testutil.AdminToken(), text("en même temps"), 409, "conflict"},
	} {
		if status, code, raw := callJSON(t, srv, "POST", c.path, c.token, c.body); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}
}

func TestAcceptTerms(t *testing.T) {
	var gotUser uuid.UUID
	var gotVersion int
	mock := &testutil.MockStore{
		AcceptTermsFn: func(_ context.Context, userID uuid.UUID, version int) error {
			gotUser, gotVersion = userID, version
			switch version {
			case 1:
				return store.ErrConflict
			case 9:
				return errors.New("database down")
			}
			return nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	if status, _, raw := callJSON(t, srv, "POST", "/api/v1/me/terms", testutil.UserToken(), model.TermsAcceptance{Version: 2}); status != http.StatusNoContent || gotUser != testutil.UserID || gotVersion != 2 {
		t.Fatalf("accept: %d %s", status, raw)
	}
	for _, c := range []struct {
		name, token string
		body        any
		status      int
		code        string
	}{
		{"sans jeton", "", model.TermsAcceptance{Version: 2}, 401, "unauthorized"},
		{"sans version", testutil.UserToken(), model.TermsAcceptance{}, 400, "bad_request"},
		{"version dépassée", testutil.UserToken(), model.TermsAcceptance{Version: 1}, 409, "terms_outdated"},
		{"panne", testutil.UserToken(), model.TermsAcceptance{Version: 9}, 500, "internal"},
	} {
		if status, code, raw := callJSON(t, srv, "POST", "/api/v1/me/terms", c.token, c.body); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}
}

func TestRegisterAcceptsTerms(t *testing.T) {
	var gotTerms *int
	mock := &testutil.MockStore{
		TermsStatusFn: func(context.Context) (model.TermsStatus, error) {
			return model.TermsStatus{Latest: 3, Required: 2}, nil
		},
		RegisterWithInvitationFn: func(_ context.Context, _, username, email, _ string, terms *int) (*model.User, error) {
			gotTerms = terms
			return &model.User{ID: uuid.New(), Username: username, Email: email, Role: model.RoleUser}, nil
		},
	}
	noTokens(mock)
	srv := serverWith(mock, false)
	defer srv.Close()

	v := func(n int) *int { return &n }
	req := func(terms *int) model.RegisterRequest {
		return model.RegisterRequest{Token: "tok", Username: "camille", Email: "camille@example.org", Password: "longenough", TermsVersion: terms}
	}
	for _, accepted := range []int{2, 3} {
		if status, _, raw := callJSON(t, srv, "POST", "/api/v1/auth/register", "", req(v(accepted))); status != http.StatusOK || gotTerms == nil || *gotTerms != accepted {
			t.Errorf("terms %d: %d %s", accepted, status, raw)
		}
	}
	for _, c := range []struct {
		name   string
		terms  *int
		status int
		code   string
	}{
		{"conditions non acceptées", nil, 400, "terms_required"},
		{"version antérieure à celle qu'il faut accepter", v(1), 409, "terms_outdated"},
		{"version inconnue", v(4), 409, "terms_outdated"},
	} {
		if status, code, raw := callJSON(t, srv, "POST", "/api/v1/auth/register", "", req(c.terms)); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}

	// Instance sans conditions publiées : rien à accepter, la version envoyée est ignorée.
	mock.TermsStatusFn = nil
	if status, _, raw := callJSON(t, srv, "POST", "/api/v1/auth/register", "", req(v(1))); status != http.StatusOK || gotTerms != nil {
		t.Errorf("no terms: %d %s (terms %v)", status, raw, gotTerms)
	}
	mock.TermsStatusFn = func(context.Context) (model.TermsStatus, error) {
		return model.TermsStatus{}, errors.New("database down")
	}
	if status, code, raw := callJSON(t, srv, "POST", "/api/v1/auth/register", "", req(v(1))); status != 500 || code != "internal" {
		t.Errorf("status failure: %d %s", status, raw)
	}
}

func TestPendingTermsInSignInAnswers(t *testing.T) {
	pending := 4
	var fail bool
	mock := &testutil.MockStore{
		GetUserByIDFn: func(context.Context, uuid.UUID) (*model.User, error) { return testutil.AdminUser(), nil },
		PendingTermsVersionFn: func(_ context.Context, id uuid.UUID) (*int, error) {
			if fail {
				return nil, errors.New("database down")
			}
			return &pending, nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	status, _, raw := callJSON(t, srv, "GET", "/api/v1/auth/me", testutil.AdminToken(), nil)
	var me model.User
	_ = json.Unmarshal(raw, &me)
	if status != http.StatusOK || me.PendingTermsVersion == nil || *me.PendingTermsVersion != 4 {
		t.Fatalf("me: %d %s", status, raw)
	}
	fail = true
	if status, code, raw := callJSON(t, srv, "GET", "/api/v1/auth/me", testutil.AdminToken(), nil); status != 500 || code != "internal" {
		t.Errorf("me, failure: %d %s", status, raw)
	}
}

// Phase 8, lot 1b : la licence du catalogue (CATALOG_LICENSE) est écrite dans son export.
func TestCatalogExportCarriesLicense(t *testing.T) {
	mock := &testutil.MockStore{
		ExportCatalogFn: func(context.Context) (*model.CatalogExport, error) {
			return &model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion}, nil
		},
	}
	for _, license := range []string{"", "CC-BY-SA-4.0"} {
		cfg := testutil.TestConfig()
		cfg.CatalogLicense = license
		srv := testutil.NewTestServerFromHandler(testutil.NewTestHandlerWithConfig(mock, cfg))
		_, _, raw := callJSON(t, srv, "GET", "/api/v1/export", testutil.AdminToken(), nil)
		srv.Close()
		var cat model.CatalogExport
		if err := json.Unmarshal(raw, &cat); err != nil || cat.License != license {
			t.Errorf("licence %q: %v %s", license, err, raw)
		}
	}
}
