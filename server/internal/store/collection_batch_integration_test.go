//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// batchLots adds the two items of c, and b again, to a new collection of owner.
func batchLots(t *testing.T, owner uuid.UUID, ct uuid.UUID, c ownCatalog) (*model.Collection, []uuid.UUID) {
	t.Helper()
	col := ownCollection(t, owner, ct)
	t.Cleanup(func() { _ = s.DeleteCollection(ctx, col.ID) })
	for _, ids := range [][]uuid.UUID{{c.a.ID, c.b.ID}, {c.b.ID}} {
		if _, err := s.AddCollectionItems(ctx, col.ID, model.CollectionItemsAdd{ItemIDs: ids}, nil); err != nil {
			t.Fatal(err)
		}
	}
	return col, lotIDs(lotsOf(t, col.ID))
}

func lotsOf(t *testing.T, collectionID uuid.UUID) []model.CollectionItem {
	t.Helper()
	lots, _, err := s.ListCollectionItems(ctx, collectionID, model.Pagination{Page: 1, PerPage: 100}, store.CollectionItemFilters{})
	if err != nil {
		t.Fatal(err)
	}
	return lots
}

func lotIDs(lots []model.CollectionItem) []uuid.UUID {
	ids := make([]uuid.UUID, len(lots))
	for i, l := range lots {
		ids[i] = l.ID
	}
	return ids
}

func anyAttributes(json.RawMessage) error { return nil }

func TestBatch_Add(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	owner := member(t, s, "bat_add", model.RoleUser)
	col := ownCollection(t, owner.ID, ownershipType)
	t.Cleanup(func() { _ = s.DeleteCollection(ctx, col.ID) })

	// All or nothing: neither an unknown item nor a type refused leaves anything behind.
	if _, err := s.AddCollectionItems(ctx, col.ID, model.CollectionItemsAdd{ItemIDs: []uuid.UUID{c.a.ID, uuid.New()}}, nil); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item: %v", err)
	}
	if _, err := s.AddCollectionItems(ctx, col.ID, model.CollectionItemsAdd{ItemIDs: []uuid.UUID{c.a.ID, itemDVD}}, []uuid.UUID{c.itemType}); !errors.Is(err, store.ErrItemTypeNotAllowed) {
		t.Errorf("type refused: %v", err)
	}
	if _, err := s.AddCollectionItems(ctx, uuid.New(), model.CollectionItemsAdd{ItemIDs: []uuid.UUID{c.a.ID}}, nil); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown collection: %v", err)
	}
	if lots := lotsOf(t, col.ID); len(lots) != 0 {
		t.Fatalf("refused additions left %d lots", len(lots))
	}

	two := 2
	ids := []uuid.UUID{c.b.ID, c.a.ID}
	n, err := s.AddCollectionItems(ctx, col.ID, model.CollectionItemsAdd{ItemIDs: ids, Quantity: &two,
		Attributes: json.RawMessage(`{"condition":"good"}`)}, []uuid.UUID{c.itemType})
	if err != nil || n != 2 {
		t.Fatalf("add: %d %v", n, err)
	}
	lots := lotsOf(t, col.ID)
	for i, l := range lots { // the latest first: in the order of the list
		if l.ItemID != ids[i] || l.Quantity != 2 || string(l.Attributes) != `{"condition": "good"}` {
			t.Errorf("lot %d: %+v", i, l)
		}
	}
	// Again: new lots, never more copies in the lots already there.
	if n, err := s.AddCollectionItems(ctx, col.ID, model.CollectionItemsAdd{ItemIDs: ids[:1]}, nil); err != nil || n != 1 || len(lotsOf(t, col.ID)) != 3 {
		t.Errorf("item already there: %d %v", n, err)
	}

	stranger := member(t, s, "bat_other", model.RoleUser)
	if owned, err := s.ListItemsCollections(ctx, owner.ID, []uuid.UUID{c.a.ID, c.b.ID, uuid.New()}); err != nil || len(owned) != 2 ||
		len(owned[0].Collections)+len(owned[1].Collections) != 3 {
		t.Errorf("owned: %+v %v", owned, err)
	}
	if owned, err := s.ListItemsCollections(ctx, stranger.ID, ids); err != nil || owned == nil || len(owned) != 0 {
		t.Errorf("another member sees nothing of it: %+v %v", owned, err)
	}
}

