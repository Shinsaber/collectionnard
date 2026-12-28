package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
	"golang.org/x/crypto/bcrypt"
)

// Conservation (Phase 8, lot 3) : la tâche applique les durées de la décision 7 à la base et aux journaux de
// LOG_DIR ; un échec de l'une ne retient pas l'autre.
func TestRunRetention(t *testing.T) {
	cfg := testutil.TestConfig()
	cfg.LogDir = t.TempDir()
	cfg.LogRetention = 183 * 24 * time.Hour
	old := time.Now().Add(-200 * 24 * time.Hour)
	for _, name := range []string{"server-old.log", "server-today.log"} {
		path := filepath.Join(cfg.LogDir, name)
		if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		if name == "server-old.log" {
			_ = os.Chtimes(path, old, old)
		}
	}
	var mu sync.Mutex
	var calls []time.Time
	mock := &testutil.MockStore{
		PurgeExpiredFn: func(_ context.Context, now time.Time) (map[string]int64, error) {
			mu.Lock()
			defer mu.Unlock()
			calls = append(calls, now)
			if len(calls) == 1 {
				return nil, errors.New("database down")
			}
			return map[string]int64{"notifications_read": 3}, nil
		},
	}
	h := testutil.NewTestHandlerWithConfig(mock, cfg)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { h.RunRetention(ctx, 10*time.Millisecond); close(done) }()

	deadline := time.Now().Add(3 * time.Second)
	for {
		mu.Lock()
		n := len(calls)
		mu.Unlock()
		if _, err := os.Stat(filepath.Join(cfg.LogDir, "server-old.log")); os.IsNotExist(err) && n >= 2 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("after %d passes, the old log is still there", n)
		}
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Error("RunRetention did not stop with the context")
	}
	if _, err := os.Stat(filepath.Join(cfg.LogDir, "server-today.log")); err != nil {
		t.Errorf("a recent log was removed: %v", err)
	}
	mu.Lock()
	defer mu.Unlock()
	if time.Since(calls[0]) > time.Minute {
		t.Errorf("the purge must run at the present time, got %s", calls[0])
	}
}

// Décision 6 : ce qu'un membre rend public laisse une trace d'identification (compte, opération, contenu,
// adresse IP) ; une trace qui ne s'écrit pas ne fait pas échouer la requête.
func TestContentLeavesATrace(t *testing.T) {
	var mu sync.Mutex
	var traces []model.Trace
	fail := false
	mock := &testutil.MockStore{
		RecordTraceFn: func(_ context.Context, tr model.Trace) error {
			mu.Lock()
			defer mu.Unlock()
			if fail {
				return errors.New("database down")
			}
			traces = append(traces, tr)
			return nil
		},
		UpdateProfileFn: func(_ context.Context, id uuid.UUID, _ model.ProfileUpdate) (*model.User, error) {
			return &model.User{ID: id, Username: "camille"}, nil
		},
		RegisterWithInvitationFn: func(_ context.Context, _, username, email, _ string, _ *int, _ bool) (*model.User, error) {
			if username == "pris" {
				return nil, store.ErrConflict
			}
			return &model.User{ID: testutil.UserID, Username: username, Email: email, Role: model.RoleUser}, nil
		},
	}
	noTokens(mock)
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	if status, _, raw := callJSON(t, srv, "PUT", "/api/v1/me/profile", testutil.UserToken(), model.ProfileUpdate{Bio: "Collectionne."}); status != http.StatusOK {
		t.Fatalf("profile: %d %s", status, raw)
	}
	register := func(name string) int {
		status, _, _ := callClient(t, srv, "/api/v1/auth/register",
			model.RegisterRequest{Token: "tok", Username: name, Email: name + "@example.org", Password: "longenough"})
		return status
	}
	if status := register("camille"); status != http.StatusOK {
		t.Fatalf("register: %d", status)
	}
	if status := register("pris"); status != http.StatusConflict {
		t.Fatalf("refused register: %d", status)
	}
	mu.Lock()
	got := append([]model.Trace(nil), traces...)
	mu.Unlock()
	want := []model.Trace{
		{UserID: testutil.UserID, Operation: model.TraceProfile, Action: model.TraceUpdate, ContentRef: testutil.UserID.String(), IP: "127.0.0.1"},
		{UserID: testutil.UserID, Operation: model.TraceAccount, Action: model.TraceCreate, ContentRef: testutil.UserID.String(), IP: "127.0.0.1"},
	}
	if len(got) != len(want) || got[0] != want[0] || got[1] != want[1] {
		t.Errorf("traces: %+v, want %+v (a refused request leaves none)", got, want)
	}

	mu.Lock()
	fail = true
	mu.Unlock()
	if status, _, raw := callJSON(t, srv, "PUT", "/api/v1/me/profile", testutil.UserToken(), model.ProfileUpdate{}); status != http.StatusOK {
		t.Errorf("a trace that fails must not fail the request: %d %s", status, raw)
	}
}

