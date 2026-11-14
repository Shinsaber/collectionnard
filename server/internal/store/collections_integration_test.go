//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

var (
	watchingType = uuid.MustParse("d0000000-0000-0000-0000-000000000002")
	wishlistType = uuid.MustParse("d0000000-0000-0000-0000-000000000003")
)

// ownCollection creates a collection of collection type ct for owner.
func ownCollection(t *testing.T, owner uuid.UUID, ct uuid.UUID) *model.Collection {
	t.Helper()
	col, err := s.CreateCollection(ctx, owner, model.CollectionCreate{Name: unique("col"), CollectionTypeID: ct})
	if err != nil {
		t.Fatal(err)
	}
	return col
}

func TestCollection_Errors(t *testing.T) {
	owner := member(t, s, "col_owner", model.RoleUser)
	name := unique("col")
	if _, err := s.CreateCollection(ctx, owner.ID, model.CollectionCreate{Name: name, CollectionTypeID: uuid.New()}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown collection type: %v", err)
	}
	if _, err := s.CreateCollection(ctx, owner.ID, model.CollectionCreate{Name: name, CollectionTypeID: ownershipType, ItemTypeIDs: []uuid.UUID{uuid.New()}}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item type: %v", err)
	}
	// Both failures were rolled back: the name is free.
	col, err := s.CreateCollection(ctx, owner.ID, model.CollectionCreate{Name: name, CollectionTypeID: ownershipType})
	if err != nil || col.Visibility != "private" || col.ItemCount != 0 || col.CollectionType == nil || col.CollectionType.ID != ownershipType {
		t.Fatalf("create: %+v %v", col, err)
	}
	if _, err := s.CreateCollection(ctx, owner.ID, model.CollectionCreate{Name: name, CollectionTypeID: watchingType}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("name taken by the same owner: %v", err)
	}
	other := member(t, s, "col_other", model.RoleUser)
	if _, err := s.CreateCollection(ctx, other.ID, model.CollectionCreate{Name: name, CollectionTypeID: ownershipType}); err != nil {
		t.Errorf("same name, another owner: %v", err)
	}
	watched := ownCollection(t, owner.ID, watchingType)

	if _, err := s.GetCollection(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown collection: %v", err)
	}
	pg := model.Pagination{Page: 1, PerPage: 20}
	if all, total, err := s.ListCollections(ctx, owner.ID, pg, nil); err != nil || total != 2 || len(all) != 2 {
		t.Errorf("all of the owner: %d %v", total, err)
	}
	byType, total, err := s.ListCollections(ctx, owner.ID, pg, &watchingType)
	if err != nil || total != 1 || len(byType) != 1 || byType[0].ID != watched.ID {
		t.Errorf("by collection type: %d %+v %v", total, byType, err)
	}

	if _, err := s.UpdateCollection(ctx, watched.ID, model.CollectionUpdate{Name: &name}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("rename onto a taken name: %v", err)
	}
	if _, err := s.UpdateCollection(ctx, uuid.New(), model.CollectionUpdate{Name: new(unique("col"))}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown collection: %v", err)
	}
	// A visibility outside the list breaks a constraint: an error, neither 404 nor 409.
	if _, err := s.UpdateCollection(ctx, watched.ID, model.CollectionUpdate{Visibility: new("everyone")}); err == nil || errors.Is(err, store.ErrNotFound) || errors.Is(err, store.ErrConflict) {
		t.Errorf("unknown visibility: %v", err)
	}
	hidden := []string{"price"}
	up, err := s.UpdateCollection(ctx, col.ID, model.CollectionUpdate{Visibility: new("public"), HiddenFields: model.OptionalStrings{Set: true, Value: hidden}})
	if err != nil || up.Visibility != "public" || len(up.HiddenFields) != 1 || up.Name != name {
		t.Errorf("visibility and hidden fields: %+v %v", up, err)
	}
	if err := s.DeleteCollection(ctx, watched.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteCollection(ctx, watched.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("second delete: %v", err)
	}
	if _, err := s.GetCollectionStats(ctx, watched.ID, nil); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("stats of a deleted collection: %v", err)
	}
}

