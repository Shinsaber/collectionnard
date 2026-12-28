package handler_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/shinsaber/colec/internal/external"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// Bornes par compte (lot C de l'audit du 2026-12-28) : taille et nombre des lots, sources externes, imports, discussion
// d'une proposition, et valeurs que PostgreSQL ne sait pas garder.

// bigCondition is a lot whose attributes match the schema and exceed model.MaxLotAttributes.
func bigCondition() string {
	return `{"condition":"` + strings.Repeat("x", model.MaxLotAttributes) + `"}`
}

// Audit S-032
func TestLotAttributes_TooLarge(t *testing.T) {
	col, mock := lotMock()
	mock.UpdateCollectionLotsFn = func(_ context.Context, _ uuid.UUID, in model.CollectionLotsUpdate, check func(json.RawMessage) error) (int, error) {
		// The merge is what counts: what a lot holds already, plus what is added.
		if err := check(json.RawMessage(bigCondition())); err != nil {
			return 0, fmt.Errorf("wrapped: %w", err)
		}
		return len(in.LotIDs), nil
	}
	base := "/api/v1/collections/" + col.ID.String()
	lot, big := uuid.NewString(), bigCondition()
	wish, owned, giftID, gifts := ownerGiftMock()
	for _, c := range []struct {
		name, method, path, body string
		mock                     *testutil.MockStore
	}{
		{"add", "POST", base + "/items", `{"item_id":"` + lot + `","attributes":` + big + `}`, mock},
		{"add several", "POST", base + "/items/batch", `{"item_ids":["` + lot + `"],"attributes":` + big + `}`, mock},
		{"update", "PUT", base + "/lots/" + lot, `{"attributes":` + big + `}`, mock},
		{"update several", "POST", base + "/lots/batch/update", `{"lot_ids":["` + lot + `"],"attributes":{"condition":"x"}}`, mock},
		{"split", "POST", base + "/lots/" + lot + "/split", `{"quantity":1,"attributes":` + big + `}`, mock},
		{"receive a gift", "POST", "/api/v1/collections/" + wish.ID.String() + "/gifts/" + giftID.String() + "/receive",
			`{"collection_id":"` + owned.ID.String() + `","attributes":` + big + `}`, gifts},
	} {
		resp, body := call(t, c.mock, c.method, c.path, testutil.UserToken(), strings.NewReader(c.body))
		if resp.StatusCode != http.StatusUnprocessableEntity || !strings.Contains(body, `"attributes_too_large"`) {
			t.Errorf("%s: %d %.200s", c.name, resp.StatusCode, body)
		}
	}
}

// send calls srv as the member and returns the status, the error code and the Retry-After.
func send(t *testing.T, base, method, path, token, body string) (status int, code, retry string) {
	t.Helper()
	req, _ := http.NewRequest(method, base+path, strings.NewReader(body))
	req.Header = testutil.AuthHeader(token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Error(err)
		return 0, "", ""
	}
	defer func() { _ = resp.Body.Close() }()
	raw, _ := io.ReadAll(resp.Body)
	var e model.APIError
	_ = json.Unmarshal(raw, &e)
	return resp.StatusCode, e.Error, resp.Header.Get("Retry-After")
}

