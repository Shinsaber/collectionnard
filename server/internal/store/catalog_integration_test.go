//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/itemquery"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// ownCatalog is a corner of the catalog of the shared database that one test
// owns: an item type, a relation type from it to itself, two items. No other
// test lists, counts or searches what is in it.
type ownCatalog struct {
	itemType, relationType uuid.UUID
	a, b                   *model.Item
}

func newOwnCatalog(t *testing.T, schema string) ownCatalog {
	t.Helper()
	it, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: unique("own"), AttributesSchema: json.RawMessage(schema)})
	if err != nil {
		t.Fatal(err)
	}
	rt, err := s.CreateRelationType(ctx, model.RelationTypeCreate{Name: unique("own_rel"),
		SourceItemTypeIDs: []uuid.UUID{it.ID}, TargetItemTypeIDs: []uuid.UUID{it.ID},
		AttributesSchema: json.RawMessage(`{"type":"object","properties":{"note":{"type":"string"}}}`)})
	if err != nil {
		t.Fatal(err)
	}
	c := ownCatalog{itemType: it.ID, relationType: rt.ID}
	t.Cleanup(func() { dropOwnType(s, it.ID, rt.ID) })
	for _, p := range []**model.Item{&c.a, &c.b} {
		if *p, err = s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)}); err != nil {
			t.Fatal(err)
		}
	}
	return c
}

// dropOwnType removes, as far as it can, an item type a test created with its
// items and relation types: the shared database keeps few types (a first page
// of ListItemTypes holds the seed's).
func dropOwnType(st *store.PgStore, itemType uuid.UUID, relationTypes ...uuid.UUID) {
	items, _, _ := st.ListItems(ctx, model.Pagination{Page: 1, PerPage: 100}, store.ItemFilters{ItemTypeID: &itemType})
	for _, it := range items {
		_ = st.DeleteItem(ctx, it.ID)
	}
	for _, rt := range relationTypes {
		_ = st.DeleteRelationType(ctx, rt)
	}
	_ = st.DeleteItemType(ctx, itemType)
}

func TestUpdateRelation(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	editor, err := s.CreateUser(ctx, unique("rel_editor"), unique("rel_editor")+"@example.org", "x", model.RoleContributor)
	if err != nil {
		t.Fatal(err)
	}
	actx := store.WithActor(ctx, store.Actor{UserID: editor.ID, Origin: store.OriginDirect})
	rel, err := s.CreateRelation(actx, model.ItemRelationCreate{RelationTypeID: c.relationType,
		SourceItemID: c.a.ID, TargetItemID: c.b.ID, Attributes: json.RawMessage(`{"note":"avant"}`)})
	if err != nil {
		t.Fatal(err)
	}

	got, err := s.UpdateRelation(actx, rel.ID, model.ItemRelationUpdate{Attributes: json.RawMessage(`{"note":"après"}`)})
	if err != nil {
		t.Fatal(err)
	}
	if string(got.Attributes) != `{"note": "après"}` || got.RelationType == nil || got.RelationType.ID != c.relationType ||
		got.SourceItemID != c.a.ID || got.TargetItemID != c.b.ID {
		t.Errorf("updated: %+v %s", got, got.Attributes)
	}
	// The write goes through the history, credited to the actor of the context.
	h, err := s.GetItemHistory(ctx, c.b.ID)
	if err != nil || len(h.Entries) == 0 {
		t.Fatalf("history: %+v %v", h, err)
	}
	if e := h.Entries[0]; e.Kind != "relation" || e.EntityID != rel.ID || e.Version != 2 || e.UserID == nil || *e.UserID != editor.ID ||
		string(e.Before) != `{"note": "avant"}` || string(e.After) != `{"note": "après"}` {
		t.Errorf("history entry: %+v %s → %s", e, e.Before, e.After)
	}

	if _, err := s.UpdateRelation(ctx, uuid.New(), model.ItemRelationUpdate{Attributes: json.RawMessage(`{}`)}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown relation: %v", err)
	}
	if err := s.DeleteRelation(ctx, rel.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteRelation(ctx, rel.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("second delete: %v", err)
	}
	// A relation from an item to itself breaks a constraint of the table: an error, neither 404 nor 409.
	_, err = s.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: c.relationType, SourceItemID: c.a.ID, TargetItemID: c.a.ID})
	if err == nil || errors.Is(err, store.ErrNotFound) || errors.Is(err, store.ErrConflict) {
		t.Errorf("relation to itself: %v", err)
	}
}

