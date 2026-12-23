package handler_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

type mergeAnswer struct {
	Code int
	Body string
}

func mergeCall(t *testing.T, srv *httptest.Server, method, path, body, token string) mergeAnswer {
	t.Helper()
	var in any
	if body != "" {
		in = json.RawMessage(body)
	}
	status, _, raw := callJSON(t, srv, method, path, token, in)
	return mergeAnswer{status, string(raw)}
}

func TestMergeItems(t *testing.T) {
	kept, retired, member := uuid.New(), uuid.New(), uuid.New()
	var traces []string
	var notified []uuid.UUID
	var sent int
	ms := &testutil.MockStore{
		MergeItemsFn: func(_ context.Context, id uuid.UUID, in model.ItemMerge, check func(schema, attrs json.RawMessage) error) (*model.ItemMergeReport, error) {
			if id != kept || in.ItemID != retired {
				return nil, store.ErrNotFound
			}
			attrs := in.Attributes
			if attrs == nil {
				attrs = json.RawMessage(`{"title":"T"}`)
			}
			if err := check(json.RawMessage(`{"type":"object","properties":{"title":{"type":"string"}}}`), attrs); err != nil {
				return nil, err
			}
			return &model.ItemMergeReport{DryRun: in.DryRun, KeptID: id, RetiredID: in.ItemID, Attributes: attrs, Conflicts: []string{},
				Lots: 3, ReviewsRemoved: 2, ReviewAuthors: []uuid.UUID{member, testutil.AdminID}}, nil
		},
		RecordTraceFn: func(_ context.Context, tr model.Trace) error {
			traces = append(traces, tr.Action+" "+tr.ContentRef)
			return nil
		},
		CreateNotificationsFn: func(_ context.Context, users []uuid.UUID, kind string, payload any) error {
			sent++
			if kind != model.NotifyReviewMerged || payload.(map[string]any)["item_id"] != kept {
				t.Errorf("notification %s %v", kind, payload)
			}
			notified = users
			return errors.New("not recorded: the merge stands")
		},
	}
	srv := testutil.NewTestServer(ms)
	defer srv.Close()
	path := "/api/v1/items/" + kept.String() + "/merge"
	body := `{"item_id":"` + retired.String() + `"`

	rec := mergeCall(t, srv, "POST", path, body+`,"dry_run":true}`, testutil.AdminToken())
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body, `"dry_run":true`) || strings.Contains(rec.Body, member.String()) {
		t.Fatalf("dry run: %d %s", rec.Code, rec.Body)
	}
	if len(traces) != 0 || sent != 0 {
		t.Errorf("a dry run leaves no trace: %v, %d notifications", traces, sent)
	}
	if rec = mergeCall(t, srv, "POST", path, body+"}", testutil.AdminToken()); rec.Code != http.StatusOK {
		t.Fatalf("merge: %d %s", rec.Code, rec.Body)
	}
	if !slices.Equal(traces, []string{"update " + kept.String(), "delete " + retired.String()}) {
		t.Errorf("traces: %v", traces)
	}
	// The admin who merges is not told of their own review.
	if sent != 1 || !slices.Equal(notified, []uuid.UUID{member}) {
		t.Errorf("notified: %v", notified)
	}

	for name, c := range map[string]struct {
		path, body, token string
		status            int
		code              string
	}{
		"anonymous":     {path, body + "}", "", http.StatusUnauthorized, "unauthorized"},
		"contributor":   {path, body + "}", testutil.ContributorToken(), http.StatusForbidden, "forbidden"},
		"bad id":        {"/api/v1/items/x/merge", body + "}", testutil.AdminToken(), http.StatusBadRequest, "bad_request"},
		"bad body":      {path, `{`, testutil.AdminToken(), http.StatusBadRequest, "bad_request"},
		"no duplicate":  {path, `{}`, testutil.AdminToken(), http.StatusUnprocessableEntity, "validation_error"},
		"the same item": {path, `{"item_id":"` + kept.String() + `"}`, testutil.AdminToken(), http.StatusUnprocessableEntity, "validation_error"},
		"invalid":       {path, body + `,"attributes":{"title":3}}`, testutil.AdminToken(), http.StatusUnprocessableEntity, "validation_error"},
		"unknown":       {path, `{"item_id":"` + uuid.NewString() + `"}`, testutil.AdminToken(), http.StatusNotFound, "not_found"},
	} {
		rec := mergeCall(t, srv, "POST", c.path, c.body, c.token)
		if rec.Code != c.status || !strings.Contains(rec.Body, `"error":"`+c.code+`"`) {
			t.Errorf("%s: %d %s", name, rec.Code, rec.Body)
		}
	}
	ms.MergeItemsFn = func(context.Context, uuid.UUID, model.ItemMerge, func(_, _ json.RawMessage) error) (*model.ItemMergeReport, error) {
		return nil, store.ErrMergeTypes
	}
	if rec := mergeCall(t, srv, "POST", path, body+"}", testutil.AdminToken()); rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body, "merge_types") {
		t.Errorf("types: %d %s", rec.Code, rec.Body)
	}
}

// The address of a merged item names the one that replaced it.
func TestGetItem_Merged(t *testing.T) {
	retired, kept := uuid.New(), uuid.New()
	srv := testutil.NewTestServer(&testutil.MockStore{
		MergedIntoFn: func(_ context.Context, id uuid.UUID) (uuid.UUID, error) {
			if id != retired {
				return uuid.Nil, store.ErrNotFound
			}
			return kept, nil
		},
	})
	defer srv.Close()
	rec := mergeCall(t, srv, "GET", "/api/v1/items/"+retired.String(), "", testutil.UserToken())
	if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body, `"error":"item_merged"`) || !strings.Contains(rec.Body, `"merged_into":"`+kept.String()+`"`) {
		t.Errorf("merged: %d %s", rec.Code, rec.Body)
	}
	if rec := mergeCall(t, srv, "GET", "/api/v1/items/"+uuid.NewString(), "", testutil.UserToken()); rec.Code != http.StatusNotFound || !strings.Contains(rec.Body, `"not_found"`) {
		t.Errorf("unknown: %d %s", rec.Code, rec.Body)
	}
}