// 10 000 lots written per hour, whatever the route: a batch counts its lots, and is refused whole. Audit S-032
func TestRateLimit_Lots(t *testing.T) {
	col, mock := lotMock()
	mock.UpdateCollectionLotsFn = func(_ context.Context, _ uuid.UUID, in model.CollectionLotsUpdate, _ func(json.RawMessage) error) (int, error) {
		return len(in.LotIDs), nil
	}
	mock.MoveCollectionLotsFn = func(_ context.Context, _ uuid.UUID, lots []uuid.UUID, _ store.LotDestination) (int, error) {
		return len(lots), nil
	}
	mock.AddCollectionItemsFn = func(_ context.Context, _ uuid.UUID, in model.CollectionItemsAdd, _ []uuid.UUID) (int, error) {
		return len(in.ItemIDs), nil
	}
	mock.UpdateCollectionItemFn = func(context.Context, uuid.UUID, uuid.UUID, model.CollectionItemUpdate) (*model.CollectionItem, error) {
		return &model.CollectionItem{}, nil
	}
	other := *col
	other.ID = uuid.New()
	get := mock.GetCollectionFn
	mock.GetCollectionFn = func(ctx context.Context, id uuid.UUID) (*model.Collection, error) {
		if id == other.ID {
			return &other, nil
		}
		return get(ctx, id)
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	base, user := "/api/v1/collections/"+col.ID.String(), testutil.UserToken()
	batch := `{"lot_ids":` + manyIDs(model.MaxBatch) + `,"attributes":{"condition":"good"}}`
	for i := range 10_000/model.MaxBatch - 1 {
		if status, code, _ := send(t, srv.URL, "POST", base+"/lots/batch/update", user, batch); status != http.StatusOK {
			t.Fatalf("batch %d: %d %s", i, status, code)
		}
	}
	id := uuid.NewString()
	if status, code, _ := send(t, srv.URL, "PUT", base+"/lots/"+id, user, `{"attributes":{}}`); status != http.StatusOK {
		t.Fatalf("one lot: %d %s", status, code)
	}
	// 499 left: a batch of 500 is refused, one of 499 is not.
	for _, c := range []struct{ name, method, path, body string }{
		{"update", "POST", base + "/lots/batch/update", batch},
		{"move", "POST", base + "/lots/batch/move", `{"lot_ids":` + manyIDs(model.MaxBatch) + `,"collection_id":"` + other.ID.String() + `"}`},
		{"add", "POST", base + "/items/batch", `{"item_ids":` + manyIDs(model.MaxBatch) + `}`},
	} {
		if status, code, retry := send(t, srv.URL, c.method, c.path, user, c.body); status != http.StatusTooManyRequests || code != "rate_limited" || retry == "" {
			t.Errorf("%s over the limit: %d %s, Retry-After %q", c.name, status, code, retry)
		}
	}
	if status, code, _ := send(t, srv.URL, "POST", base+"/items/batch", user, `{"item_ids":`+manyIDs(499)+`}`); status != http.StatusCreated {
		t.Fatalf("up to the limit: %d %s", status, code)
	}
	for _, c := range []struct{ name, method, path, body string }{
		{"add one", "POST", base + "/items", `{"item_id":"` + id + `"}`},
		{"update one", "PUT", base + "/lots/" + id, `{"attributes":{}}`},
		{"split", "POST", base + "/lots/" + id + "/split", `{"quantity":1}`},
	} {
		if status, code, _ := send(t, srv.URL, c.method, c.path, user, c.body); status != http.StatusTooManyRequests || code != "rate_limited" {
			t.Errorf("%s past the limit: %d %s", c.name, status, code)
		}
	}
}

// slowSource answers the searches when it is told to, and counts those in flight.
type slowSource struct {
	external.Connector
	entered chan struct{}
	release chan struct{}
}

func (s *slowSource) SearchWorks(ctx context.Context, _ string) ([]model.ExternalWorkHit, error) {
	if s.entered == nil {
		return nil, nil
	}
	select {
	case s.entered <- struct{}{}:
	case <-s.release: // closed: the test is over
		return nil, nil
	}
	select {
	case <-s.release:
		return nil, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// 300 requests to the sources per hour. Audit S-033
func TestRateLimit_External(t *testing.T) {
	mock, src := externalMock(t)
	h := testutil.NewTestHandler(mock)
	h.Connectors = []external.Connector{&slowSource{Connector: src.Connector(mock)}}
	srv := testutil.NewTestServerFromHandler(h)
	defer srv.Close()
	const search = "/api/v1/external/bd-manga/works?q=dragon"
	for i := range 300 {
		if status, code, _ := send(t, srv.URL, "GET", search, testutil.UserToken(), ""); status != http.StatusOK {
			t.Fatalf("search %d: %d %s", i+1, status, code)
		}
	}
	for _, c := range []struct{ method, path, body string }{
		{"GET", search, ""},
		{"GET", "/api/v1/external/bd-manga/editions?q=dragon", ""},
		{"POST", "/api/v1/external/bd-manga/preview", `{"work":"Q15051307"}`},
		{"POST", "/api/v1/external/bd-manga/propose", `{"work":"Q15051307","selected":["wikidata:Q15051307"],"title":"T"}`},
	} {
		if status, code, retry := send(t, srv.URL, c.method, c.path, testutil.UserToken(), c.body); status != http.StatusTooManyRequests || code != "rate_limited" || retry == "" {
			t.Errorf("%s %s: %d %s, Retry-After %q", c.method, c.path, status, code, retry)
		}
	}
	// The limit is that of the account, not of the instance.
	if status, _, _ := send(t, srv.URL, "GET", search, testutil.ContributorToken(), ""); status != http.StatusOK {
		t.Errorf("another account: %d", status)
	}
}

// An account has two requests to the sources in flight: the third waits, that of someone else goes. Audit S-033
func TestExternal_TwoAtOncePerAccount(t *testing.T) {
	mock, src := externalMock(t)
	slow := &slowSource{Connector: src.Connector(mock), entered: make(chan struct{}), release: make(chan struct{})}
	h := testutil.NewTestHandler(mock)
	h.Connectors = []external.Connector{slow}
	srv := testutil.NewTestServerFromHandler(h)
	defer srv.Close()
	defer close(slow.release)
	statuses := make(chan int, 4)
	search := func(token string) {
		status, _, _ := send(t, srv.URL, "GET", "/api/v1/external/bd-manga/works?q=dragon", token, "")
		statuses <- status
	}
	for range 3 {
		go search(testutil.UserToken())
	}
	<-slow.entered
	<-slow.entered
	go search(testutil.ContributorToken())
	<-slow.entered
	select {
	case <-slow.entered:
		t.Fatal("three requests of the same account in flight")
	case <-time.After(100 * time.Millisecond):
	}
	slow.release <- struct{}{}
	<-statuses
	slow.release <- struct{}{}
	<-statuses
	slow.release <- struct{}{}
	<-statuses
	<-slow.entered // the third one, now that a slot is free
	slow.release <- struct{}{}
	if status := <-statuses; status != http.StatusOK {
		t.Errorf("the one that waited: %d", status)
	}
}

const emptyImport = `{"format":"collectionnard.collection","version":1,"collection":{"name":"Mes DVD"},"items":[]}`

// Audit S-034
func TestImportCollection_OneAtATime(t *testing.T) {
	entered, release := make(chan struct{}, 4), make(chan struct{}, 4)
	mock := &testutil.MockStore{ImportCollectionFn: func(_ context.Context, user uuid.UUID, _ *model.CollectionExport, dryRun bool) (*model.ImportReport, error) {
		if user == testutil.UserID {
			entered <- struct{}{}
			select {
			case <-release:
			case <-time.After(2 * time.Second): // an import that should have been refused
			}
		}
		return model.NewCollectionImportReport(dryRun), nil
	}}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	const path = "/api/v1/collections/import"
	first := make(chan int, 2)
	run := func() {
		status, _, _ := send(t, srv.URL, "POST", path, testutil.UserToken(), emptyImport)
		first <- status
	}
	go run()
	<-entered
	if status, code, retry := send(t, srv.URL, "POST", path+"?dry_run=true", testutil.UserToken(), emptyImport); status != http.StatusTooManyRequests || code != "import_running" || retry == "" {
		t.Errorf("second import at once: %d %s, Retry-After %q", status, code, retry)
	}
	if status, code, _ := send(t, srv.URL, "POST", path, testutil.ContributorToken(), emptyImport); status != http.StatusOK {
		t.Errorf("another account: %d %s", status, code)
	}
	release <- struct{}{}
	if status := <-first; status != http.StatusOK {
		t.Errorf("first import: %d", status)
	}
	go run()
	<-entered
	release <- struct{}{}
	if status := <-first; status != http.StatusOK {
		t.Errorf("once the first is over: %d", status)
	}
}

// Audit S-034
func TestRateLimit_Imports(t *testing.T) {
	mock := &testutil.MockStore{ImportCollectionFn: func(_ context.Context, _ uuid.UUID, _ *model.CollectionExport, dryRun bool) (*model.ImportReport, error) {
		return model.NewCollectionImportReport(dryRun), nil
	}}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	for i := range 31 {
		want := http.StatusOK
		if i == 30 {
			want = http.StatusTooManyRequests
		}
		if status, code, _ := send(t, srv.URL, "POST", "/api/v1/collections/import?dry_run=true", testutil.UserToken(), emptyImport); status != want {
			t.Fatalf("import %d: %d %s, want %d", i+1, status, code, want)
		}
	}
}

// The discussion of a proposal is a public writing: traced, limited, read by pages. Audit S-040
func TestProposalDiscussion_TracedLimitedPaged(t *testing.T) {
	_, mock := newWorld()
	var traces []model.Trace
	mock.RecordTraceFn = func(_ context.Context, tr model.Trace) error {
		traces = append(traces, tr)
		return nil
	}
	commentID := uuid.New()
	mock.CreateProposalCommentFn = func(_ context.Context, id, author uuid.UUID, body string) (*model.ProposalComment, error) {
		return &model.ProposalComment{ID: commentID, ProposalID: id, AuthorID: author, Body: body}, nil
	}
	mock.ListProposalCommentsFn = func(_ context.Context, _ uuid.UUID, pg model.Pagination) ([]model.ProposalComment, int, error) {
		if pg.Page != 2 || pg.PerPage != 5 {
			t.Errorf("page asked: %+v", pg)
		}
		return []model.ProposalComment{{ID: commentID}}, 6, nil
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	_, _, p := create(t, srv, testutil.UserToken(), map[string]any{
		"kind": "schema_suggestion", "title": "Champ", "description": "illustrateur", "submit": true,
	})
	traces = nil
	path := "/api/v1/proposals/" + p.ID.String() + "/comments"
	for i := range 121 {
		want := http.StatusCreated
		if i == 120 {
			want = http.StatusTooManyRequests
		}
		if status, code, _ := send(t, srv.URL, "POST", path, testutil.UserToken(), `{"body":"Merci"}`); status != want {
			t.Fatalf("message %d: %d %s, want %d", i+1, status, code, want)
		}
	}
	if len(traces) != 120 || traces[0].Operation != model.TraceProposalComment || traces[0].Action != model.TraceCreate ||
		traces[0].ContentRef != commentID.String() || traces[0].UserID != testutil.UserID {
		t.Errorf("%d traces, first: %+v", len(traces), traces[:min(1, len(traces))])
	}
	status, _, raw := callJSON(t, srv, "GET", path+"?page=2&per_page=5", testutil.UserToken(), nil)
	var page struct {
		Data  []model.ProposalComment `json:"data"`
		Total int                     `json:"total"`
	}
	if json.Unmarshal(raw, &page) != nil || status != http.StatusOK || page.Total != 6 || len(page.Data) != 1 {
		t.Errorf("second page: %d %s", status, raw)
	}
}

// Audit S-040
func TestAcceptProposal_CommentTooLong(t *testing.T) {
	_, mock := newWorld()
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	_, _, p := create(t, srv, testutil.UserToken(), map[string]any{
		"kind": "schema_suggestion", "title": "Champ", "description": "illustrateur", "submit": true,
	})
	status, code, raw := callJSON(t, srv, "POST", "/api/v1/proposals/"+p.ID.String()+"/accept", testutil.AdminToken(),
		map[string]string{"comment": strings.Repeat("é", 10_001)})
	if status != http.StatusBadRequest || code != "bad_request" {
		t.Errorf("%d %s", status, raw)
	}
}

// What the client sends and PostgreSQL refuses is an error of the request, not of the server. Audit Q-043
func TestUnstorableText(t *testing.T) {
	for code, want := range map[string]int{"22001": 422, "22021": 422, "22P05": 422, "XX000": 500} {
		mock := &testutil.MockStore{CreateCollectionFn: func(context.Context, uuid.UUID, model.CollectionCreate) (*model.Collection, error) {
			return nil, fmt.Errorf("insert: %w", &pgconn.PgError{Code: code})
		}}
		status, _, _ := send(t, testServer(t, mock), "POST", "/api/v1/collections", testutil.UserToken(),
			`{"name":"`+strings.Repeat("x", 300)+`","collection_type_id":"`+uuid.NewString()+`"}`)
		if status != want {
			t.Errorf("%s: %d, want %d", code, status, want)
		}
	}
}

func testServer(t *testing.T, mock *testutil.MockStore) string {
	t.Helper()
	srv := testutil.NewTestServer(mock)
	t.Cleanup(srv.Close)
	return srv.URL
}

// A page number that overflows the offset answered 500. Audit Q-043
func TestPagination_HugePage(t *testing.T) {
	mock := &testutil.MockStore{}
	var got model.Pagination
	mock.ListProposalsFn = func(_ context.Context, _ model.ProposalFilter, pg model.Pagination) ([]model.Proposal, int, error) {
		got = pg
		return nil, 0, nil
	}
	status, _, _ := send(t, testServer(t, mock), "GET", "/api/v1/proposals?"+url.Values{"page": {"9223372036854775807"}, "per_page": {"100"}}.Encode(),
		testutil.UserToken(), "")
	if status != http.StatusOK || got.Offset() < 0 || got.Offset() > 100_000_000 {
		t.Errorf("%d, page %+v, offset %d", status, got, got.Offset())
	}
}