func TestLots_Edges(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	owner := member(t, s, "lot_owner", model.RoleUser)
	col, other := ownCollection(t, owner.ID, ownershipType), ownCollection(t, owner.ID, watchingType)

	if _, err := s.AddCollectionItem(ctx, uuid.New(), model.CollectionItemAdd{ItemID: c.a.ID}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown collection: %v", err)
	}
	if _, err := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: uuid.New()}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item: %v", err)
	}
	big, small := 60000, 50000
	lot, err := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: c.b.ID, Quantity: &big,
		Attributes: json.RawMessage(`{"condition":"good"}`)})
	if err != nil || lot.Quantity != big {
		t.Fatalf("lot: %+v %v", lot, err)
	}
	// Split without attributes: the new lot copies those of the lot.
	split, err := s.SplitCollectionLot(ctx, col.ID, lot.ID, 10, nil)
	if err != nil || split.Quantity != 10 || string(split.Attributes) != `{"condition": "good"}` {
		t.Fatalf("split: %+v %v", split, err)
	}
	if _, err := s.SplitCollectionLot(ctx, other.ID, lot.ID, 1, nil); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("split from another collection: %v", err)
	}
	if _, err := s.MergeCollectionLots(ctx, col.ID, split.ID, uuid.New(), nil); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("merge into an unknown lot: %v", err)
	}
	second, err := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: c.b.ID, Quantity: &small})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.MergeCollectionLots(ctx, col.ID, second.ID, lot.ID, nil); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("merge beyond the maximum quantity: %v", err)
	}
	if got, _ := s.GetCollectionLot(ctx, col.ID, second.ID); got == nil || got.Quantity != small {
		t.Errorf("a refused merge keeps both lots: %+v", got)
	}

	// The badge of the relations: an item related to b, b being in two collections of the owner.
	if _, err := s.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: c.relationType, SourceItemID: c.a.ID, TargetItemID: c.b.ID}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddCollectionItem(ctx, other.ID, model.CollectionItemAdd{ItemID: c.b.ID}); err != nil {
		t.Fatal(err)
	}
	related, err := s.ListRelatedItemCollections(ctx, owner.ID, c.a.ID)
	if err != nil || len(related) != 1 || related[0].ItemID != c.b.ID || len(related[0].Collections) != 4 { // three lots in col, one in other
		t.Errorf("related: %+v %v", related, err)
	}
	if err := s.DeleteCollection(ctx, col.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteCollection(ctx, other.ID); err != nil {
		t.Fatal(err)
	}
}

func TestLoans_ReadAndErrors(t *testing.T) {
	owner := member(t, s, "ln_owner", model.RoleUser)
	col := ownCollection(t, owner.ID, ownershipType)
	two := 2
	lot, err := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: itemDVD, Quantity: &two})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreateLoan(ctx, uuid.New(), model.LoanInput{Quantity: 1, BorrowerName: "Odile"}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown lot: %v", err)
	}
	first, err := s.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: 2, BorrowerName: "Odile", LentAt: "2001-01-01", Note: "à rendre"})
	if err != nil {
		t.Fatal(err)
	}
	got, err := s.GetLoan(ctx, first.ID)
	if err != nil || got.BorrowerName != "Odile" || got.Borrower != nil || got.OwnerID != owner.ID || got.Owner == nil ||
		got.Owner.Username != owner.Username || got.CollectionID != col.ID || got.CollectionName != col.Name ||
		got.Item == nil || got.Item.ID != itemDVD || got.Item.ItemType == nil || got.LentAt != "2001-01-01" || got.Note != "à rendre" {
		t.Errorf("read back: %+v %v", got, err)
	}
	if _, err := s.GetLoan(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown loan: %v", err)
	}
	if _, err := s.UpdateLoan(ctx, uuid.New(), model.LoanInput{Quantity: 1, LentAt: "2001-01-01"}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("update an unknown loan: %v", err)
	}
	// Returned, then the copies lent again: reopening the first loan would exceed the lot.
	back := "2001-02-01"
	if _, err := s.UpdateLoan(ctx, first.ID, model.LoanInput{Quantity: 2, LentAt: "2001-01-01", ReturnedAt: &back}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: 1, BorrowerName: "Paul"}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateLoan(ctx, first.ID, model.LoanInput{Quantity: 2, LentAt: "2001-01-01"}); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("reopen beyond the lot: %v", err)
	}
	if list, total, err := s.ListLoans(ctx, owner.ID, "", model.Pagination{Page: 1, PerPage: 20}); err != nil || total != 2 || len(list) != 2 {
		t.Errorf("all the loans: %d %v", total, err)
	}
	if active, err := s.ActiveLoans(ctx, nil); err != nil || active == nil || len(active) != 0 {
		t.Errorf("no lot: %v %v", active, err)
	}
	if err := s.DeleteLoan(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("delete an unknown loan: %v", err)
	}
	// A due date before the loan breaks a constraint: an error, not an invalid quantity.
	early := "2000-01-01"
	if _, err := s.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: 1, BorrowerName: "Zoé", LentAt: "2001-01-01", DueAt: &early}); err == nil || errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("due before lent: %v", err)
	}
}

