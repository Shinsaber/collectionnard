package handler_test

// Catalog, collection and external routes that lacked a success or a refusal
// (audit Q-012, guard G1).

import (
	"bytes"
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

func TestCatalogRoutes_Missing(t *testing.T) {
	item := testutil.SampleItem()
	var relUpdate *model.ItemRelationUpdate
	mock := &testutil.MockStore{
		GetItemFn: func(_ context.Context, id uuid.UUID) (*model.Item, error) {
			if id != item.ID {
				return nil, store.ErrNotFound
			}
			return item, nil
		},
		GetRelationFn: func(_ context.Context, id uuid.UUID) (*model.ItemRelation, error) {
			if id != someID {
				return nil, store.ErrNotFound
			}
			rel := sampleRelation()
			rel.RelationType = sampleRelationType()
			rel.RelationType.AttributesSchema = json.RawMessage(`{"type":"object","properties":{"disc":{"type":"integer"}}}`)
			return rel, nil
		},
		UpdateRelationFn: func(_ context.Context, id uuid.UUID, in model.ItemRelationUpdate) (*model.ItemRelation, error) {
			relUpdate = &in
			rel := sampleRelation()
			rel.Attributes = in.Attributes
			return rel, nil
		},
	}
	relation := "/relations/" + someID.String()
	runRouteCases(t, []routeCase{
		{"get an item", "GET", "/items/" + item.ID.String(), testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				var got model.Item
				if json.Unmarshal(b, &got) != nil || got.ID != item.ID || !bytes.Contains(b, []byte("Breaking Bad")) {
					t.Errorf("item: %s", b)
				}
			}},

		{"update a relation (contributor)", "PUT", relation, testutil.ContributorToken(), `{"attributes":{"disc":2}}`, mock, 200,
			func(t *testing.T, b []byte) {
				if relUpdate == nil || string(relUpdate.Attributes) != `{"disc":2}` || !bytes.Contains(b, []byte(`"disc":2`)) {
					t.Errorf("update forwarded: %+v %s", relUpdate, b)
				}
			}},
		{"update a relation: attributes against its type", "PUT", relation, testutil.ContributorToken(), `{"attributes":{"disc":"two"}}`, mock, 422, nil},
		{"update an unknown relation", "PUT", "/relations/" + otherID.String(), testutil.AdminToken(), `{"attributes":{}}`, mock, 404, nil},

		{"history anonymous", "GET", "/items/" + item.ID.String() + "/history", "", "", mock, 401, nil},
		{"history: invalid id", "GET", "/items/nope/history", testutil.UserToken(), "", mock, 400, nil},

		{"duplicates of an unknown item type", "POST", "/items/duplicates", testutil.UserToken(),
			`{"item_type_id":"` + uuid.New().String() + `","attributes":{}}`, mock, 404, nil},
		{"duplicates: invalid JSON", "POST", "/items/duplicates", testutil.UserToken(), `{`, mock, 400, nil},

		{"connectors anonymous", "GET", "/external/connectors", "", "", mock, 401, nil},
		{"propose from an unknown connector", "POST", "/external/nope/propose", testutil.UserToken(), `{}`, mock, 404, nil},
	})
}

func TestDeleteItemType_Refusals(t *testing.T) {
	mock := &testutil.MockStore{
		DeleteItemTypeFn: func(_ context.Context, id uuid.UUID) error {
			if id == someID {
				return store.ErrConflict // items still of this type
			}
			return store.ErrNotFound
		},
	}
	runRouteCases(t, []routeCase{
		{"type still used", "DELETE", "/item-types/" + someID.String(), testutil.AdminToken(), "", mock, 409, nil},
		{"unknown type", "DELETE", "/item-types/" + otherID.String(), testutil.AdminToken(), "", mock, 404, nil},
		{"invalid id", "DELETE", "/item-types/nope", testutil.AdminToken(), "", mock, 400, nil},
		{"contributor", "DELETE", "/item-types/" + someID.String(), testutil.ContributorToken(), "", mock, 403, nil},
	})
}

// The daily quota of the proposals applies to those made from an external
// source, before the source is even queried.
func TestProposeExternal_DailyQuota(t *testing.T) {
	mock := &testutil.MockStore{
		ProposalQuotaUsageFn: func(_ context.Context, author uuid.UUID) (int, int, int, error) {
			if author != testutil.UserID {
				t.Errorf("quota of %s", author)
			}
			return 0, 0, 20, nil
		},
	}
	runRouteCases(t, []routeCase{
		{"propose: 20 proposals today", "POST", "/external/bd-manga/propose", testutil.UserToken(), `{"work":"Q1"}`, mock, 409,
			func(t *testing.T, b []byte) {
				if !bytes.Contains(b, []byte(`"proposal_quota"`)) {
					t.Errorf("expected proposal_quota: %s", b)
				}
			}},
	})
}

func TestCollectionRoutes_Missing(t *testing.T) {
	col := sampleCollection(testutil.UserID)
	var listedFor uuid.UUID
	var listedType *uuid.UUID
	var deleted []uuid.UUID
	mock := &testutil.MockStore{
		ListCollectionsFn: func(_ context.Context, user uuid.UUID, _ model.Pagination, ct *uuid.UUID) ([]model.Collection, int, error) {
			listedFor, listedType = user, ct
			return []model.Collection{*col}, 1, nil
		},
		GetCollectionFn: func(_ context.Context, id uuid.UUID) (*model.Collection, error) {
			if id != col.ID {
				return nil, store.ErrNotFound
			}
			c := *col
			return &c, nil
		},
		DeleteCollectionFn: func(_ context.Context, id uuid.UUID) error {
			deleted = append(deleted, id)
			return nil
		},
	}
	path := "/collections/" + col.ID.String()
	unknown := "/collections/" + uuid.New().String()
	runRouteCases(t, []routeCase{
		{"list mine, type filter forwarded", "GET", "/collections?collection_type_id=" + col.CollectionTypeID.String(), testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if listedFor != testutil.UserID || listedType == nil || *listedType != col.CollectionTypeID || !bytes.Contains(b, []byte("Mes DVDs")) {
					t.Errorf("listed for %s, type %v: %s", listedFor, listedType, b)
				}
			}},
		{"list: invalid type filter", "GET", "/collections?collection_type_id=nope", testutil.UserToken(), "", mock, 400, nil},

		{"get my collection", "GET", path, testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				var got model.Collection
				if json.Unmarshal(b, &got) != nil || got.ID != col.ID {
					t.Errorf("collection: %s", b)
				}
			}},
		{"get the collection of someone else (admin included)", "GET", path, testutil.AdminToken(), "", mock, 404, nil},

		{"delete the collection of someone else (admin included)", "DELETE", path, testutil.AdminToken(), "", mock, 404,
			func(t *testing.T, _ []byte) {
				if len(deleted) != 0 {
					t.Errorf("deleted: %v", deleted)
				}
			}},
		{"delete an unknown collection", "DELETE", unknown, testutil.UserToken(), "", mock, 404, nil},
		{"delete my collection", "DELETE", path, testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if len(deleted) != 1 || deleted[0] != col.ID {
					t.Errorf("deleted: %v", deleted)
				}
			}},

		{"revoke a link of someone else's collection", "DELETE", path + "/share-links/" + uuid.New().String(), testutil.AdminToken(), "", mock, 404, nil},
		{"revoke an unknown link", "DELETE", path + "/share-links/" + uuid.New().String(), testutil.UserToken(), "", mock, 404, nil},
		{"revoke: invalid link id", "DELETE", path + "/share-links/nope", testutil.UserToken(), "", mock, 400, nil},
	})
}
