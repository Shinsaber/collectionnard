//go:build integration

package store_test

import (
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
)

// Another order of a series has its own seasons and arranges the episodes of the
// reference order (version 1.0, lot 3): an owned episode counts once, in its
// reference season, and each season lists its episodes in its own order.
func TestEpisodeOrder(t *testing.T) {
	st := seededStore(t, "colec_test_episode_order")
	var (
		orderType      = uuid.MustParse("b0000000-0000-0000-0000-000000000006")
		containsSeason = uuid.MustParse("c0000000-0000-0000-0000-000000000002")
		orderedAs      = uuid.MustParse("c0000000-0000-0000-0000-000000000006")
		arranges       = uuid.MustParse("c0000000-0000-0000-0000-000000000007")
		episode2       = uuid.MustParse("e0000000-0000-0000-0000-000000000011")
		episode3       = uuid.MustParse("e0000000-0000-0000-0000-000000000012")
		ownership      = uuid.MustParse("d0000000-0000-0000-0000-000000000001")
	)
	item := func(typ uuid.UUID, attrs string) uuid.UUID {
		t.Helper()
		it, err := st.CreateItem(ctx, model.ItemCreate{ItemTypeID: typ, Attributes: json.RawMessage(attrs)})
		if err != nil {
			t.Fatal(err)
		}
		return it.ID
	}
	link := func(rt, from, to uuid.UUID, attrs string) {
		t.Helper()
		if _, err := st.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: rt, SourceItemID: from, TargetItemID: to, Attributes: json.RawMessage(attrs)}); err != nil {
			t.Fatal(err)
		}
	}
	dvd := item(orderType, `{"title":{"fr":"Ordre DVD"},"kind":"dvd"}`)
	season := item(typeSaison, `{"number":1}`)
	link(orderedAs, itemSerie, dvd, `{}`)
	link(containsSeason, dvd, season, `{"order":1}`)
	// The third episode opens the DVD season; the first two are joined as its episode 2.
	link(arranges, season, episode2, `{"number":2,"part":2}`)
	link(arranges, season, itemPilot, `{"number":2,"part":1}`)
	link(arranges, season, episode3, `{"number":1}`)

	rels, _, err := st.ListItemRelationsPage(ctx, season, &arranges, model.Pagination{Page: 1, PerPage: 10})
	if err != nil || len(rels) != 3 || rels[0].TargetItemID != episode3 || rels[1].TargetItemID != itemPilot || rels[2].TargetItemID != episode2 {
		t.Errorf("DVD season: %+v, err %v", rels, err)
	}

	col, err := st.CreateCollection(ctx, shinsaberUser, model.CollectionCreate{CollectionTypeID: ownership, Name: "Épisodes"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: itemPilot, Attributes: json.RawMessage(`{}`)}); err != nil {
		t.Fatal(err)
	}
	stats, err := st.GetCollectionStats(ctx, col.ID, nil)
	if err != nil {
		t.Fatal(err)
	}
	owned := map[uuid.UUID]int{}
	for _, c := range stats.Completeness {
		owned[c.Item.ID] = c.Owned
	}
	if owned[itemSaison1] != 1 || owned[season] != 0 {
		t.Errorf("completeness: %+v", stats.Completeness)
	}
}