func TestBatch_Update(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	owner := member(t, s, "bat_upd", model.RoleUser)
	col, lots := batchLots(t, owner.ID, ownershipType, c)
	if _, err := s.UpdateCollectionItem(ctx, col.ID, lots[0], model.CollectionItemUpdate{Attributes: json.RawMessage(`{"condition":"new","purchase_price":3}`)}); err != nil {
		t.Fatal(err)
	}
	refused := errors.New("refused")
	in := model.CollectionLotsUpdate{LotIDs: lots[:2], Attributes: json.RawMessage(`{"condition":"good"}`)}
	calls := 0
	if _, err := s.UpdateCollectionLots(ctx, col.ID, in, func(json.RawMessage) error {
		if calls++; calls == 2 {
			return refused
		}
		return nil
	}); !errors.Is(err, refused) {
		t.Errorf("the check decides: %v", err)
	}
	if l, _ := s.GetCollectionLot(ctx, col.ID, lots[0]); string(l.Attributes) != `{"condition": "new", "purchase_price": 3}` {
		t.Errorf("a refused update changes nothing: %s", l.Attributes)
	}
	if n, err := s.UpdateCollectionLots(ctx, col.ID, in, anyAttributes); err != nil || n != 2 {
		t.Fatalf("update: %d %v", n, err)
	}
	for i, want := range []string{`{"condition": "good", "purchase_price": 3}`, `{"condition": "good"}`, `{}`} {
		if l, _ := s.GetCollectionLot(ctx, col.ID, lots[i]); string(l.Attributes) != want {
			t.Errorf("lot %d: %s, want %s", i, l.Attributes, want)
		}
	}
	in.LotIDs = append(in.LotIDs, uuid.New())
	if _, err := s.UpdateCollectionLots(ctx, col.ID, in, anyAttributes); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown lot: %v", err)
	}
	other := ownCollection(t, owner.ID, ownershipType)
	if _, err := s.UpdateCollectionLots(ctx, other.ID, model.CollectionLotsUpdate{LotIDs: lots, Attributes: in.Attributes}, anyAttributes); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("lots of another collection: %v", err)
	}
}

