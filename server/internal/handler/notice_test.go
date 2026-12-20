package handler_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/pow"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// Signalement d'un contenu illicite par toute personne (Phase 8, lot 4 : décision 9, DSA art. 16).

// solvedChallenge asks the server for a challenge and solves it, as the browser does.
func solvedChallenge(t *testing.T, srv *httptest.Server) pow.Solution {
	t.Helper()
	status, _, raw := callJSON(t, srv, "GET", "/api/v1/notices/challenge", "", nil)
	var c pow.Challenge
	if err := json.Unmarshal(raw, &c); err != nil || status != http.StatusOK {
		t.Fatalf("challenge: %d %s", status, raw)
	}
	for n := range c.Max {
		if pow.Hash(c.Salt, n) == c.Hash {
			return pow.Solution{Salt: c.Salt, Hash: c.Hash, Expires: c.Expires, Signature: c.Signature, Number: n}
		}
	}
	t.Fatal("unsolvable challenge")
	return pow.Solution{}
}

func validNotice(s pow.Solution) model.NoticeCreate {
	return model.NoticeCreate{
		URL: "https://collection.example.org/u/camille", Category: "harassment",
		Explanation: "Ce profil menace un autre membre.", Name: "Dominique", Email: "dom@example.org",
		GoodFaith: true, Challenge: s,
	}
}

