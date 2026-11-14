//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// unique names a meta-type, an account or a collection of the shared database
// after the test: nothing another test reads, whatever the order they run in.
func unique(prefix string) string {
	return prefix + "_" + uuid.NewString()[:8]
}

// The SQL of the meta-types translates its constraints: a name taken is
// ErrConflict, an unknown id ErrNotFound, a type still in use ErrConflict. A
// failed write leaves nothing behind (one transaction with its junctions).

func TestCollectionType_Lifecycle(t *testing.T) {
	name := unique("ct")
	ct, err := s.CreateCollectionType(ctx, model.CollectionTypeCreate{Name: name,
		ItemTypeIDs: []uuid.UUID{typeEpisode, typeSerie, typeSerie}})
	if err != nil {
		t.Fatal(err)
	}
	// Schema defaults to {}; item types once each, ordered by id.
	if string(ct.AttributesSchema) != `{}` || !slices.Equal(ct.ItemTypeIDs, []uuid.UUID{typeSerie, typeEpisode}) {
		t.Errorf("created: %s %v", ct.AttributesSchema, ct.ItemTypeIDs)
	}
	got, err := s.GetCollectionType(ctx, ct.ID)
	if err != nil || got.Name != name || len(got.ItemTypeIDs) != 2 {
		t.Errorf("read back: %+v %v", got, err)
	}
	if _, err := s.GetCollectionType(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown id: %v", err)
	}
	if _, err := s.CreateCollectionType(ctx, model.CollectionTypeCreate{Name: name}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("name taken: %v", err)
	}

	// An unknown item type rolls the creation back: the name stays free.
	other := unique("ct")
	if _, err := s.CreateCollectionType(ctx, model.CollectionTypeCreate{Name: other, ItemTypeIDs: []uuid.UUID{uuid.New()}}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item type: %v", err)
	}
	second, err := s.CreateCollectionType(ctx, model.CollectionTypeCreate{Name: other,
		AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	if err != nil || len(second.ItemTypeIDs) != 0 || string(second.AttributesSchema) != `{"type": "object"}` {
		t.Fatalf("name free after the rollback: %+v %v", second, err)
	}
	list, total, err := s.ListCollectionTypes(ctx, model.Pagination{Page: 1, PerPage: 100})
	if err != nil || total < 2 || !slices.ContainsFunc(list, func(c model.CollectionType) bool { return c.ID == ct.ID && len(c.ItemTypeIDs) == 2 }) {
		t.Errorf("list: %d %v", total, err)
	}

	// Update: renaming onto another type, unknown ids.
	if _, err := s.UpdateCollectionType(ctx, second.ID, model.CollectionTypeUpdate{Name: &name}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("rename onto a taken name: %v", err)
	}
	if _, err := s.UpdateCollectionType(ctx, uuid.New(), model.CollectionTypeUpdate{Name: new(unique("ct"))}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown collection type: %v", err)
	}
	if _, err := s.UpdateCollectionType(ctx, ct.ID, model.CollectionTypeUpdate{ItemTypeIDs: &[]uuid.UUID{uuid.New()}}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item type: %v", err)
	}
	if got, _ := s.GetCollectionType(ctx, ct.ID); len(got.ItemTypeIDs) != 2 {
		t.Errorf("a failed update keeps the list: %v", got.ItemTypeIDs)
	}
	desc := "décrit"
	updated, err := s.UpdateCollectionType(ctx, ct.ID, model.CollectionTypeUpdate{Description: &desc, ItemTypeIDs: &[]uuid.UUID{}})
	if err != nil || len(updated.ItemTypeIDs) != 0 || updated.Description == nil || *updated.Description != desc || updated.Name != name {
		t.Errorf("every item type again, name kept: %+v %v", updated, err)
	}

	// Delete: refused while a collection uses the type.
	col, err := s.CreateCollection(ctx, member(t, s, "ct_owner", model.RoleUser).ID, model.CollectionCreate{Name: unique("col"), CollectionTypeID: ct.ID})
	if err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteCollectionType(ctx, ct.ID); !errors.Is(err, store.ErrConflict) {
		t.Errorf("type in use: %v", err)
	}
	if err := s.DeleteCollection(ctx, col.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteCollectionType(ctx, ct.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteCollectionType(ctx, ct.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("second delete: %v", err)
	}
	if err := s.DeleteCollectionType(ctx, second.ID); err != nil {
		t.Fatal(err)
	}
}

func TestReviewType_ListAndUpdate(t *testing.T) {
	name := unique("rt")
	rt, err := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: name,
		ContextRelationTypeIDs: []uuid.UUID{rtEditeEn, uuid.New()}, ContextLabel: map[string]string{"fr": "Vu en"}})
	if err != nil {
		t.Fatal(err)
	}
	// An unknown relation type is left out (a domain not installed yet).
	if !slices.Equal(rt.ContextRelationTypeIDs, []uuid.UUID{rtEditeEn}) || rt.ContextLabel["fr"] != "Vu en" || string(rt.AttributesSchema) != `{}` {
		t.Errorf("created: %+v", rt)
	}
	if _, err := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: name}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("name taken: %v", err)
	}

	all, total, err := s.ListReviewTypes(ctx, model.Pagination{Page: 1, PerPage: 100})
	if err != nil || total != len(all) || !slices.ContainsFunc(all, func(r model.ReviewType) bool {
		return r.ID == rt.ID && slices.Equal(r.ContextRelationTypeIDs, []uuid.UUID{rtEditeEn})
	}) {
		t.Fatalf("list: %d of %d, %v", len(all), total, err)
	}
	// Pages follow the same order (by name, in the collation of the database).
	if page, n, err := s.ListReviewTypes(ctx, model.Pagination{Page: 2, PerPage: 1}); err != nil || n != total || len(page) != 1 || page[0].ID != all[1].ID {
		t.Errorf("page 2: %+v %d %v", page, n, err)
	}

	// Absent fields are kept; an empty label and an empty list clear them.
	renamed := unique("rt")
	schema := json.RawMessage(`{"type":"object","properties":{"story":{"type":"integer","minimum":0,"maximum":10}}}`)
	up, err := s.UpdateReviewType(ctx, rt.ID, model.ReviewTypeUpdate{Name: &renamed, AttributesSchema: schema})
	if err != nil || up.Name != renamed || up.ContextLabel["fr"] != "Vu en" || len(up.ContextRelationTypeIDs) != 1 {
		t.Errorf("rename, rest kept: %+v %v", up, err)
	}
	var stored map[string]any
	if err := json.Unmarshal(up.AttributesSchema, &stored); err != nil || stored["properties"] == nil {
		t.Errorf("schema replaced: %s %v", up.AttributesSchema, err)
	}
	up, err = s.UpdateReviewType(ctx, rt.ID, model.ReviewTypeUpdate{
		ContextLabel: &map[string]string{}, ContextRelationTypeIDs: &[]uuid.UUID{rtInclutEp, uuid.New()}})
	if err != nil || up.ContextLabel != nil || !slices.Equal(up.ContextRelationTypeIDs, []uuid.UUID{rtInclutEp}) {
		t.Errorf("label cleared, relations replaced: %+v %v", up, err)
	}
	up, err = s.UpdateReviewType(ctx, rt.ID, model.ReviewTypeUpdate{
		ContextLabel: &map[string]string{"en": "Seen on"}, ContextRelationTypeIDs: &[]uuid.UUID{}})
	if err != nil || up.ContextLabel["en"] != "Seen on" || len(up.ContextRelationTypeIDs) != 0 {
		t.Errorf("label set, relations cleared: %+v %v", up, err)
	}
	if _, err := s.UpdateReviewType(ctx, uuid.New(), model.ReviewTypeUpdate{Name: new(unique("rt"))}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown review type: %v", err)
	}
	other, err := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: unique("rt")})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateReviewType(ctx, other.ID, model.ReviewTypeUpdate{Name: &renamed}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("rename onto a taken name: %v", err)
	}

	// Delete: refused while an item type opens its reviews.
	it, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: unique("it"), AttributesSchema: json.RawMessage(`{"type":"object"}`), ReviewTypeID: &rt.ID})
	if err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteReviewType(ctx, rt.ID); !errors.Is(err, store.ErrConflict) {
		t.Errorf("type in use: %v", err)
	}
	if err := s.DeleteItemType(ctx, it.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteReviewType(ctx, rt.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteReviewType(ctx, rt.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("second delete: %v", err)
	}
	if _, err := s.GetReviewType(ctx, rt.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("read after delete: %v", err)
	}
}

func TestItemType_Errors(t *testing.T) {
	schema := json.RawMessage(`{"type":"object"}`)
	unknown := uuid.New()
	if _, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: unique("it"), AttributesSchema: schema, ReviewTypeID: &unknown}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown review type: %v", err)
	}
	if _, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: "Series", AttributesSchema: schema}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("name taken: %v", err)
	}
	// The schema is required by the database: an error, neither 404 nor 409.
	if _, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: unique("it")}); err == nil || errors.Is(err, store.ErrNotFound) || errors.Is(err, store.ErrConflict) {
		t.Errorf("no schema: %v", err)
	}

	rt, err := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: unique("rt")})
	if err != nil {
		t.Fatal(err)
	}
	order := 200 // after every type of the seed: GetStats lists them in this order
	it, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: unique("it"), AttributesSchema: schema, DisplayOrder: &order, ReviewTypeID: &rt.ID})
	if err != nil || it.DisplayOrder != 200 || it.ReviewTypeID == nil || *it.ReviewTypeID != rt.ID {
		t.Fatalf("create: %+v %v", it, err)
	}
	defer func() {
		_ = s.DeleteItemType(ctx, it.ID)
		_ = s.DeleteReviewType(ctx, rt.ID)
	}()

	if _, err := s.UpdateItemType(ctx, uuid.New(), model.ItemTypeUpdate{DisplayOrder: &order}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item type: %v", err)
	}
	if _, err := s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true, Value: &unknown}}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown review type: %v", err)
	}
	if _, err := s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{Name: new("Series")}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("rename onto a taken name: %v", err)
	}
	// Absent review type: kept; explicit null: the reviews close.
	desc := "sans avis"
	kept, err := s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{Description: &desc})
	if err != nil || kept.ReviewTypeID == nil || kept.Description == nil || *kept.Description != desc {
		t.Errorf("review type kept: %+v %v", kept, err)
	}
	closed, err := s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true}})
	if err != nil || closed.ReviewTypeID != nil || closed.DisplayOrder != 200 {
		t.Errorf("reviews closed: %+v %v", closed, err)
	}
	if _, err := s.GetItemType(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("get unknown: %v", err)
	}
	if err := s.DeleteItemType(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("delete unknown: %v", err)
	}
	if err := s.DeleteItemType(ctx, typeSerie); !errors.Is(err, store.ErrConflict) {
		t.Errorf("type with items: %v", err)
	}
}

