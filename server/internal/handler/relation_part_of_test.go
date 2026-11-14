package handler_test

import (
	"bytes"
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/testutil"
)

// Audit Q-022: part_of=true reads the membership of the item on its own, not
// the page of its relations.
func TestListItemRelations_PartOf(t *testing.T) {
	item := uuid.New()
	membership := sampleRelation()
	mock := &testutil.MockStore{
		ListPartOfPageFn: func(_ context.Context, itemID uuid.UUID, pg model.Pagination) ([]model.ItemRelation, int, error) {
			if itemID != item || pg.PerPage != 100 {
				t.Errorf("part of: item %s, pagination %+v", itemID, pg)
			}
			return []model.ItemRelation{*membership}, 1, nil
		},
		ListItemRelationsPageFn: func(context.Context, uuid.UUID, *uuid.UUID, model.Pagination) ([]model.ItemRelation, int, error) {
			t.Error("part_of=true must not read the page of the relations")
			return nil, 0, nil
		},
	}
	path := "/items/" + item.String() + "/relations"
	runRouteCases(t, []routeCase{
		{"part of", "GET", path + "?part_of=true", testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if !bytes.Contains(b, []byte(membership.ID.String())) || !bytes.Contains(b, []byte(`"total":1`)) {
					t.Errorf("unexpected page: %s", b)
				}
			}},
		{"part of, malformed", "GET", path + "?part_of=maybe", testutil.UserToken(), "", mock, 400, nil},
	})
}
