//go:build integration

package store_test

import (
	"encoding/json"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
)

// Audit C-008: the relations of a type sort by the properties its `x-sort`
// names, ascending, missing values last, then by creation date; a type
// without `x-sort` keeps the creation order, whatever its attributes.
func TestListItemRelations_SortKeys(t *testing.T) {
	it, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: unique("sorted"), AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	if err != nil {
		t.Fatal(err)
	}
	const props = `"properties":{"disc":{"type":"integer"},"track":{"type":"integer"}}`
	newType := func(extra string) uuid.UUID {
		rt, err := s.CreateRelationType(ctx, model.RelationTypeCreate{Name: unique("sorted_rel"),
			SourceItemTypeIDs: []uuid.UUID{it.ID}, TargetItemTypeIDs: []uuid.UUID{it.ID},
			AttributesSchema: json.RawMessage(`{"type":"object",` + props + extra + `}`)})
		if err != nil {
			t.Fatal(err)
		}
		return rt.ID
	}
	sorted, plain := newType(`,"x-sort":["disc","track"]`), newType("")
	t.Cleanup(func() { dropOwnType(s, it.ID, sorted, plain) })

	item := func() uuid.UUID {
		i, err := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
		if err != nil {
			t.Fatal(err)
		}
		return i.ID
	}
	box := item()
	// Written out of order: disc 2 track 1, disc 1 track 2, no rank, disc 1 track 1.
	ranks := []string{`{"disc":2,"track":1}`, `{"disc":1,"track":2}`, `{}`, `{"disc":1,"track":1}`}
	targets := make([]uuid.UUID, len(ranks))
	for i, attrs := range ranks {
		targets[i] = item()
		for _, rt := range []uuid.UUID{sorted, plain} {
			if _, err := s.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: rt,
				SourceItemID: box, TargetItemID: targets[i], Attributes: json.RawMessage(attrs)}); err != nil {
				t.Fatal(err)
			}
		}
	}
	order := func(rt uuid.UUID) []uuid.UUID {
		list, err := s.ListItemRelations(ctx, box, &rt)
		if err != nil {
			t.Fatal(err)
		}
		out := make([]uuid.UUID, len(list))
		for i, r := range list {
			out[i] = r.TargetItemID
		}
		return out
	}
	if got, want := order(sorted), []uuid.UUID{targets[3], targets[1], targets[0], targets[2]}; !slices.Equal(got, want) {
		t.Errorf("x-sort [disc, track]: %v, want %v", got, want)
	}
	if got := order(plain); !slices.Equal(got, targets) {
		t.Errorf("without x-sort, the creation order: %v, want %v", got, targets)
	}
}
