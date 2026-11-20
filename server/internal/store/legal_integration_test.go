//go:build integration

package store_test

import (
	"errors"
	"testing"
	"time"

	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Legal documents (Phase 8, lot 1): versions numbered per kind, the last one
// read by default, past ones kept; the terms ask members to accept again only
// for a version that requires it.
func TestLegalDocuments(t *testing.T) {
	st := freshStore(t, "colec_test_legal")
	admin, err := st.CreateUser(ctx, "root", "root@example.org", "x", model.RoleAdmin)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.GetLegalDocument(ctx, model.LegalTerms, 0); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("nothing published: %v", err)
	}
	body := map[string]string{"fr": "## Règles\n\nÀ respecter.", "en": "## Rules"}
	v1, err := st.PublishLegalDocument(ctx, model.LegalTerms, model.LegalDocumentCreate{Body: body, RequiresAcceptance: true}, admin.ID)
	if err != nil || v1.Version != 1 || v1.Body["fr"] != body["fr"] || !v1.RequiresAcceptance || v1.PublishedAt.IsZero() {
		t.Fatalf("v1: %v %+v", err, v1)
	}
	// Une autre sorte a sa propre numérotation.
	if n, err := st.PublishLegalDocument(ctx, model.LegalNotice, model.LegalDocumentCreate{Body: body}, admin.ID); err != nil || n.Version != 1 {
		t.Fatalf("notice: %v %+v", err, n)
	}
	// Migration 032 : « Sources et licences » est une sorte de texte comme les autres.
	if s, err := st.PublishLegalDocument(ctx, model.LegalSources, model.LegalDocumentCreate{Body: body}, admin.ID); err != nil || s.Version != 1 {
		t.Fatalf("sources: %v %+v", err, s)
	}
	v2, err := st.PublishLegalDocument(ctx, model.LegalTerms, model.LegalDocumentCreate{Body: map[string]string{"fr": "v2"}}, admin.ID)
	if err != nil || v2.Version != 2 || v2.RequiresAcceptance {
		t.Fatalf("v2: %v %+v", err, v2)
	}
	if last, err := st.GetLegalDocument(ctx, model.LegalTerms, 0); err != nil || last.Version != 2 || last.Body["fr"] != "v2" {
		t.Errorf("last: %v %+v", err, last)
	}
	if past, err := st.GetLegalDocument(ctx, model.LegalTerms, 1); err != nil || past.Body["en"] != "## Rules" {
		t.Errorf("past version: %v %+v", err, past)
	}
	if _, err := st.GetLegalDocument(ctx, model.LegalTerms, 3); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown version: %v", err)
	}
	if status, err := st.TermsStatus(ctx); err != nil || status != (model.TermsStatus{Latest: 2, Required: 1}) {
		t.Errorf("status: %v %+v", err, status)
	}
}

// A member accepts the terms at sign-up or later; a new version that requires
// acceptance asks again, a minor one does not.
func TestTermsAcceptance(t *testing.T) {
	st := freshStore(t, "colec_test_terms")
	admin, err := st.CreateUser(ctx, "root", "root@example.org", "x", model.RoleAdmin)
	if err != nil {
		t.Fatal(err)
	}
	pending := func(t *testing.T, id string, want int) {
		t.Helper()
		u, _, _ := st.GetUserByUsername(ctx, id)
		got, err := st.PendingTermsVersion(ctx, u.ID)
		switch {
		case err != nil:
			t.Errorf("%s: %v", id, err)
		case want == 0 && got != nil:
			t.Errorf("%s: nothing to accept, got %d", id, *got)
		case want != 0 && (got == nil || *got != want):
			t.Errorf("%s: version %d to accept, got %v", id, want, got)
		}
	}
	publish := func(requires bool) {
		t.Helper()
		if _, err := st.PublishLegalDocument(ctx, model.LegalTerms, model.LegalDocumentCreate{Body: map[string]string{"fr": "conditions"}, RequiresAcceptance: requires}, admin.ID); err != nil {
			t.Fatal(err)
		}
	}

	pending(t, "root", 0) // aucune condition publiée
	publish(true)         // v1
	pending(t, "root", 1)

	// Inscription avec acceptation de la v1 : rien à accepter.
	if _, err := st.CreateInvitation(ctx, "hash-terms", admin.ID, model.RoleUser, "", time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	one := 1
	if _, err := st.RegisterWithInvitation(ctx, "hash-terms", "camille", "camille@example.org", "pw", &one); err != nil {
		t.Fatal(err)
	}
	pending(t, "camille", 0)

	publish(false) // v2, correction de forme
	pending(t, "camille", 0)
	pending(t, "root", 2) // doit toujours accepter, et lit la dernière version

	if err := st.AcceptTerms(ctx, admin.ID, 3); !errors.Is(err, store.ErrConflict) {
		t.Errorf("unknown version: %v", err)
	}
	if err := st.AcceptTerms(ctx, admin.ID, 2); err != nil {
		t.Fatal(err)
	}
	pending(t, "root", 0)

	publish(true) // v3, changement important
	pending(t, "root", 3)
	pending(t, "camille", 3)
	if err := st.AcceptTerms(ctx, admin.ID, 2); !errors.Is(err, store.ErrConflict) {
		t.Errorf("version older than the one to accept: %v", err)
	}
	if err := st.AcceptTerms(ctx, admin.ID, 3); err != nil {
		t.Fatal(err)
	}
	pending(t, "root", 0)
}
