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

// Audit Q-022: the membership of an item (incoming relations of a composition
// type) is read on its own, whatever page the other relations fall on.
func TestListPartOfPage(t *testing.T) {
	it, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: unique("part_of"), AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	if err != nil {
		t.Fatal(err)
	}
	// Relations sorted by type name: the composition type sorts after the other one.
	newType := func(name, schema string) uuid.UUID {
		rt, err := s.CreateRelationType(ctx, model.RelationTypeCreate{Name: unique(name),
			SourceItemTypeIDs: []uuid.UUID{it.ID}, TargetItemTypeIDs: []uuid.UUID{it.ID},
			AttributesSchema: json.RawMessage(schema)})
		if err != nil {
			t.Fatal(err)
		}
		return rt.ID
	}
	composition := newType("zz_part_of", `{"type":"object","x-completeness":true}`)
	plain := newType("aa_part_of", `{"type":"object"}`)
	t.Cleanup(func() { dropOwnType(s, it.ID, composition, plain) })
	item := func() uuid.UUID {
		i, err := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
		if err != nil {
			t.Fatal(err)
		}
		return i.ID
	}
	relate := func(rt, source, target uuid.UUID) uuid.UUID {
		r, err := s.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: rt, SourceItemID: source, TargetItemID: target})
		if err != nil {
			t.Fatal(err)
		}
		return r.ID
	}
	volume := item()
	for range 101 {
		relate(plain, volume, item())
	}
	relate(composition, volume, item()) // the volume contains something: not its membership
	edition := item()
	partOf := relate(composition, edition, volume) // created last: beyond the first page

	first, total, err := s.ListItemRelationsPage(ctx, volume, nil, model.Pagination{Page: 1, PerPage: 100})
	if err != nil || total != 103 || slices.ContainsFunc(first, func(r model.ItemRelation) bool { return r.ID == partOf }) {
		t.Fatalf("first page: %d relations of %d (%v), the membership must not be on it", len(first), total, err)
	}
	got, total, err := s.ListPartOfPage(ctx, volume, model.Pagination{Page: 1, PerPage: 100})
	if err != nil || total != 1 || len(got) != 1 || got[0].ID != partOf || got[0].SourceItem == nil || got[0].SourceItem.ID != edition {
		t.Fatalf("part of: %+v, total %d, %v", got, total, err)
	}
}
