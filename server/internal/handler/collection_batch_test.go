package handler_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

func idList(ids ...uuid.UUID) string {
	b, _ := json.Marshal(ids)
	return string(b)
}

func manyIDs(n int) string {
	ids := make([]uuid.UUID, n)
	for i := range ids {
		ids[i] = uuid.New()
	}
	return idList(ids...)
}

// expectCalls posts each body to path as the owner and compares the status and what the body contains.
func expectCalls(t *testing.T, mock *testutil.MockStore, path string, cases []struct {
	name, body string
	status     int
	contains   string
}) {
	t.Helper()
	for _, c := range cases {
		resp, body := call(t, mock, "POST", path, testutil.UserToken(), strings.NewReader(c.body))
		if resp.StatusCode != c.status || !strings.Contains(body, c.contains) {
			t.Errorf("%s: %d %s, want %d %s", c.name, resp.StatusCode, body, c.status, c.contains)
		}
	}
}

type batchCase = struct {
	name, body string
	status     int
	contains   string
}

func TestBatch_AddItems(t *testing.T) {
	col, mock := lotMock()
	allowed := uuid.New()
	col.ItemTypeIDs = []uuid.UUID{allowed}
	refused := uuid.New()
	var got model.CollectionItemsAdd
	mock.AddCollectionItemsFn = func(_ context.Context, id uuid.UUID, in model.CollectionItemsAdd, accepted []uuid.UUID) (int, error) {
		if id != col.ID || len(accepted) != 1 || accepted[0] != allowed {
			t.Errorf("collection %s, accepted types %v", id, accepted)
		}
		for _, item := range in.ItemIDs {
			if item == refused {
				return 0, store.ErrItemTypeNotAllowed
			}
		}
		got = in
		return len(in.ItemIDs), nil
	}
	path := "/api/v1/collections/" + col.ID.String() + "/items/batch"
	a, b := uuid.New(), uuid.New()
	expectCalls(t, mock, path, []batchCase{
		{"two items", `{"item_ids":` + idList(a, b) + `,"attributes":{"condition":"new"},"quantity":2}`, 201, `"count":2`},
		{"none", `{"item_ids":[]}`, 422, "validation_error"},
		{"too many", `{"item_ids":` + manyIDs(model.MaxBatch+1) + `}`, 422, "validation_error"},
		{"twice the same", `{"item_ids":` + idList(a, b, a) + `}`, 422, "duplicate id"},
		{"quantity", `{"item_ids":` + idList(a) + `,"quantity":0}`, 422, "invalid_quantity"},
		{"attributes", `{"item_ids":` + idList(a) + `,"attributes":{"condition":3}}`, 422, "validation_error"},
		{"type refused", `{"item_ids":` + idList(a, refused) + `}`, 422, "item_type_not_allowed"},
		{"not JSON", `{`, 400, "bad_request"},
	})
	if len(got.ItemIDs) != 2 || got.ItemIDs[0] != a || *got.Quantity != 2 || string(got.Attributes) != `{"condition":"new"}` {
		t.Errorf("stored: %+v", got)
	}
	body := `{"item_ids":` + idList(a) + `}`
	if resp, _ := call(t, mock, "POST", path, testutil.AdminToken(), strings.NewReader(body)); resp.StatusCode != http.StatusNotFound {
		t.Errorf("another user's collection: %d", resp.StatusCode)
	}
	if resp, _ := call(t, mock, "POST", path, "", strings.NewReader(body)); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("anonymous: %d", resp.StatusCode)
	}
}

func TestBatch_UpdateLots(t *testing.T) {
	col, mock := lotMock()
	gone := uuid.New()
	// The store merges, the handler's check validates the result of each lot.
	mock.UpdateCollectionLotsFn = func(_ context.Context, _ uuid.UUID, in model.CollectionLotsUpdate, check func(json.RawMessage) error) (int, error) {
		if in.LotIDs[0] == gone {
			return 0, store.ErrNotFound
		}
		if err := check(in.Attributes); err != nil {
			return 0, fmt.Errorf("wrapped: %w", err)
		}
		return len(in.LotIDs), nil
	}
	path := "/api/v1/collections/" + col.ID.String() + "/lots/batch/update"
	lots := idList(uuid.New(), uuid.New())
	expectCalls(t, mock, path, []batchCase{
		{"two lots", `{"lot_ids":` + lots + `,"attributes":{"condition":"good"}}`, 200, `"count":2`},
		{"no property", `{"lot_ids":` + lots + `,"attributes":{}}`, 422, "validation_error"},
		{"no attributes", `{"lot_ids":` + lots + `}`, 422, "validation_error"},
		{"invalid", `{"lot_ids":` + lots + `,"attributes":{"condition":3}}`, 422, `"/condition"`},
		{"no lot", `{"lot_ids":[],"attributes":{"condition":"good"}}`, 422, "validation_error"},
		{"unknown lot", `{"lot_ids":` + idList(gone) + `,"attributes":{"condition":"good"}}`, 404, "not_found"},
		{"not JSON", `[`, 400, "bad_request"},
	})
	if resp, _ := call(t, mock, "POST", path, testutil.AdminToken(), strings.NewReader(`{}`)); resp.StatusCode != http.StatusNotFound {
		t.Errorf("another user's collection: %d", resp.StatusCode)
	}
}

