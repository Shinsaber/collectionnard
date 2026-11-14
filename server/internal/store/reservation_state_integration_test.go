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

// wishLot creates a wish list of a new member with a lot of quantity copies,
// and a member who gives. (This file is named to run after integration_test.go,
// whose TestStatsAndTags counts the collections of the seed: the tests of this
// package still depend on their order, see lot E of the audit fixes.)
func wishLot(t *testing.T, prefix string, quantity int) (lot *model.CollectionItem, giver *model.User) {
	t.Helper()
	owner, err := s.CreateUser(ctx, prefix+"_owner", prefix+"_owner@example.org", "x", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	giver, err = s.CreateUser(ctx, prefix+"_giver", prefix+"_giver@example.org", "x", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	wishlist := uuid.MustParse("d0000000-0000-0000-0000-000000000003")
	col, err := s.CreateCollection(ctx, owner.ID, model.CollectionCreate{Name: "Envies de " + prefix, CollectionTypeID: wishlist})
	if err != nil {
		t.Fatal(err)
	}
	lot, err = s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: itemDVD, Attributes: json.RawMessage(`{}`), Quantity: &quantity})
	if err != nil {
		t.Fatal(err)
	}
	return lot, giver
}

// The state of a reservation is checked by the statement that writes it, not
// by an earlier read of the handler: a gift handed over is no longer edited,
// a gift received is kept on both sides (P7-4c).
// Audit Q-017
func TestReservations_StateGuardedInSQL(t *testing.T) {
	lot, giver := wishLot(t, "gstate", 3)
	later := time.Now().AddDate(0, 0, 30).Format("2006-01-02")
	edit := model.ReservationUpdate{Quantity: 1, ExpiresAt: later}

	r, err := s.CreateReservation(ctx, lot.ID, giver.ID, 1, later, "")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateReservation(ctx, r.ID, edit); err != nil {
		t.Fatalf("réservée : %v", err)
	}
	if _, err := s.HandOverReservation(ctx, r.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateReservation(ctx, r.ID, edit); !errors.Is(err, store.ErrConflict) {
		t.Errorf("modifier une réservation remise : %v", err)
	}
	if _, err := s.ReceiveGift(ctx, r.ID, nil, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateReservation(ctx, r.ID, edit); !errors.Is(err, store.ErrConflict) {
		t.Errorf("modifier un cadeau reçu : %v", err)
	}
	if err := s.DeleteReservation(ctx, r.ID); !errors.Is(err, store.ErrConflict) {
		t.Errorf("supprimer un cadeau reçu : %v", err)
	}
	if got, err := s.GetReservation(ctx, r.ID); err != nil || got.Status != model.GiftReceived {
		t.Errorf("le cadeau reçu est gardé : %+v %v", got, err)
	}
	if err := s.DeleteReservation(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("réservation inconnue : %v", err)
	}
	if _, err := s.UpdateReservation(ctx, uuid.New(), edit); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("réservation inconnue : %v", err)
	}
	// Une réservation ou une remise s'annulent toujours.
	r2, _ := s.CreateReservation(ctx, lot.ID, giver.ID, 1, later, "")
	if _, err := s.HandOverReservation(ctx, r2.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteReservation(ctx, r2.ID); err != nil {
		t.Errorf("reprendre une remise non confirmée : %v", err)
	}
}

// The owner confirms a gift while the giver edits it: both lock the lot, then
// the reservation, so that neither waits for the other for ever; the edit
// loses (the gift is handed over) and nothing else goes wrong.
// Audit Q-017
func TestReservations_ConcurrentReceiveAndUpdate(t *testing.T) {
	lot, giver := wishLot(t, "gconc", 100)
	later := time.Now().AddDate(0, 0, 30).Format("2006-01-02")
	for i := range 20 {
		r, err := s.CreateReservation(ctx, lot.ID, giver.ID, 1, later, "")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := s.HandOverReservation(ctx, r.ID); err != nil {
			t.Fatal(err)
		}
		var wg sync.WaitGroup
		var received, edited error
		start := make(chan struct{})
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-start
			_, received = s.ReceiveGift(ctx, r.ID, nil, nil)
		}()
		go func() {
			defer wg.Done()
			<-start
			_, edited = s.UpdateReservation(ctx, r.ID, model.ReservationUpdate{Quantity: 2, ExpiresAt: later})
		}()
		close(start)
		wg.Wait()
		if received != nil {
			t.Fatalf("tour %d : réception : %v", i, received)
		}
		if !errors.Is(edited, store.ErrConflict) {
			t.Fatalf("tour %d : modification d'un cadeau remis : %v", i, edited)
		}
	}
	if got, err := s.GetCollectionLot(ctx, lot.CollectionID, lot.ID); err != nil || got.Quantity != 80 {
		t.Errorf("vingt cadeaux d'un exemplaire reçus : %+v %v", got, err)
	}
}
