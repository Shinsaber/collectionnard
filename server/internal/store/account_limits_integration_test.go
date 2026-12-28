//go:build integration

package store_test

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// A collection of several thousand lots, most of the same item, is imported over itself: each entry finds its lot, by
// its id or, in an older file, by its item, without going through the whole collection. Audit S-034
func TestImportCollection_ManyLots(t *testing.T) {
	const lots = 3000
	u := member(t, s, "imp_many", model.RoleUser)
	file := &model.CollectionExport{Format: model.CollectionFormat, Version: model.ExportVersion,
		Collection: model.CollectionExportHeader{ID: uuid.New(), Name: unique("many"), CollectionType: model.ExportMetaType{ID: ownershipType}}}
	for range lots {
		file.Items = append(file.Items, model.CollectionExportItem{ID: uuid.New(), ItemID: itemDVD, Quantity: 1})
	}
	rep, err := s.ImportCollection(ctx, u.ID, file, false)
	if err != nil || !rep.Applied || counts(rep, model.EntityItems).Created != lots {
		t.Fatalf("first import: %v %+v", err, rep)
	}
	slices.Reverse(file.Items)
	file.Items[0].Quantity = 2
	rep, err = s.ImportCollection(ctx, u.ID, file, false)
	if c := counts(rep, model.EntityItems); err != nil || c.Updated != 1 || c.Unchanged != lots-1 || c.Created+c.Removed != 0 {
		t.Errorf("same lots, by id: %v %+v", err, c)
	}
	// Without ids, after one that has its own: the lot it took is not given twice.
	for i := range file.Items[1:] {
		file.Items[i+1].ID = uuid.Nil
	}
	rep, err = s.ImportCollection(ctx, u.ID, file, true)
	if c := counts(rep, model.EntityItems); err != nil || c.Unchanged != lots || c.Created+c.Removed+c.Updated != 0 {
		t.Errorf("same lots, by item: %v %+v", err, c)
	}
}

// Audit S-032
func TestImportCollection_AttributesTooLarge(t *testing.T) {
	u := member(t, s, "imp_big", model.RoleUser)
	big := json.RawMessage(`{"unknown":"` + strings.Repeat("x", model.MaxLotAttributes) + `"}`)
	file := &model.CollectionExport{Format: model.CollectionFormat, Version: model.ExportVersion,
		Collection: model.CollectionExportHeader{ID: uuid.New(), Name: unique("big"), CollectionType: model.ExportMetaType{ID: ownershipType}},
		Items:      []model.CollectionExportItem{{ItemID: itemDVD, Quantity: 1, Attributes: big}}}
	rep, err := s.ImportCollection(ctx, u.ID, file, false)
	if err != nil || rep.Applied || len(rep.Errors) != 1 || !strings.Contains(rep.Errors[0].Message, "bytes at most") {
		t.Errorf("%v %+v", err, rep)
	}
}

// What PostgreSQL refuses of a text is told apart from a failure of the server. Audit Q-043
func TestUnstorableText(t *testing.T) {
	u := member(t, s, "nul", model.RoleUser)
	_, long := s.CreateCollection(ctx, u.ID, model.CollectionCreate{Name: strings.Repeat("x", 300), CollectionTypeID: ownershipType})
	_, nul := s.CreateCollection(ctx, u.ID, model.CollectionCreate{Name: "a\x00b", CollectionTypeID: ownershipType})
	col, err := s.CreateCollection(ctx, u.ID, model.CollectionCreate{Name: unique("nul"), CollectionTypeID: ownershipType})
	if err != nil {
		t.Fatal(err)
	}
	_, attr := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: itemDVD, Attributes: json.RawMessage(`{"notes":"a\u0000b"}`)})
	for name, err := range map[string]error{"name of 300 characters": long, "NUL in a name": nul, "NUL in an attribute": attr} {
		if err == nil || store.UnstorableText(err) == "" {
			t.Errorf("%s: %v", name, err)
		}
	}
	if store.UnstorableText(store.ErrNotFound) != "" {
		t.Error("another error is not one of the text")
	}
}
