//go:build integration

package store_test

import (
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/dbmigrate"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// A request received is what a member blocks its sender from when the
// sender's profile is not visible to them: only the addressee reads it, and
// only while it is pending.
// Audit S-011
func TestGetFriendRequest(t *testing.T) {
	a, _ := s.CreateUser(ctx, "gfr_a", "gfr_a@example.org", "x", model.RoleUser)
	b, _ := s.CreateUser(ctx, "gfr_b", "gfr_b@example.org", "x", model.RoleUser)
	req, err := s.RequestFriend(ctx, a.ID, b.ID)
	if err != nil {
		t.Fatal(err)
	}
	got, err := s.GetFriendRequest(ctx, b.ID, req.ID)
	if err != nil || got.ID != req.ID || !got.Incoming || got.OtherID != a.ID || got.OtherProfile != "private" {
		t.Fatalf("reçue par b : %+v %v", got, err)
	}
	if _, err := s.GetFriendRequest(ctx, a.ID, req.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("une demande envoyée n'est pas une demande reçue : %v", err)
	}
	if _, err := s.GetFriendRequest(ctx, b.ID, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("demande inconnue : %v", err)
	}
	// Bloquer depuis la demande la supprime, comme toute demande entre les deux membres.
	if _, err := s.BlockUser(ctx, b.ID, got.OtherID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetFriendRequest(ctx, b.ID, req.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("demande d'un membre bloqué : %v", err)
	}
	// Une amitié acceptée n'est plus une demande.
	c, _ := s.CreateUser(ctx, "gfr_c", "gfr_c@example.org", "x", model.RoleUser)
	req, _ = s.RequestFriend(ctx, a.ID, c.ID)
	if _, err := s.AcceptFriendRequest(ctx, c.ID, req.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetFriendRequest(ctx, c.ID, req.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("amitié acceptée : %v", err)
	}
}

// Migration 028 removes the blocks made from a content that did not name its
// author (they acted on what the author signed) and keeps the blocks by name;
// turning them into blocks by name would have named the author.
// Audit S-008
func TestMigration028_DropsAnonymousBlocks(t *testing.T) {
	dbURL := createDatabase(t, "colec_test_migration_028", "")
	// An instance deployed before the lot: migrations up to 027.
	if err := dbmigrate.Migrate(ctx, dbURL, migrationsBefore(t, "028")); err != nil {
		t.Fatal(err)
	}
	conn, err := pgx.Connect(ctx, dbURL)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()
	member := func(username string) (id uuid.UUID) {
		t.Helper()
		if err := conn.QueryRow(ctx, `INSERT INTO users (username, email, password, role) VALUES ($1, $2, 'x', 'user')
			RETURNING id`, username, username+"@example.org").Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	blocker, anonymous, named := member("m28_a"), member("m28_b"), member("m28_c")
	if _, err := conn.Exec(ctx, `INSERT INTO user_blocks (blocker_id, blocked_id, anonymous) VALUES ($1, $2, true), ($1, $3, false)`,
		blocker, anonymous, named); err != nil {
		t.Fatal(err)
	}

	if err := dbmigrate.Migrate(ctx, dbURL, migrationsDir); err != nil {
		t.Fatal(err)
	}
	rows, err := conn.Query(ctx, `SELECT blocked_id FROM user_blocks WHERE blocker_id = $1`, blocker)
	if err != nil {
		t.Fatal(err)
	}
	left, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil || len(left) != 1 || left[0] != named {
		t.Errorf("blocages restants : %v %v (attendu le seul blocage par nom)", left, err)
	}
	var columns int
	if err := conn.QueryRow(ctx, `SELECT count(*) FROM information_schema.columns
		WHERE table_name = 'user_blocks' AND column_name = 'anonymous'`).Scan(&columns); err != nil || columns != 0 {
		t.Errorf("colonne anonymous : %d %v", columns, err)
	}
}

// Point of lot E settled on 2026-11-14: blocking an account that does not
// exist (gone between the handler's read and the block) gave the raw
// foreign-key error, a 500.
func TestBlockUser_UnknownAccount(t *testing.T) {
	a, err := s.CreateUser(ctx, "bu_unknown_a", "bu_unknown_a@example.org", "x", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.BlockUser(ctx, a.ID, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("blocking an unknown account: %v, want ErrNotFound", err)
	}
	if _, err := s.BlockUser(ctx, uuid.New(), a.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("blocking from an unknown account: %v, want ErrNotFound", err)
	}
}