func TestBatch_RemoveKeepsLentLots(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	owner := member(t, s, "bat_rem", model.RoleUser)
	col, lots := batchLots(t, owner.ID, ownershipType, c)
	loan, err := s.CreateLoan(ctx, lots[2], model.LoanInput{Quantity: 1, BorrowerName: "Odile", LentAt: "2001-01-01"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.RemoveCollectionLots(ctx, col.ID, lots); !errors.Is(err, store.ErrLotLent) {
		t.Errorf("a lent lot: %v", err)
	}
	if left := lotsOf(t, col.ID); len(left) != 3 {
		t.Fatalf("all or nothing: %d lots left", len(left))
	}
	if n, err := s.RemoveCollectionLots(ctx, col.ID, lots[:1]); err != nil || n != 1 {
		t.Errorf("remove one: %d %v", n, err)
	}
	if _, err := s.RemoveCollectionLots(ctx, col.ID, lots); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("a lot already gone: %v", err)
	}
	// Returned, the lot goes with the others.
	back := "2001-02-01"
	if _, err := s.UpdateLoan(ctx, loan.ID, model.LoanInput{Quantity: 1, LentAt: "2001-01-01", ReturnedAt: &back}); err != nil {
		t.Fatal(err)
	}
	if n, err := s.RemoveCollectionLots(ctx, col.ID, lots[1:]); err != nil || n != 2 {
		t.Errorf("remove the rest: %d %v", n, err)
	}
}

func TestBatch_Move(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	owner := member(t, s, "bat_mov", model.RoleUser)
	from, lots := batchLots(t, owner.ID, ownershipType, c)
	same, watched := ownCollection(t, owner.ID, ownershipType), ownCollection(t, owner.ID, watchingType)
	if _, err := s.UpdateCollectionLots(ctx, from.ID, model.CollectionLotsUpdate{LotIDs: lots, Attributes: json.RawMessage(`{"condition":"good"}`)}, anyAttributes); err != nil {
		t.Fatal(err)
	}
	loan, err := s.CreateLoan(ctx, lots[0], model.LoanInput{Quantity: 1, BorrowerName: "Odile", LentAt: "2001-01-01"})
	if err != nil {
		t.Fatal(err)
	}
	for name, to := range map[string]struct {
		dest store.LotDestination
		want error
	}{
		"no loans there":     {store.LotDestination{CollectionID: watched.ID}, store.ErrLotLent},
		"type refused":       {store.LotDestination{CollectionID: same.ID, Lendable: true, Accepted: []uuid.UUID{uuid.New()}}, store.ErrItemTypeNotAllowed},
		"unknown collection": {store.LotDestination{CollectionID: uuid.New(), Lendable: true}, store.ErrNotFound},
	} {
		if _, err := s.MoveCollectionLots(ctx, from.ID, lots, to.dest); !errors.Is(err, to.want) {
			t.Errorf("%s: %v, want %v", name, err, to.want)
		}
	}
	before, _ := s.GetCollectionLot(ctx, from.ID, lots[0])

	// Same collection type: two lots of the same item stay two, attributes, date and loan kept.
	if n, err := s.MoveCollectionLots(ctx, from.ID, lots, store.LotDestination{CollectionID: same.ID, Lendable: true, Accepted: []uuid.UUID{c.itemType}}); err != nil || n != 3 {
		t.Fatalf("move: %d %v", n, err)
	}
	moved, err := s.GetCollectionLot(ctx, same.ID, lots[0])
	if err != nil || string(moved.Attributes) != `{"condition": "good"}` || !moved.CreatedAt.Equal(before.CreatedAt) {
		t.Errorf("moved: %+v %v", moved, err)
	}
	if l, err := s.GetLoan(ctx, loan.ID); err != nil || l.CollectionID != same.ID {
		t.Errorf("the loan follows its lot: %+v %v", l, err)
	}
	if len(lotsOf(t, from.ID)) != 0 {
		t.Error("lots left behind")
	}
	// Another type: the attributes are replaced.
	if n, err := s.MoveCollectionLots(ctx, same.ID, lots[1:], store.LotDestination{CollectionID: watched.ID, Attributes: json.RawMessage(`{"progress":"done"}`)}); err != nil || n != 2 {
		t.Fatalf("move to another type: %d %v", n, err)
	}
	if l, _ := s.GetCollectionLot(ctx, watched.ID, lots[1]); l == nil || string(l.Attributes) != `{"progress": "done"}` {
		t.Errorf("attributes replaced: %+v", l)
	}
}

// Bought: the lots leave the wish list. Their givers are told as for a removal, the owner of nothing.
func TestBatch_MoveOutOfAWishList(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	owner, giver := member(t, s, "bat_wish", model.RoleUser), member(t, s, "bat_giver", model.RoleUser)
	wishes, lots := batchLots(t, owner.ID, wishlistType, c)
	others, owned := ownCollection(t, owner.ID, wishlistType), ownCollection(t, owner.ID, ownershipType)
	later := time.Now().AddDate(0, 0, 30).Format("2006-01-02")
	secret, err := s.CreateReservation(ctx, lots[0], giver.ID, 1, later, "")
	if err != nil {
		t.Fatal(err)
	}
	given, err := s.CreateReservation(ctx, lots[1], giver.ID, 1, later, "")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.HandOverReservation(ctx, given.ID); err != nil {
		t.Fatal(err)
	}

	if _, err := s.MoveCollectionLots(ctx, wishes.ID, lots, store.LotDestination{CollectionID: others.ID, Reservable: true}); err != nil {
		t.Fatal(err)
	}
	if r, err := s.GetReservation(ctx, secret.ID); err != nil || r.LeftList || r.Status != model.GiftReserved {
		t.Errorf("another wish list keeps the reservation: %+v %v", r, err)
	}
	if _, err := s.MoveCollectionLots(ctx, others.ID, lots, store.LotDestination{CollectionID: owned.ID, Lendable: true, Attributes: json.RawMessage(`{}`)}); err != nil {
		t.Fatal(err)
	}
	if r, err := s.GetReservation(ctx, secret.ID); err != nil || !r.LeftList || r.Status != model.GiftReserved {
		t.Errorf("reserved: the lot left the list: %+v %v", r, err)
	}
	if r, err := s.GetReservation(ctx, given.ID); err != nil || r.Status != model.GiftReceived || r.ReceivedAt == nil {
		t.Errorf("handed over: received: %+v %v", r, err)
	}
}

// Two removals and a loan at the same time: locks in id order, never a deadlock, and a lent lot never disappears.
func TestBatch_Concurrent(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	owner := member(t, s, "bat_conc", model.RoleUser)
	for i := range 15 {
		col, lots := batchLots(t, owner.ID, ownershipType, c)
		reversed := []uuid.UUID{lots[2], lots[1], lots[0]}
		var wg sync.WaitGroup
		var removed, removedToo, lent error
		start := make(chan struct{})
		wg.Go(func() { <-start; _, removed = s.RemoveCollectionLots(ctx, col.ID, lots) })
		wg.Go(func() { <-start; _, removedToo = s.RemoveCollectionLots(ctx, col.ID, reversed) })
		wg.Go(func() {
			<-start
			_, lent = s.CreateLoan(ctx, lots[1], model.LoanInput{Quantity: 1, BorrowerName: "Odile", LentAt: "2001-01-01"})
		})
		close(start)
		wg.Wait()
		left := len(lotsOf(t, col.ID))
		switch {
		case lent == nil:
			if !errors.Is(removed, store.ErrLotLent) || !errors.Is(removedToo, store.ErrLotLent) || left != 3 {
				t.Fatalf("round %d, lent: %v / %v, %d lots left", i, removed, removedToo, left)
			}
		case !errors.Is(lent, store.ErrNotFound) || left != 0 || (removed == nil) == (removedToo == nil):
			t.Fatalf("round %d, removed: %v / %v, loan %v, %d lots left", i, removed, removedToo, lent, left)
		}
	}
}