func TestCreateNotice(t *testing.T) {
	var stored model.NoticeCreate
	var hash string
	mock := &testutil.MockStore{
		CreateNoticeFn: func(_ context.Context, in model.NoticeCreate, tokenHash string) error {
			stored, hash = in, tokenHash
			return nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	// Sans jeton : un visiteur signale.
	status, _, raw := callJSON(t, srv, "POST", "/api/v1/notices", "", validNotice(solvedChallenge(t, srv)))
	var receipt model.NoticeReceipt
	_ = json.Unmarshal(raw, &receipt)
	if status != http.StatusCreated || receipt.Token == "" || hash == "" || hash == receipt.Token || stored.Name != "Dominique" {
		t.Fatalf("notice: %d %s (hash %q)", status, raw, hash)
	}

	// Contenu pédopornographique : ni nom ni e-mail exigés (art. 16.2.c).
	anon := validNotice(solvedChallenge(t, srv))
	anon.Category, anon.Name, anon.Email = model.NoticeChildAbuse, "", ""
	if status, _, raw := callJSON(t, srv, "POST", "/api/v1/notices", "", anon); status != http.StatusCreated {
		t.Errorf("anonymous child abuse notice: %d %s", status, raw)
	}

	reused := validNotice(solvedChallenge(t, srv))
	if status, _, _ := callJSON(t, srv, "POST", "/api/v1/notices", "", reused); status != http.StatusCreated {
		t.Fatal("first use of a challenge refused")
	}
	for _, c := range []struct {
		name   string
		edit   func(*model.NoticeCreate)
		status int
		code   string
	}{
		{"défi déjà servi", func(*model.NoticeCreate) {}, 400, "challenge_failed"},
		{"adresse absente", func(n *model.NoticeCreate) { n.URL = "" }, 422, "validation_error"},
		{"adresse hors http", func(n *model.NoticeCreate) { n.URL = "javascript:alert(1)" }, 422, "validation_error"},
		{"catégorie inconnue", func(n *model.NoticeCreate) { n.Category = "rude" }, 422, "validation_error"},
		{"explication trop courte", func(n *model.NoticeCreate) { n.Explanation = "non" }, 422, "validation_error"},
		{"sans nom", func(n *model.NoticeCreate) { n.Name = "" }, 422, "validation_error"},
		{"e-mail invalide", func(n *model.NoticeCreate) { n.Email = "pas-une-adresse" }, 422, "validation_error"},
		{"nom trop long", func(n *model.NoticeCreate) { n.Name = strings.Repeat("a", 201) }, 422, "validation_error"},
		{"sans bonne foi", func(n *model.NoticeCreate) { n.GoodFaith = false }, 422, "validation_error"},
	} {
		n := reused
		c.edit(&n)
		if status, code, raw := callJSON(t, srv, "POST", "/api/v1/notices", "", n); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}
	if status, code, raw := callJSON(t, srv, "POST", "/api/v1/notices", "", "pas un objet"); status != 400 || code != "bad_request" {
		t.Errorf("JSON invalide: %d %s", status, raw)
	}
	forged := validNotice(solvedChallenge(t, srv))
	forged.Challenge.Number = (forged.Challenge.Number + 1) % 50000
	if status, code, raw := callJSON(t, srv, "POST", "/api/v1/notices", "", forged); status != 400 || code != "challenge_failed" {
		t.Errorf("wrong number: %d %s", status, raw)
	}
}

func TestNoticeRoutesAreRateLimited(t *testing.T) {
	cfg := testutil.TestConfig()
	cfg.LoginRateLimit = 2
	srv := testutil.NewTestServerFromHandler(testutil.NewTestHandlerWithConfig(&testutil.MockStore{}, cfg))
	defer srv.Close()
	var last int
	for range 3 {
		last, _, _ = callJSON(t, srv, "GET", "/api/v1/notices/challenge", "", nil)
	}
	if last != http.StatusTooManyRequests {
		t.Errorf("third challenge within a minute: %d, want 429", last)
	}
}

func TestGetNoticeStatus(t *testing.T) {
	decision := "Avis masqué : il menaçait un membre."
	mock := &testutil.MockStore{
		NoticeStatusByTokenFn: func(_ context.Context, hash string) (*model.NoticeStatus, error) {
			if hash == "" {
				return nil, store.ErrNotFound
			}
			return &model.NoticeStatus{Category: "harassment", Status: model.ReportActioned, Decision: &decision, CreatedAt: time.Now()}, nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	status, _, raw := callJSON(t, srv, "GET", "/api/v1/notices/status", "", nil, "X-Token", "tok")
	var st model.NoticeStatus
	_ = json.Unmarshal(raw, &st)
	if status != http.StatusOK || st.Decision == nil || *st.Decision != decision {
		t.Fatalf("status: %d %s", status, raw)
	}
	if status, code, raw := callJSON(t, srv, "GET", "/api/v1/notices/status", "", nil); status != 400 || code != "bad_request" {
		t.Errorf("no token: %d %s", status, raw)
	}
	mock.NoticeStatusByTokenFn = nil
	if status, code, raw := callJSON(t, srv, "GET", "/api/v1/notices/status", "", nil, "X-Token", "inconnu"); status != 404 || code != "not_found" {
		t.Errorf("unknown token: %d %s", status, raw)
	}
}

func TestModerateNotices(t *testing.T) {
	id := uuid.New()
	var gotStatus string
	var gotBy uuid.UUID
	mock := &testutil.MockStore{
		ListNoticesFn: func(_ context.Context, status string, _ model.Pagination) ([]model.Notice, int, error) {
			gotStatus = status
			return []model.Notice{{ID: id, Category: "privacy", Status: model.ReportOpen}}, 1, nil
		},
		DecideNoticeFn: func(_ context.Context, nid, by uuid.UUID, in model.NoticeDecision) (*model.Notice, error) {
			gotBy = by
			switch nid {
			case id:
				return &model.Notice{ID: nid, Status: in.Status, Decision: &in.Decision}, nil
			case testutil.UserID:
				return nil, store.ErrConflict
			}
			return nil, store.ErrNotFound
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	if status, _, raw := callJSON(t, srv, "GET", "/api/v1/moderation/notices?status=open", testutil.ModeratorToken(), nil); status != http.StatusOK || gotStatus != "open" {
		t.Fatalf("list: %d %s", status, raw)
	}
	decide := model.NoticeDecision{Status: model.ReportDismissed, Decision: "Le contenu ne relève d'aucune catégorie illicite."}
	if status, _, raw := callJSON(t, srv, "POST", "/api/v1/moderation/notices/"+id.String()+"/decide", testutil.ModeratorToken(), decide); status != http.StatusOK || gotBy != testutil.ModeratorID {
		t.Fatalf("decide: %d %s", status, raw)
	}
	for _, c := range []struct {
		name, method, path, token string
		body                      any
		status                    int
		code                      string
	}{
		{"liste sans jeton", "GET", "/api/v1/moderation/notices", "", nil, 401, "unauthorized"},
		{"liste par un membre", "GET", "/api/v1/moderation/notices", testutil.UserToken(), nil, 403, "forbidden"},
		{"état inconnu", "GET", "/api/v1/moderation/notices?status=lost", testutil.ModeratorToken(), nil, 400, "bad_request"},
		{"décision par un membre", "POST", "/api/v1/moderation/notices/" + id.String() + "/decide", testutil.UserToken(), decide, 403, "forbidden"},
		{"identifiant invalide", "POST", "/api/v1/moderation/notices/x/decide", testutil.ModeratorToken(), decide, 400, "bad_request"},
		{"état refusé", "POST", "/api/v1/moderation/notices/" + id.String() + "/decide", testutil.ModeratorToken(), model.NoticeDecision{Status: "open", Decision: "x"}, 422, "validation_error"},
		{"sans motifs", "POST", "/api/v1/moderation/notices/" + id.String() + "/decide", testutil.ModeratorToken(), model.NoticeDecision{Status: model.ReportActioned}, 422, "validation_error"},
		{"déjà décidé", "POST", "/api/v1/moderation/notices/" + testutil.UserID.String() + "/decide", testutil.ModeratorToken(), decide, 409, "notice_state"},
		{"inconnu", "POST", "/api/v1/moderation/notices/" + uuid.NewString() + "/decide", testutil.ModeratorToken(), decide, 404, "not_found"},
		{"JSON invalide", "POST", "/api/v1/moderation/notices/" + id.String() + "/decide", testutil.ModeratorToken(), "x", 400, "bad_request"},
	} {
		if status, code, raw := callJSON(t, srv, c.method, c.path, c.token, c.body); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}
	mock.ListNoticesFn = func(context.Context, string, model.Pagination) ([]model.Notice, int, error) {
		return nil, 0, errors.New("database down")
	}
	if status, code, raw := callJSON(t, srv, "GET", "/api/v1/moderation/notices", testutil.AdminToken(), nil); status != 500 || code != "internal" {
		t.Errorf("store failure: %d %s", status, raw)
	}
}