func TestItem_WriteEdges(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	// No attributes: an empty object.
	bare, err := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: c.itemType})
	if err != nil || string(bare.Attributes) != `{}` {
		t.Fatalf("bare item: %+v %v", bare, err)
	}
	// Tags alone: replaced, lowercased, blanks ignored; the attributes are kept.
	tags := []string{" Qwerty-A ", "", "qwerty-b"}
	got, err := s.UpdateItem(ctx, bare.ID, model.ItemUpdate{Tags: &tags})
	if err != nil || string(got.Attributes) != `{}` || len(got.Tags) != 2 {
		t.Fatalf("tags only: %+v %v", got, err)
	}
	names := []string{got.Tags[0].Name, got.Tags[1].Name}
	slices.Sort(names)
	if !slices.Equal(names, []string{"qwerty-a", "qwerty-b"}) {
		t.Errorf("tags: %v", names)
	}
	if _, err := s.UpdateItem(ctx, uuid.New(), model.ItemUpdate{Attributes: json.RawMessage(`{}`)}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item: %v", err)
	}
	// Lot E (audit 2026-11-11): tags alone on an unknown item hit the foreign key
	// of item_tags, and PUT /items/{id} answered 500 instead of 404.
	if _, err := s.UpdateItem(ctx, uuid.New(), model.ItemUpdate{Tags: &tags}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("tags alone on an unknown item: %v", err)
	}
	if err := s.DeleteItem(ctx, bare.ID); err != nil {
		t.Fatal(err)
	}
}

// Every row of an import file is checked on its own, and every rejected row is
// reported at its place: the checks made before writing, and the constraints
// of the database translated by describeDBError. Nothing is written.
func TestImportCatalog_RowErrors(t *testing.T) {
	selfRel := uuid.New() // a valid relation type Series → Series, written in the same transaction
	nobody := uuid.New()
	cat := &model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion,
		ReviewTypes: []model.ExportReviewType{
			{ExportMetaType: model.ExportMetaType{Name: unique("imp_rt")}},
			{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: "  "}},
			{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: unique("imp_rt"),
				AttributesSchema: json.RawMessage(`{"type":"object","properties":{"story":{"type":"string"}}}`)}},
			{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: unique("imp_rt")}, ContextLabel: map[string]string{"xx": "?"}},
		},
		ItemTypes: []model.ExportItemType{
			{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: unique("imp_it"), AttributesSchema: json.RawMessage(`{"type":"string"}`)}},
			{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: strings.Repeat("n", 101)}},
			{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: unique("imp_it")}, ReviewTypeID: &nobody},
		},
		CollectionTypes: []model.ExportCollectionType{
			{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: unique("imp_ct")}, ItemTypeIDs: []uuid.UUID{nobody}},
		},
		RelationTypes: []model.ExportRelationType{
			{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: unique("imp_rel")}, TargetItemTypeIDs: []uuid.UUID{typeEpisode}},
			{ExportMetaType: model.ExportMetaType{ID: selfRel, Name: unique("imp_rel")},
				SourceItemTypeIDs: []uuid.UUID{typeSerie}, TargetItemTypeIDs: []uuid.UUID{typeSerie}},
			// Audit C-008: x-sort names a key the schema does not have.
			{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: unique("imp_rel"),
				AttributesSchema: json.RawMessage(`{"type":"object","properties":{"disc":{"type":"integer"}},"x-sort":["order"]}`)},
				SourceItemTypeIDs: []uuid.UUID{typeSerie}, TargetItemTypeIDs: []uuid.UUID{typeSerie}},
		},
		Items: []model.ExportItem{{ItemTypeID: typeSerie, Attributes: json.RawMessage(`{"title":"sans id"}`)}},
		Relations: []model.ExportRelation{
			{RelationTypeID: rtEditeEn, SourceItemID: itemSerie, TargetItemID: itemDVD},
			{ID: uuid.New(), RelationTypeID: nobody, SourceItemID: itemSerie, TargetItemID: itemDVD},
			{ID: uuid.New(), RelationTypeID: rtEditeEn, SourceItemID: nobody, TargetItemID: itemDVD},
			{ID: uuid.New(), RelationTypeID: rtEditeEn, SourceItemID: itemSerie, TargetItemID: nobody},
			{ID: uuid.New(), RelationTypeID: rtEditeEn, SourceItemID: itemSerie, TargetItemID: itemPilot},
			{ID: uuid.New(), RelationTypeID: rtEditeEn, SourceItemID: itemSerie, TargetItemID: itemDVD},
			{ID: uuid.New(), RelationTypeID: selfRel, SourceItemID: itemSerie, TargetItemID: itemSerie},
		},
	}
	rep, err := s.ImportCatalog(ctx, cat, false)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{
		"review_types/0":     "id is required",
		"review_types/1":     "name is required",
		"review_types/2":     "attributes_schema",
		"review_types/3":     "context_label",
		"item_types/0":       "attributes_schema",
		"item_types/1":       "", // too long for the column: the message of PostgreSQL
		"item_types/2":       "references an unknown entity",
		"collection_types/0": "item_type_ids",
		"relation_types/0":   "must not be empty",
		"relation_types/2":   "x-sort",
		"items/0":            "id is required",
		"relations/0":        "id is required",
		"relations/1":        "unknown relation_type_id",
		"relations/2":        "unknown source_item_id",
		"relations/3":        "unknown target_item_id",
		"relations/4":        "target item type is not allowed",
		"relations/5":        "already exists", // same relation as the seed's, another id
		"relations/6":        "invalid value",  // an item related to itself
	}
	got := map[string]string{}
	for _, e := range rep.Errors {
		got[fmt.Sprintf("%s/%d", e.Entity, e.Index)] = e.Message
	}
	for key, fragment := range want {
		msg, ok := got[key]
		if !ok || !strings.Contains(msg, fragment) {
			t.Errorf("%s: %q, want it to contain %q", key, msg, fragment)
		}
	}
	if rep.Applied || len(rep.Errors) != len(want) {
		t.Errorf("applied %v, %d errors: %+v", rep.Applied, len(rep.Errors), rep.Errors)
	}
	if _, err := s.GetRelationType(ctx, selfRel); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("the valid relation type must not be written: %v", err)
	}
}