func TestBatch_MoveLots(t *testing.T) {
	col, mock := lotMock()
	wishType := uuid.New()
	same, wishes, foreign := *col, *col, *col
	same.ID, wishes.ID, foreign.ID = uuid.New(), uuid.New(), uuid.New()
	wishes.CollectionTypeID = wishType
	foreign.UserID = testutil.AdminID
	byID := map[uuid.UUID]*model.Collection{col.ID: col, same.ID: &same, wishes.ID: &wishes, foreign.ID: &foreign}
	mock.GetCollectionFn = func(_ context.Context, id uuid.UUID) (*model.Collection, error) {
		if c := byID[id]; c != nil {
			return c, nil
		}
		return nil, store.ErrNotFound
	}
	mock.GetCollectionTypeFn = func(_ context.Context, id uuid.UUID) (*model.CollectionType, error) {
		if id == wishType {
			return &model.CollectionType{ID: id, AttributesSchema: json.RawMessage(`{"type":"object","x-reservable":true,"properties":{"priority":{"type":"integer"}}}`)}, nil
		}
		return &model.CollectionType{ID: id, AttributesSchema: json.RawMessage(`{"type":"object","x-lendable":true}`)}, nil
	}
	lent := uuid.New()
	var got store.LotDestination
	mock.MoveCollectionLotsFn = func(_ context.Context, from uuid.UUID, ids []uuid.UUID, to store.LotDestination) (int, error) {
		if from != col.ID {
			t.Errorf("from %s", from)
		}
		if ids[0] == lent {
			return 0, store.ErrLotLent
		}
		got = to
		return len(ids), nil
	}
	path := "/api/v1/collections/" + col.ID.String() + "/lots/batch/move"
	lots := idList(uuid.New())
	body := func(to uuid.UUID, attrs string) string {
		return `{"lot_ids":` + lots + `,"collection_id":"` + to.String() + `"` + attrs + `}`
	}

	expectCalls(t, mock, path, []batchCase{{"same type", body(same.ID, `,"attributes":{"priority":1}`), 200, `"count":1`}})
	if got.CollectionID != same.ID || got.Attributes != nil || !got.Lendable || got.Reservable {
		t.Errorf("same type, attributes kept: %+v", got)
	}
	expectCalls(t, mock, path, []batchCase{{"another type", body(wishes.ID, `,"attributes":{"priority":1}`), 200, `"count":1`}})
	if string(got.Attributes) != `{"priority":1}` || got.Lendable || !got.Reservable {
		t.Errorf("another type, attributes replaced: %+v", got)
	}
	expectCalls(t, mock, path, []batchCase{
		{"another type, no attributes", body(wishes.ID, ``), 200, `"count":1`},
		{"invalid there", body(wishes.ID, `,"attributes":{"priority":"high"}`), 422, "validation_error"},
		{"to itself", body(col.ID, ``), 422, "another collection"},
		{"unknown collection", body(uuid.New(), ``), 404, "not_found"},
		{"somebody else's", body(foreign.ID, ``), 404, "not_found"},
		{"lent", `{"lot_ids":` + idList(lent) + `,"collection_id":"` + wishes.ID.String() + `"}`, 409, "lot_lent"},
		{"no lot", `{"lot_ids":[],"collection_id":"` + same.ID.String() + `"}`, 422, "validation_error"},
		{"not JSON", `x`, 400, "bad_request"},
	})
	if resp, _ := call(t, mock, "POST", path, testutil.AdminToken(), strings.NewReader(body(same.ID, ``))); resp.StatusCode != http.StatusNotFound {
		t.Errorf("another user's collection: %d", resp.StatusCode)
	}
}

func TestBatch_RemoveLots(t *testing.T) {
	col, mock := lotMock()
	lent := uuid.New()
	mock.RemoveCollectionLotsFn = func(_ context.Context, _ uuid.UUID, ids []uuid.UUID) (int, error) {
		if ids[0] == lent {
			return 0, store.ErrLotLent
		}
		return len(ids), nil
	}
	path := "/api/v1/collections/" + col.ID.String() + "/lots/batch/remove"
	expectCalls(t, mock, path, []batchCase{
		{"three lots", `{"lot_ids":` + manyIDs(3) + `}`, 200, `"count":3`},
		{"lent", `{"lot_ids":` + idList(lent) + `}`, 409, "lot_lent"},
		{"none", `{}`, 422, "validation_error"},
		{"not JSON", ``, 400, "bad_request"},
	})
	if resp, _ := call(t, mock, "POST", path, testutil.AdminToken(), strings.NewReader(`{"lot_ids":`+manyIDs(1)+`}`)); resp.StatusCode != http.StatusNotFound {
		t.Errorf("another user's collection: %d", resp.StatusCode)
	}
}

func TestListItemsCollections(t *testing.T) {
	item := uuid.New()
	mock := &testutil.MockStore{ListItemsCollectionsFn: func(_ context.Context, userID uuid.UUID, ids []uuid.UUID) ([]model.RelatedItemCollections, error) {
		if userID != testutil.UserID || len(ids) != 2 {
			t.Errorf("user %s, %d items", userID, len(ids))
		}
		return []model.RelatedItemCollections{{ItemID: item, Collections: []model.RelatedCollection{{Name: "Mes BD"}}}}, nil
	}}
	const path = "/api/v1/items/collections"
	expectCalls(t, mock, path, []batchCase{
		{"two items", `{"item_ids":` + idList(item, uuid.New()) + `}`, 200, "Mes BD"},
		{"none", `{"item_ids":[]}`, 422, "validation_error"},
		{"not JSON", `{`, 400, "bad_request"},
	})
	if resp, _ := call(t, &testutil.MockStore{}, "POST", path, "", strings.NewReader(`{}`)); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("anonymous: %d", resp.StatusCode)
	}
}
