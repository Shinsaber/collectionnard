//go:build integration

package store_test

import (
	"errors"
	"testing"

	"github.com/google/uuid"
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