// Décret n° 2021-1362, art. 7 (Phase 8, lot 7) : les modifications et les suppressions d'un contenu laissent leur
// trace, comme ses créations, avec leur nature ; de même les écritures du catalogue par un contributeur ou un admin.
// Une écriture refusée ou simulée n'en laisse aucune.
func TestWritesLeaveATraceWithTheirNature(t *testing.T) {
	var mu sync.Mutex
	var traces []model.Trace
	itemType := testutil.SampleItemType()
	item := testutil.SampleItem()
	reviewID, commentID, articleID, proposalID := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	relationID, memberID := uuid.New(), uuid.New()
	hash, err := bcrypt.GenerateFromPassword([]byte("secret"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	created := time.Now()
	reviewDates := []time.Time{created, created.Add(time.Minute)} // créé, puis remplacé
	proposal := &model.Proposal{ID: proposalID, AuthorID: testutil.UserID, Kind: model.ProposalCatalog,
		Status: model.ProposalPending, Payload: &model.CatalogExport{Items: []model.ExportItem{{ID: item.ID}}}}
	relation := &model.ItemRelation{ID: relationID, RelationType: &model.RelationType{
		AttributesSchema: json.RawMessage(`{"type":"object"}`)}}
	report := func(dryRun bool) *model.ImportReport {
		rep := model.NewImportReport(dryRun)
		rep.Applied = !dryRun
		rep.Counts[model.EntityItems].Created, rep.Counts[model.EntityRelations].Updated = 1, 1
		return rep
	}
	mock := &testutil.MockStore{
		RecordTraceFn: func(_ context.Context, tr model.Trace) error {
			mu.Lock()
			defer mu.Unlock()
			traces = append(traces, tr)
			return nil
		},
		GetItemReviewTypeFn: func(context.Context, uuid.UUID) (*model.ReviewType, error) { return comicReviewType(), nil },
		PutReviewFn: func(_ context.Context, itemID, _ uuid.UUID, in model.ReviewWrite) (*model.Review, error) {
			updated := reviewDates[0]
			reviewDates = reviewDates[1:]
			return &model.Review{ID: reviewID, ItemID: itemID, Rating: in.Rating, CreatedAt: created, UpdatedAt: updated}, nil
		},
		DeleteReviewFn: func(context.Context, uuid.UUID, uuid.UUID) (uuid.UUID, error) { return reviewID, nil },
		DeleteCommentFn: func(_ context.Context, id, _ uuid.UUID) error {
			if id != commentID {
				return store.ErrNotFound
			}
			return nil
		},
		DeleteArticleFn:       func(context.Context, uuid.UUID, uuid.UUID) error { return nil },
		GetProposalFn:         func(context.Context, uuid.UUID) (*model.Proposal, error) { return proposal, nil },
		WithdrawProposalFn:    func(context.Context, uuid.UUID) (*model.Proposal, error) { return proposal, nil },
		GetUserPasswordHashFn: func(context.Context, uuid.UUID) (string, error) { return string(hash), nil },
		DeleteAccountFn:       func(context.Context, uuid.UUID, bool, bool) error { return nil },
		GetItemTypeFn:         func(context.Context, uuid.UUID) (*model.ItemType, error) { return itemType, nil },
		GetItemFn:             func(context.Context, uuid.UUID) (*model.Item, error) { return item, nil },
		CreateItemFn:          func(context.Context, model.ItemCreate) (*model.Item, error) { return item, nil },
		UpdateItemFn:          func(context.Context, uuid.UUID, model.ItemUpdate) (*model.Item, error) { return item, nil },
		DeleteItemFn:          func(context.Context, uuid.UUID) error { return nil },
		GetItemVersionFn: func(context.Context, uuid.UUID, int) (json.RawMessage, error) {
			return json.RawMessage(`{"titre":"Breaking Bad"}`), nil
		},
		GetRelationTypeFn: func(context.Context, uuid.UUID) (*model.RelationType, error) {
			return &model.RelationType{SourceItemTypeIDs: []uuid.UUID{itemType.ID}, TargetItemTypeIDs: []uuid.UUID{itemType.ID},
				AttributesSchema: json.RawMessage(`{"type":"object"}`)}, nil
		},
		CreateRelationFn: func(context.Context, model.ItemRelationCreate) (*model.ItemRelation, error) { return relation, nil },
		GetRelationFn:    func(context.Context, uuid.UUID) (*model.ItemRelation, error) { return relation, nil },
		UpdateRelationFn: func(context.Context, uuid.UUID, model.ItemRelationUpdate) (*model.ItemRelation, error) {
			return relation, nil
		},
		DeleteRelationFn: func(context.Context, uuid.UUID) error { return nil },
		ImportCatalogFn: func(_ context.Context, _ *model.CatalogExport, dryRun bool) (*model.ImportReport, error) {
			return report(dryRun), nil
		},
		AcceptCatalogProposalFn: func(context.Context, uuid.UUID, uuid.UUID, *model.CatalogExport, *model.ProposalBase, string) (*model.ImportReport, error) {
			return report(false), nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	user, contributor, admin := testutil.UserToken(), testutil.ContributorToken(), testutil.AdminToken()
	reviewPath := "/api/v1/items/" + reviewItemID.String() + "/reviews/mine"
	catalog := model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion}
	relationIn := model.ItemRelationCreate{RelationTypeID: uuid.New(), SourceItemID: item.ID, TargetItemID: uuid.New()}
	type step struct {
		method, path, token string
		body                any
		status              int
		want                []model.Trace // UserID, Operation, Action, ContentRef
	}
	trace := func(who uuid.UUID, op, action, ref string) model.Trace {
		return model.Trace{UserID: who, Operation: op, Action: action, ContentRef: ref, IP: "127.0.0.1"}
	}
	steps := []step{
		{"PUT", reviewPath, user, model.ReviewPut{Rating: new(7), Lang: "fr", Visibility: "public"}, http.StatusOK,
			[]model.Trace{trace(testutil.UserID, model.TraceReview, model.TraceCreate, reviewID.String())}},
		{"PUT", reviewPath, user, model.ReviewPut{Rating: new(8), Lang: "fr", Visibility: "public"}, http.StatusOK,
			[]model.Trace{trace(testutil.UserID, model.TraceReview, model.TraceUpdate, reviewID.String())}},
		{"DELETE", reviewPath, user, nil, http.StatusNoContent,
			[]model.Trace{trace(testutil.UserID, model.TraceReview, model.TraceDelete, reviewID.String())}},
		{"DELETE", "/api/v1/comments/" + commentID.String(), user, nil, http.StatusNoContent,
			[]model.Trace{trace(testutil.UserID, model.TraceComment, model.TraceDelete, commentID.String())}},
		{"DELETE", "/api/v1/comments/" + uuid.NewString(), user, nil, http.StatusNotFound, nil},
		{"DELETE", "/api/v1/articles/" + articleID.String(), user, nil, http.StatusNoContent,
			[]model.Trace{trace(testutil.UserID, model.TraceArticle, model.TraceDelete, articleID.String())}},
		{"POST", "/api/v1/proposals/" + proposalID.String() + "/withdraw", user, nil, http.StatusOK,
			[]model.Trace{trace(testutil.UserID, model.TraceProposal, model.TraceDelete, proposalID.String())}},
		{"POST", "/api/v1/proposals/" + proposalID.String() + "/accept", contributor, nil, http.StatusOK, []model.Trace{
			trace(testutil.ContributorID, model.TraceImport, model.TraceCreate, "proposal:"+proposalID.String()),
			trace(testutil.ContributorID, model.TraceImport, model.TraceUpdate, "proposal:"+proposalID.String()),
		}},
		{"POST", "/api/v1/items", contributor, model.ItemCreate{ItemTypeID: itemType.ID, Attributes: item.Attributes},
			http.StatusCreated, []model.Trace{trace(testutil.ContributorID, model.TraceItem, model.TraceCreate, item.ID.String())}},
		{"PUT", "/api/v1/items/" + item.ID.String(), contributor, model.ItemUpdate{}, http.StatusOK,
			[]model.Trace{trace(testutil.ContributorID, model.TraceItem, model.TraceUpdate, item.ID.String())}},
		{"POST", "/api/v1/items/" + item.ID.String() + "/revert", contributor, model.RevertRequest{Version: 1}, http.StatusOK,
			[]model.Trace{trace(testutil.ContributorID, model.TraceItem, model.TraceUpdate, item.ID.String())}},
		{"POST", "/api/v1/relations", contributor, relationIn, http.StatusCreated,
			[]model.Trace{trace(testutil.ContributorID, model.TraceRelation, model.TraceCreate, relationID.String())}},
		{"PUT", "/api/v1/relations/" + relationID.String(), contributor, model.ItemRelationUpdate{Attributes: json.RawMessage(`{}`)},
			http.StatusOK, []model.Trace{trace(testutil.ContributorID, model.TraceRelation, model.TraceUpdate, relationID.String())}},
		{"DELETE", "/api/v1/relations/" + relationID.String(), contributor, nil, http.StatusNoContent,
			[]model.Trace{trace(testutil.ContributorID, model.TraceRelation, model.TraceDelete, relationID.String())}},
		{"DELETE", "/api/v1/items/" + item.ID.String(), admin, nil, http.StatusNoContent,
			[]model.Trace{trace(testutil.AdminID, model.TraceItem, model.TraceDelete, item.ID.String())}},
		{"POST", "/api/v1/import?dry_run=true", admin, catalog, http.StatusOK, nil},
		{"POST", "/api/v1/import", admin, catalog, http.StatusOK, []model.Trace{
			trace(testutil.AdminID, model.TraceImport, model.TraceCreate, "catalog"),
			trace(testutil.AdminID, model.TraceImport, model.TraceUpdate, "catalog"),
		}},
		{"DELETE", "/api/v1/users/" + memberID.String(), admin, nil, http.StatusNoContent,
			[]model.Trace{trace(testutil.AdminID, model.TraceAccount, model.TraceDelete, memberID.String())}},
		// Le membre qui supprime son compte signe la trace : le store lit son nom dans closed_accounts.
		{"DELETE", "/api/v1/me", user, model.AccountDeletion{Password: "secret"}, http.StatusNoContent,
			[]model.Trace{trace(testutil.UserID, model.TraceAccount, model.TraceDelete, testutil.UserID.String())}},
	}
	for _, s := range steps {
		mu.Lock()
		traces = nil
		mu.Unlock()
		if status, _, raw := callJSON(t, srv, s.method, s.path, s.token, s.body); status != s.status {
			t.Errorf("%s %s: %d %s, want %d", s.method, s.path, status, raw, s.status)
			continue
		}
		mu.Lock()
		got := append([]model.Trace(nil), traces...)
		mu.Unlock()
		if !slices.Equal(got, s.want) {
			t.Errorf("%s %s: traces %+v, want %+v", s.method, s.path, got, s.want)
		}
	}
}

// Audit Q-026 : la trace d'un contenu écrit est due même si le client a coupé la connexion entre-temps (le contexte
// de la requête finit avec elle) : son enregistrement ne suit pas la fin de la requête.
func TestTraceOutlivesTheRequest(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	traceErr := errors.New("no trace recorded")
	mock := &testutil.MockStore{
		UpdateProfileFn: func(_ context.Context, id uuid.UUID, _ model.ProfileUpdate) (*model.User, error) {
			cancel() // le client s'en va pendant l'écriture
			return &model.User{ID: id, Username: "camille"}, nil
		},
		RecordTraceFn: func(c context.Context, _ model.Trace) error {
			traceErr = c.Err()
			return traceErr
		},
	}
	body, _ := json.Marshal(model.ProfileUpdate{Bio: "Collectionne."})
	req := httptest.NewRequest(http.MethodPut, "/api/v1/me/profile", bytes.NewReader(body)).WithContext(ctx)
	req.Header = testutil.MergeHeaders(req.Header, testutil.AuthHeader(testutil.UserToken()))
	testutil.NewTestHandler(mock).Router().ServeHTTP(httptest.NewRecorder(), req)
	if traceErr != nil {
		t.Errorf("the trace was recorded with the context of a request that ended: %v", traceErr)
	}
}

// Audit C-026 : changer son adresse électronique ou son mot de passe, ou le réinitialiser par un lien, laisse une
// trace d'identification (décret n° 2021-1362, art. 7) ; celle d'un changement d'adresse garde l'ancienne (décision
// du mainteneur du 2026-12-22). Un changement refusé n'en laisse aucune.
func TestAccountChangesLeaveATrace(t *testing.T) {
	var mu sync.Mutex
	var traces []model.Trace
	memberID := uuid.New() // le compte du lien de réinitialisation : aucun jeton ne le nomme
	resets := 0
	mock := &testutil.MockStore{
		RecordTraceFn: func(_ context.Context, tr model.Trace) error {
			mu.Lock()
			defer mu.Unlock()
			traces = append(traces, tr)
			return nil
		},
		ChangeEmailFn: func(_ context.Context, id uuid.UUID, email string) (*model.User, string, error) {
			if email == "pris@example.org" {
				return nil, "", store.ErrConflict
			}
			return &model.User{ID: id, Username: "camille", Email: email}, "ancienne@example.org", nil
		},
		SetPasswordFn: func(context.Context, uuid.UUID, string) error { return nil },
		GetUserByIDFn: func(context.Context, uuid.UUID) (*model.User, error) { return testutil.RegularUser(), nil },
		ResetPasswordFn: func(context.Context, string, string) (uuid.UUID, error) {
			resets++
			if resets > 1 { // lien déjà servi
				return uuid.Nil, store.ErrNotFound
			}
			return memberID, nil
		},
	}
	withPassword(t, mock)
	noTokens(mock)
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	tok := testutil.UserToken()

	for _, c := range []struct {
		name, method, path string
		body               any
		status             int
	}{
		{"adresse", "PUT", "/api/v1/me/email", model.EmailChange{Email: "nouvelle@example.org", CurrentPassword: "secret"}, http.StatusOK},
		{"adresse prise", "PUT", "/api/v1/me/email", model.EmailChange{Email: "pris@example.org", CurrentPassword: "secret"}, http.StatusConflict},
		{"adresse, mauvais mot de passe", "PUT", "/api/v1/me/email", model.EmailChange{Email: "autre@example.org", CurrentPassword: "faux"}, http.StatusForbidden},
		{"mot de passe", "PUT", "/api/v1/me/password", model.PasswordChange{CurrentPassword: "secret", NewPassword: "new-password"}, http.StatusOK},
		{"mot de passe trop court", "PUT", "/api/v1/me/password", model.PasswordChange{CurrentPassword: "secret", NewPassword: "short"}, http.StatusBadRequest},
	} {
		if status, _, raw := callJSON(t, srv, c.method, c.path, tok, c.body); status != c.status {
			t.Fatalf("%s: %d %s", c.name, status, raw)
		}
	}
	for i, want := range []int{http.StatusNoContent, http.StatusUnauthorized} {
		if status, _, raw := callClient(t, srv, "/api/v1/auth/reset-password",
			model.ResetPasswordRequest{Token: "t", Password: "brand-new-pass"}); status != want {
			t.Fatalf("reset %d: %d %s", i, status, raw)
		}
	}

	mu.Lock()
	got := append([]model.Trace(nil), traces...)
	mu.Unlock()
	me := testutil.UserID.String()
	want := []model.Trace{
		{UserID: testutil.UserID, Operation: model.TraceEmail, Action: model.TraceUpdate, ContentRef: me,
			PreviousEmail: "ancienne@example.org", IP: "127.0.0.1"},
		{UserID: testutil.UserID, Operation: model.TracePassword, Action: model.TraceUpdate, ContentRef: me, IP: "127.0.0.1"},
		{UserID: memberID, Operation: model.TracePasswordReset, Action: model.TraceUpdate, ContentRef: memberID.String(), IP: "127.0.0.1"},
	}
	if !slices.Equal(got, want) {
		t.Errorf("traces:\n got %+v\nwant %+v", got, want)
	}
}