func TestGifts_Edges(t *testing.T) {
	owner, giver := member(t, s, "gf_owner", model.RoleUser), member(t, s, "gf_giver", model.RoleUser)
	wishes, owned := ownCollection(t, owner.ID, wishlistType), ownCollection(t, owner.ID, ownershipType)
	later := time.Now().AddDate(0, 0, 30).Format("2006-01-02")
	if _, err := s.CreateReservation(ctx, uuid.New(), giver.ID, 1, later, ""); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown lot: %v", err)
	}
	if byLot, err := s.LotReservations(ctx, nil); err != nil || byLot == nil || len(byLot) != 0 {
		t.Errorf("no lot: %v %v", byLot, err)
	}
	if byLot, err := s.GivenGifts(ctx, nil); err != nil || byLot == nil || len(byLot) != 0 {
		t.Errorf("no lot: %v %v", byLot, err)
	}
	if _, err := s.ReceiveGift(ctx, uuid.New(), nil, nil); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown gift: %v", err)
	}

	// The whole lot is given: confirming it removes the lot; the copies move, attributes default to {}.
	two := 2
	lot, err := s.AddCollectionItem(ctx, wishes.ID, model.CollectionItemAdd{ItemID: itemDVD, Quantity: &two})
	if err != nil {
		t.Fatal(err)
	}
	r, err := s.CreateReservation(ctx, lot.ID, giver.ID, 2, later, "")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.ReceiveGift(ctx, r.ID, &owned.ID, nil); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("not handed over yet: %v", err)
	}
	if _, err := s.HandOverReservation(ctx, r.ID); err != nil {
		t.Fatal(err)
	}
	got, err := s.ReceiveGift(ctx, r.ID, &owned.ID, nil)
	if err != nil || got.Status != model.GiftReceived || !got.LeftList {
		t.Fatalf("receive: %+v %v", got, err)
	}
	if _, err := s.GetCollectionLot(ctx, wishes.ID, lot.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("the lot left the list: %v", err)
	}
	moved, _, err := s.ListCollectionItems(ctx, owned.ID, model.Pagination{Page: 1, PerPage: 20}, store.CollectionItemFilters{})
	if err != nil || len(moved) != 1 || moved[0].Quantity != 2 || string(moved[0].Attributes) != `{}` {
		t.Errorf("moved: %+v %v", moved, err)
	}
	received, total, err := s.ListReceivedGifts(ctx, owner.ID, model.GiftReceived, model.Pagination{Page: 1, PerPage: 20})
	if err != nil || total != 1 || received[0].ID != r.ID {
		t.Errorf("received: %d %+v %v", total, received, err)
	}
}

func TestShareLinks_Edges(t *testing.T) {
	owner := member(t, s, "sh_owner", model.RoleUser)
	col := ownCollection(t, owner.ID, ownershipType)
	if _, err := s.CreateShareLink(ctx, uuid.New(), unique("hash")); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown collection: %v", err)
	}
	if links, err := s.ListShareLinks(ctx, col.ID); err != nil || links == nil || len(links) != 0 {
		t.Errorf("no link yet: %v %v", links, err)
	}
	hash := unique("hash")
	l, err := s.CreateShareLink(ctx, col.ID, hash)
	if err != nil || l.CollectionID != col.ID {
		t.Fatalf("create: %+v %v", l, err)
	}
	if id, err := s.GetSharedCollectionID(ctx, hash); err != nil || id != col.ID {
		t.Errorf("shared collection: %s %v", id, err)
	}
	// The same token twice breaks the uniqueness of the hash: an error, not an unknown collection.
	if _, err := s.CreateShareLink(ctx, col.ID, hash); err == nil || errors.Is(err, store.ErrNotFound) {
		t.Errorf("same hash twice: %v", err)
	}
}