// A meta-type identical but for its junctions counts as updated; a dry run
// writes nothing.
func TestImportCatalog_JunctionsOnlyChange(t *testing.T) {
	ct, err := s.CreateCollectionType(ctx, model.CollectionTypeCreate{Name: unique("imp_ct"), ItemTypeIDs: []uuid.UUID{typeSerie}})
	if err != nil {
		t.Fatal(err)
	}
	same, err := s.CreateCollectionType(ctx, model.CollectionTypeCreate{Name: unique("imp_ct"), ItemTypeIDs: []uuid.UUID{typeSerie}})
	if err != nil {
		t.Fatal(err)
	}
	rt, err := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: unique("imp_rt")})
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = s.DeleteCollectionType(ctx, ct.ID)
		_ = s.DeleteCollectionType(ctx, same.ID)
		_ = s.DeleteReviewType(ctx, rt.ID)
	}()
	meta := func(id uuid.UUID, name string, schema json.RawMessage) model.ExportMetaType {
		return model.ExportMetaType{ID: id, Name: name, AttributesSchema: schema}
	}
	cat := &model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion,
		CollectionTypes: []model.ExportCollectionType{
			{ExportMetaType: meta(ct.ID, ct.Name, ct.AttributesSchema), ItemTypeIDs: []uuid.UUID{typeEpisode}},
			{ExportMetaType: meta(same.ID, same.Name, same.AttributesSchema), ItemTypeIDs: []uuid.UUID{typeSerie}},
		},
		ReviewTypes: []model.ExportReviewType{
			{ExportMetaType: meta(rt.ID, rt.Name, rt.AttributesSchema), ContextRelationTypeIDs: []uuid.UUID{rtEditeEn}},
		},
	}
	rep, err := s.ImportCatalog(ctx, cat, true)
	if err != nil || len(rep.Errors) != 0 || rep.Applied {
		t.Fatalf("dry run: %+v %v", rep, err)
	}
	if c := counts(rep, model.EntityCollectionTypes); c.Updated != 1 || c.Unchanged != 1 || c.Created != 0 {
		t.Errorf("collection types: %+v", c)
	}
	if c := counts(rep, model.EntityReviewTypes); c.Updated != 1 || c.Unchanged != 0 {
		t.Errorf("review types: %+v", c)
	}
	if got, _ := s.GetCollectionType(ctx, ct.ID); !slices.Equal(got.ItemTypeIDs, []uuid.UUID{typeSerie}) {
		t.Errorf("dry run wrote the junctions: %v", got.ItemTypeIDs)
	}
	if got, _ := s.GetReviewType(ctx, rt.ID); len(got.ContextRelationTypeIDs) != 0 {
		t.Errorf("dry run wrote the contexts: %v", got.ContextRelationTypeIDs)
	}
}

