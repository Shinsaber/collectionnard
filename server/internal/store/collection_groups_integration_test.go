//go:build integration

package store_test

import (
	"encoding/json"
	"fmt"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Version 1.0, lot 6: two editions that share volume 2, a volume of none.
func TestCollectionGroups(t *testing.T) {
	object := json.RawMessage(`{"type":"object"}`)
	newType := func(name string) uuid.UUID {
		it, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: unique(name), AttributesSchema: object})
		if err != nil {
			t.Fatal(err)
		}
		return it.ID
	}
	edition, volume := newType("grp_edition"), newType("grp_volume")
	newRelation := func(name, schema string) uuid.UUID {
		rt, err := s.CreateRelationType(ctx, model.RelationTypeCreate{Name: unique(name), SourceItemTypeIDs: []uuid.UUID{edition},
			TargetItemTypeIDs: []uuid.UUID{volume}, AttributesSchema: json.RawMessage(schema)})
		if err != nil {
			t.Fatal(err)
		}
		return rt.ID
	}
	contains := newRelation("grp_contains", `{"type":"object","properties":{"rank":{"type":"number"}},"x-sort":["rank"],"x-completeness":true}`)
	mentions := newRelation("grp_mentions", `{"type":"object"}`)
	t.Cleanup(func() { dropOwnType(s, volume); dropOwnType(s, edition, contains, mentions) })
	newItem := func(typeID uuid.UUID) uuid.UUID {
		it, err := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: typeID, Attributes: json.RawMessage(`{}`)})
		if err != nil {
			t.Fatal(err)
		}
		return it.ID
	}
	link := func(rt, from, to uuid.UUID, rank int) {
		if _, err := s.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: rt, SourceItemID: from, TargetItemID: to,
			Attributes: json.RawMessage(fmt.Sprintf(`{"rank":%d}`, rank))}); err != nil {
			t.Fatal(err)
		}
	}
	first, second := newItem(edition), newItem(edition)
	v1, v2, v3, alone := newItem(volume), newItem(volume), newItem(volume), newItem(volume)
	link(contains, first, v2, 2)
	link(contains, first, v1, 1)
	link(contains, first, v3, 3)
	link(contains, second, v2, 1)
	link(mentions, second, alone, 1) // not a composition: groups nothing

	owner := member(t, s, "grp_owner", model.RoleUser)
	col := ownCollection(t, owner.ID, ownershipType)
	t.Cleanup(func() { _ = s.DeleteCollection(ctx, col.ID) })
	// Volume 2 twice: two lots, one item.
	for _, ids := range [][]uuid.UUID{{v2, v1, alone}, {v2}} {
		if _, err := s.AddCollectionItems(ctx, col.ID, model.CollectionItemsAdd{ItemIDs: ids}, nil); err != nil {
			t.Fatal(err)
		}
	}

	options, err := s.ListCollectionGroupings(ctx, col.ID)
	if err != nil || len(options) != 1 || options[0].ID != edition {
		t.Fatalf("groupings: %+v %v", options, err)
	}
	counts := func(f store.CollectionItemFilters) (map[uuid.UUID][3]int, int) {
		t.Helper()
		groups, without, err := s.ListCollectionGroups(ctx, col.ID, edition, f)
		if err != nil {
			t.Fatal(err)
		}
		out := map[uuid.UUID][3]int{}
		for _, g := range groups {
			out[g.Item.ID] = [3]int{g.Lots, g.Owned, g.Total}
		}
		return out, without
	}
	if got, without := counts(store.CollectionItemFilters{}); len(got) != 2 || got[first] != [3]int{3, 2, 3} || got[second] != [3]int{2, 1, 1} || without != 1 {
		t.Errorf("groups: %v, %d without a parent", got, without)
	}

	testPlaces(t, owner.ID, edition, volume, contains)

	items := func(g *store.LotGroup, sort string) []uuid.UUID {
		t.Helper()
		lots, total, err := s.ListCollectionItems(ctx, col.ID, model.Pagination{Page: 1, PerPage: 50},
			store.CollectionItemFilters{Group: g, ItemFilters: store.ItemFilters{Sort: sort}})
		if err != nil || total != len(lots) {
			t.Fatalf("%d lots, total %d, %v", len(lots), total, err)
		}
		ids := make([]uuid.UUID, len(lots))
		for i, l := range lots {
			ids[i] = l.ItemID
		}
		return ids
	}
	if got := items(&store.LotGroup{Parent: &first}, ""); !slices.Equal(got, []uuid.UUID{v1, v2, v2}) {
		t.Errorf("lots by rank: %v", got)
	}
	if got := items(&store.LotGroup{Parent: &first}, "-created_at"); !slices.Equal(got, []uuid.UUID{v2, v2, v1}) {
		t.Errorf("explicit sort: %v", got)
	}
	if got := items(&store.LotGroup{WithoutParentOf: edition}, ""); !slices.Equal(got, []uuid.UUID{alone}) {
		t.Errorf("lots without a parent: %v", got)
	}

	// The search chooses the lots shown, not the completeness.
	lot := lotsOf(t, col.ID)
	i := slices.IndexFunc(lot, func(l model.CollectionItem) bool { return l.ItemID == v1 })
	three := 3
	if _, err := s.UpdateCollectionItem(ctx, col.ID, lot[i].ID, model.CollectionItemUpdate{Quantity: &three, Attributes: json.RawMessage(`{}`)}); err != nil {
		t.Fatal(err)
	}
	if got, without := counts(store.CollectionItemFilters{Multiple: true}); len(got) != 1 || got[first] != [3]int{1, 2, 3} || without != 0 {
		t.Errorf("search: %v, %d without a parent", got, without)
	}

	// Default grouping: kept, exported and imported, forgotten with its item type.
	col, err = s.UpdateCollection(ctx, col.ID, model.CollectionUpdate{GroupBy: model.OptionalUUID{Set: true, Value: &edition}})
	if err != nil || col.GroupBy == nil || *col.GroupBy != edition {
		t.Fatalf("group_by: %+v %v", col, err)
	}
	name := "x"
	if col, err = s.UpdateCollection(ctx, col.ID, model.CollectionUpdate{Name: &name}); err != nil || col.GroupBy == nil {
		t.Errorf("group_by lost by another change: %+v %v", col, err)
	}
	unknown := uuid.New()
	for _, c := range []struct{ in, want *uuid.UUID }{{&edition, &edition}, {&unknown, nil}, {nil, nil}} {
		exp := &model.CollectionExport{Format: model.CollectionFormat, Version: model.ExportVersion}
		exp.Collection.Name, exp.Collection.CollectionType.ID, exp.Collection.GroupBy = unique("grp"), ownershipType, c.in
		rep, err := s.ImportCollection(ctx, owner.ID, exp, false)
		if err != nil || rep.CollectionID == nil {
			t.Fatalf("import: %+v %v", rep, err)
		}
		got, err := s.GetCollection(ctx, *rep.CollectionID)
		if err != nil || (got.GroupBy == nil) != (c.want == nil) {
			t.Errorf("import of group_by %v: %+v %v", c.in, got.GroupBy, err)
		}
	}
	empty := newType("grp_empty")
	if _, err := s.UpdateCollection(ctx, col.ID, model.CollectionUpdate{GroupBy: model.OptionalUUID{Set: true, Value: &empty}}); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteItemType(ctx, empty); err != nil {
		t.Fatal(err)
	}
	if col, err = s.GetCollection(ctx, col.ID); err != nil || col.GroupBy != nil {
		t.Errorf("group_by of a deleted type: %+v %v", col.GroupBy, err)
	}
}

