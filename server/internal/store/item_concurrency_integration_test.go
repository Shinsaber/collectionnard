//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Audit Q-051: two writes naming the same tags in opposite orders waited for each other, and PostgreSQL gave up on one.
func TestItemTags_OppositeOrders(t *testing.T) {
	c := newMergeCatalog(t, s)
	for round := range 5 {
		names := make([]string, 30)
		for i := range names {
			names[i] = fmt.Sprintf("%s %d-%02d", c.itemType, round, i)
		}
		reversed := slices.Clone(names)
		slices.Reverse(reversed)
		for _, pass := range []string{"new", "known"} {
			errs := make([]error, 2)
			var wg sync.WaitGroup
			for i, tags := range [][]string{names, reversed} {
				wg.Go(func() {
					_, errs[i] = s.UpdateItem(ctx, []uuid.UUID{c.kept, c.retired}[i], model.ItemUpdate{Tags: &tags})
				})
			}
			wg.Wait()
			if errs[0] != nil || errs[1] != nil {
				t.Fatalf("%s tags: %v", pass, errs)
			}
		}
		if it, err := s.GetItem(ctx, c.retired); err != nil || len(it.Tags) != len(names) {
			t.Fatalf("tags: %v %+v", err, it)
		}
	}
	if _, err := s.UpdateItem(ctx, uuid.New(), model.ItemUpdate{Tags: &[]string{"x"}}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("tags of an unknown item: %v", err)
	}
}

// Audit Q-051: a lot added while its item is being deleted: the deletion had read the lots before, and answered 500.
func TestDeleteItem_LotBeingAdded(t *testing.T) {
	c := newMergeCatalog(t, s)
	owner := member(t, s, "delete_race", model.RoleUser)
	col := ownCollection(t, owner.ID, ownershipType)
	conn, watch := schemaConn(t), schemaConn(t)
	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `INSERT INTO collection_items (collection_id, item_id) VALUES ($1, $2)`, col.ID, c.kept); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- s.DeleteItem(ctx, c.kept) }()
	for deadline := time.Now().Add(5 * time.Second); count(t, watch, `SELECT count(*) FROM pg_stat_activity
			WHERE datname = current_database() AND wait_event_type = 'Lock'`) == 0; time.Sleep(5 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("the deletion does not wait for the lot")
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Errorf("deletion: %v", err)
	}
	if n := count(t, watch, `SELECT count(*) FROM collection_items WHERE item_id = $1`, c.kept); n != 0 {
		t.Errorf("%d lots of a deleted item", n)
	}
	if err := s.DeleteItem(ctx, c.kept); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("deleted twice: %v", err)
	}
	if _, err := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: c.kept, Attributes: json.RawMessage(`{}`)}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("lot of a deleted item: %v", err)
	}
}