// Filters on an array attribute (contains the element) and on a date (string
// comparison of ISO dates), and the relevance sort in both directions.
func TestListItems_ArrayAndDateFilters(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	mk := func(attrs string) uuid.UUID {
		t.Helper()
		it, err := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: c.itemType, Attributes: json.RawMessage(attrs)})
		if err != nil {
			t.Fatal(err)
		}
		return it.ID
	}
	early := mk(`{"title":"zorglub zorglub","genres":["polar","drame"],"released":"1999-12-31"}`)
	late := mk(`{"title":"zorglub","genres":["comedie"],"released":"2004-02-29"}`)
	odd := mk(`{"title":"autre","genres":"polar","released":2004}`) // values of another type never match
	pg := model.Pagination{Page: 1, PerPage: 20}
	f := func(key string, kind itemquery.Kind, op itemquery.Op, values ...any) store.ItemFilters {
		return store.ItemFilters{ItemTypeID: &c.itemType, Attrs: []itemquery.Filter{{Key: key, Kind: kind, Op: op, Values: values}}}
	}
	cases := []struct {
		name    string
		filters store.ItemFilters
		want    []uuid.UUID
	}{
		{"array contains", f("genres", itemquery.KindArray, itemquery.OpEq, "polar"), []uuid.UUID{early}},
		{"array contains one of", f("genres", itemquery.KindArray, itemquery.OpEq, "polar", "comedie"), []uuid.UUID{early, late}},
		{"date from", f("released", itemquery.KindDate, itemquery.OpGte, "2000-01-01"), []uuid.UUID{late}},
		{"date until", f("released", itemquery.KindDate, itemquery.OpLte, "2004-02-29"), []uuid.UUID{early, late}},
	}
	for _, tc := range cases {
		tc.filters.Sort = "created_at"
		page, total, err := s.ListItems(ctx, pg, tc.filters)
		if err != nil || total != len(tc.want) || !slices.Equal(ids(page), tc.want) {
			t.Errorf("%s: %v (total %d), want %v, err %v", tc.name, ids(page), total, tc.want, err)
		}
	}
	// Relevance: the title with the term twice first; "relevance" ascending, last.
	desc, _, err := s.ListItems(ctx, pg, store.ItemFilters{ItemTypeID: &c.itemType, Search: "zorglub"})
	if err != nil || !slices.Equal(ids(desc), []uuid.UUID{early, late}) {
		t.Errorf("most relevant first: %v %v", ids(desc), err)
	}
	asc, _, err := s.ListItems(ctx, pg, store.ItemFilters{ItemTypeID: &c.itemType, Search: "zorglub", Sort: "relevance"})
	if err != nil || !slices.Equal(ids(asc), []uuid.UUID{late, early}) {
		t.Errorf("least relevant first: %v %v", ids(asc), err)
	}
	// Attribute sort ascending, as text ("2004" before "2004-02-29"), missing values last.
	byDate, _, err := s.ListItems(ctx, pg, store.ItemFilters{ItemTypeID: &c.itemType, SortAttr: &itemquery.Sort{Key: "released"}})
	if err != nil || len(byDate) != 5 || !slices.Equal(ids(byDate)[:3], []uuid.UUID{early, odd, late}) {
		t.Errorf("sort by date: %v %v", ids(byDate), err)
	}
}

// Listed leaves out the types marked x-unlisted, and only them.
func TestListItems_Listed(t *testing.T) {
	st := seededStore(t, "colec_test_listed")
	pg := model.Pagination{Page: 1, PerPage: 100}
	all, total, err := st.ListItems(ctx, pg, store.ItemFilters{})
	if err != nil {
		t.Fatal(err)
	}
	types, _, err := st.ListItemTypes(ctx, pg)
	if err != nil {
		t.Fatal(err)
	}
	unlisted := map[uuid.UUID]bool{}
	for _, it := range types {
		var root struct {
			Unlisted bool `json:"x-unlisted"`
		}
		if err := json.Unmarshal(it.AttributesSchema, &root); err != nil {
			t.Fatal(err)
		}
		unlisted[it.ID] = root.Unlisted
	}
	var want []uuid.UUID
	for _, it := range all {
		if !unlisted[it.ItemTypeID] {
			want = append(want, it.ID)
		}
	}
	listed, n, err := st.ListItems(ctx, pg, store.ItemFilters{Listed: true})
	if err != nil || n != len(want) || !slices.Equal(ids(listed), want) || n == 0 || n == total {
		t.Errorf("listed: %v (total %d of %d), want %v, err %v", ids(listed), n, total, want, err)
	}
}