// Version 1.0, lot 8b: a volume and its collector share a place, whichever is
// owned; a volume without a number, or of another type, has its own.
func testPlaces(t *testing.T, owner, edition, volume, contains uuid.UUID) {
	t.Helper()
	guide, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: unique("grp_guide"), AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateRelationType(ctx, contains, model.RelationTypeUpdate{TargetItemTypeIDs: []uuid.UUID{volume, guide.ID}}); err != nil {
		t.Fatal(err)
	}
	item := func(typeID uuid.UUID) uuid.UUID {
		it, err := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: typeID, Attributes: json.RawMessage(`{}`)})
		if err != nil {
			t.Fatal(err)
		}
		return it.ID
	}
	parent := item(edition)
	ids := map[string]uuid.UUID{}
	for _, p := range []struct {
		name, attrs string
		typeID      uuid.UUID
	}{
		{"classic", `{"rank":1}`, volume}, {"collector", `{"rank":1.0}`, volume}, {"guide", `{"rank":1}`, guide.ID},
		{"second", `{"rank":2}`, volume}, {"loose", `{}`, volume}, {"loose too", `{}`, volume},
	} {
		ids[p.name] = item(p.typeID)
		if _, err := s.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: contains, SourceItemID: parent, TargetItemID: ids[p.name],
			Attributes: json.RawMessage(p.attrs)}); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		for _, id := range ids {
			_ = s.DeleteItem(ctx, id)
		}
		_ = s.DeleteItemType(ctx, guide.ID)
	})
	for _, c := range []struct {
		have  []string
		owned int
	}{{[]string{"collector"}, 1}, {[]string{"classic", "collector"}, 1}, {[]string{"collector", "guide", "loose"}, 3}} {
		col := ownCollection(t, owner, ownershipType)
		var add []uuid.UUID
		for _, name := range c.have {
			add = append(add, ids[name])
		}
		if _, err := s.AddCollectionItems(ctx, col.ID, model.CollectionItemsAdd{ItemIDs: add}, nil); err != nil {
			t.Fatal(err)
		}
		groups, _, err := s.ListCollectionGroups(ctx, col.ID, edition, store.CollectionItemFilters{})
		if err != nil || len(groups) != 1 || groups[0].Owned != c.owned || groups[0].Total != 5 {
			t.Errorf("%v: groups %+v %v, want %d of 5", c.have, groups, err, c.owned)
		}
		st, err := s.GetCollectionStats(ctx, col.ID, nil)
		if err != nil || len(st.Completeness) != 1 || st.Completeness[0].Owned != c.owned || st.Completeness[0].Total != 5 {
			t.Errorf("%v: completeness %+v %v, want %d of 5", c.have, st, err, c.owned)
		}
		_ = s.DeleteCollection(ctx, col.ID)
	}
}
