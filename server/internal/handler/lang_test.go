package handler_test

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// A text by language is sorted in the language of the reader (Accept-Language), else in the default one.
func TestListItems_SortLanguage(t *testing.T) {
	typeID := uuid.New()
	var got string
	mock := &testutil.MockStore{
		GetItemTypeFn: func(context.Context, uuid.UUID) (*model.ItemType, error) {
			return &model.ItemType{ID: typeID, AttributesSchema: json.RawMessage(`{"type":"object","properties":{"title":{"type":"object","x-widget":"i18n-text"}}}`)}, nil
		},
		ListItemsFn: func(_ context.Context, _ model.Pagination, f store.ItemFilters) ([]model.Item, int, error) {
			if f.SortAttr == nil || !f.SortAttr.I18n {
				t.Fatalf("sort: %+v", f.SortAttr)
			}
			got = f.SortAttr.Lang
			return nil, 0, nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	for header, want := range map[string]string{"": "fr", "en": "en", "de, en-GB;q=0.8, fr;q=0.5": "en", "de": "fr"} {
		req, err := http.NewRequest(http.MethodGet, srv.URL+"/api/v1/items?item_type_id="+typeID.String()+"&sort=attr.title", nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Header = testutil.AuthHeader(testutil.UserToken())
		req.Header.Set("Accept-Language", header)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if res.StatusCode != http.StatusOK || got != want {
			t.Errorf("%q: status %d, sorted in %q, want %q", header, res.StatusCode, got, want)
		}
	}
}