func TestRelationType_Errors(t *testing.T) {
	if _, err := s.GetRelationType(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("get unknown: %v", err)
	}
	name := unique("rel")
	for _, in := range []model.RelationTypeCreate{
		{Name: name, SourceItemTypeIDs: []uuid.UUID{uuid.New()}, TargetItemTypeIDs: []uuid.UUID{typeEpisode}},
		{Name: name, SourceItemTypeIDs: []uuid.UUID{typeSerie}, TargetItemTypeIDs: []uuid.UUID{uuid.New()}},
	} {
		if _, err := s.CreateRelationType(ctx, in); !errors.Is(err, store.ErrNotFound) {
			t.Errorf("unknown item type in %+v: %v", in, err)
		}
	}
	// Both failures were rolled back: the name is free.
	rt, err := s.CreateRelationType(ctx, model.RelationTypeCreate{Name: name,
		SourceItemTypeIDs: []uuid.UUID{typeSerie}, TargetItemTypeIDs: []uuid.UUID{typeEpisode}})
	if err != nil || string(rt.AttributesSchema) != `{}` || len(rt.TargetItemTypes) != 1 || rt.TargetItemTypes[0].Name != "Episode" {
		t.Fatalf("create: %+v %v", rt, err)
	}
	defer func() { _ = s.DeleteRelationType(ctx, rt.ID) }()

	seed, err := s.GetRelationType(ctx, rtEditeEn)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateRelationType(ctx, rt.ID, model.RelationTypeUpdate{Name: &seed.Name}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("rename onto a taken name: %v", err)
	}
	if _, err := s.UpdateRelationType(ctx, uuid.New(), model.RelationTypeUpdate{Name: new(unique("rel"))}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown relation type: %v", err)
	}
	if _, err := s.UpdateRelationType(ctx, rt.ID, model.RelationTypeUpdate{TargetItemTypeIDs: []uuid.UUID{uuid.New()}}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown target item type: %v", err)
	}
	if got, _ := s.GetRelationType(ctx, rt.ID); len(got.TargetItemTypeIDs) != 1 || got.TargetItemTypeIDs[0] != typeEpisode {
		t.Errorf("a failed update keeps the targets: %v", got.TargetItemTypeIDs)
	}
	up, err := s.UpdateRelationType(ctx, rt.ID, model.RelationTypeUpdate{TargetItemTypeIDs: []uuid.UUID{typeSaison, typeEpisode}})
	if err != nil || len(up.TargetItemTypeIDs) != 2 || len(up.SourceItemTypeIDs) != 1 {
		t.Fatalf("targets replaced, sources kept: %+v %v", up, err)
	}

	byTarget, total, err := s.ListRelationTypes(ctx, model.Pagination{Page: 1, PerPage: 100}, &typeSerie, &typeSaison)
	if err != nil {
		t.Fatal(err)
	}
	if total != len(byTarget) || !slices.ContainsFunc(byTarget, func(r model.RelationType) bool { return r.ID == rt.ID }) {
		t.Errorf("list by source and target: %d %+v", total, byTarget)
	}
	for _, r := range byTarget {
		if !slices.Contains(r.SourceItemTypeIDs, typeSerie) || !slices.Contains(r.TargetItemTypeIDs, typeSaison) {
			t.Errorf("filter ignored: %+v", r)
		}
	}
	if err := s.DeleteRelationType(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("delete unknown: %v", err)
	}
}
