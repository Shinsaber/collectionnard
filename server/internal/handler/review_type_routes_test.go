package handler_test

// Routes of the review types (I-0): read by every member, written by the
// admins only (audit Q-012, guard G1).

import (
	"bytes"
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

const validCriteria = `{"type":"object","properties":{"story":{"type":"integer","minimum":0,"maximum":10}}}`

func sampleReviewType() *model.ReviewType {
	return &model.ReviewType{ID: someID, Name: "comic_review", AttributesSchema: json.RawMessage(validCriteria),
		ContextRelationTypeIDs: []uuid.UUID{}, CreatedAt: time.Now(), UpdatedAt: time.Now()}
}

func TestReviewTypeRoutes(t *testing.T) {
	var listed model.Pagination
	var updated *model.ReviewTypeUpdate
	var deleted uuid.UUID
	mock := &testutil.MockStore{
		ListReviewTypesFn: func(_ context.Context, pg model.Pagination) ([]model.ReviewType, int, error) {
			listed = pg
			return []model.ReviewType{*sampleReviewType()}, 1, nil
		},
		GetReviewTypeFn: func(_ context.Context, id uuid.UUID) (*model.ReviewType, error) {
			if id != someID {
				return nil, store.ErrNotFound
			}
			return sampleReviewType(), nil
		},
		UpdateReviewTypeFn: func(_ context.Context, id uuid.UUID, in model.ReviewTypeUpdate) (*model.ReviewType, error) {
			switch {
			case id != someID:
				return nil, store.ErrNotFound
			case in.Name != nil && *in.Name == "taken":
				return nil, store.ErrConflict
			}
			updated = &in
			out := sampleReviewType()
			if in.Name != nil {
				out.Name = *in.Name
			}
			return out, nil
		},
		DeleteReviewTypeFn: func(_ context.Context, id uuid.UUID) error {
			switch id {
			case someID:
				deleted = id
				return nil
			case otherID:
				return store.ErrConflict // still used by an item type
			}
			return store.ErrNotFound
		},
	}
	path := "/review-types/" + someID.String()
	unknown := "/review-types/" + uuid.New().String()
	runRouteCases(t, []routeCase{
		{"list (member), pagination forwarded", "GET", "/review-types?page=2&per_page=5", testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if listed.Page != 2 || listed.PerPage != 5 || !bytes.Contains(b, []byte(`"comic_review"`)) {
					t.Errorf("list: %+v %s", listed, b)
				}
			}},
		{"list anonymous", "GET", "/review-types", "", "", mock, 401, nil},

		{"get (member)", "GET", path, testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				var rt model.ReviewType
				if json.Unmarshal(b, &rt) != nil || rt.ID != someID {
					t.Errorf("review type: %s", b)
				}
			}},
		{"get unknown", "GET", unknown, testutil.UserToken(), "", mock, 404, nil},
		{"get invalid id", "GET", "/review-types/nope", testutil.UserToken(), "", mock, 400, nil},
		{"get anonymous", "GET", path, "", "", mock, 401, nil},

		{"update (admin)", "PUT", path, testutil.AdminToken(), `{"name":"renamed","attributes_schema":` + validCriteria + `}`, mock, 200,
			func(t *testing.T, b []byte) {
				if updated == nil || updated.Name == nil || *updated.Name != "renamed" || len(updated.AttributesSchema) == 0 ||
					!bytes.Contains(b, []byte(`"renamed"`)) {
					t.Errorf("update forwarded: %+v %s", updated, b)
				}
			}},
		{"update (member)", "PUT", path, testutil.UserToken(), `{"name":"x"}`, mock, 403, nil},
		{"update (moderator)", "PUT", path, testutil.ModeratorToken(), `{"name":"x"}`, mock, 403, nil},
		{"update unknown", "PUT", unknown, testutil.AdminToken(), `{"name":"x"}`, mock, 404, nil},
		{"update duplicate name", "PUT", path, testutil.AdminToken(), `{"name":"taken"}`, mock, 409, nil},
		{"update criterion that is not 0 to 10", "PUT", path, testutil.AdminToken(),
			`{"attributes_schema":{"type":"object","properties":{"story":{"type":"string"}}}}`, mock, 422, nil},
		{"update invalid context_label", "PUT", path, testutil.AdminToken(), `{"context_label":{"xx":"Lu sur"}}`, mock, 422, nil},
		{"update invalid JSON", "PUT", path, testutil.AdminToken(), `{`, mock, 400, nil},
		{"update anonymous", "PUT", path, "", `{"name":"x"}`, mock, 401, nil},

		{"delete (admin)", "DELETE", path, testutil.AdminToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if deleted != someID {
					t.Errorf("deleted: %s", deleted)
				}
			}},
		{"delete still used", "DELETE", "/review-types/" + otherID.String(), testutil.AdminToken(), "", mock, 409, nil},
		{"delete unknown", "DELETE", unknown, testutil.AdminToken(), "", mock, 404, nil},
		{"delete (contributor)", "DELETE", path, testutil.ContributorToken(), "", mock, 403, nil},
		{"delete anonymous", "DELETE", path, "", "", mock, 401, nil},
	})
}

// Creation refusals (success and rights: TestReviewType_Admin).
func TestCreateReviewType_Refusals(t *testing.T) {
	called := false
	mock := &testutil.MockStore{
		CreateReviewTypeFn: func(context.Context, model.ReviewTypeCreate) (*model.ReviewType, error) {
			called = true
			return nil, store.ErrConflict // name taken
		},
	}
	notCalled := func(t *testing.T, _ []byte) {
		if called {
			t.Error("store called for an invalid review type")
		}
	}
	runRouteCases(t, []routeCase{
		{"no name", "POST", "/review-types", testutil.AdminToken(), `{"attributes_schema":` + validCriteria + `}`, mock, 422, notCalled},
		{"schema that is not an object", "POST", "/review-types", testutil.AdminToken(), `{"name":"x","attributes_schema":{"type":"array"}}`, mock, 422, notCalled},
		{"context label in an unknown language", "POST", "/review-types", testutil.AdminToken(),
			`{"name":"x","attributes_schema":` + validCriteria + `,"context_label":{"de":"Gelesen"}}`, mock, 422, notCalled},
		{"invalid JSON", "POST", "/review-types", testutil.AdminToken(), `{`, mock, 400, notCalled},
		{"name taken", "POST", "/review-types", testutil.AdminToken(), `{"name":"comic_review","attributes_schema":` + validCriteria + `}`, mock, 409, nil},
	})
}
