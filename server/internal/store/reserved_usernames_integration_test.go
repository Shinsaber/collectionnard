//go:build integration

package store_test

import (
	"errors"
	"testing"
	"time"

	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Audit S-023 (décision du mainteneur du 2026-12-22) : le nom d'un compte supprimé reste réservé un an, sans casse,
// ancien titulaire compris (même adresse) ; un admin le libère ; la purge l'oublie passé un an.
func TestDeletedUsernameIsReserved(t *testing.T) {
	st := freshStore(t, "colec_test_reserved_names")
	admin, err := st.CreateUser(ctx, "root", "root@example.org", "x", model.RoleAdmin)
	if err != nil {
		t.Fatal(err)
	}
	invite := func(hash string) {
		t.Helper()
		if _, err := st.CreateInvitation(ctx, hash, admin.ID, model.RoleUser, "", time.Now().Add(time.Hour)); err != nil {
			t.Fatal(err)
		}
	}
	invite("hash-1")
	alice, err := st.RegisterWithInvitation(ctx, "hash-1", "Alice", "alice@example.org", "pw", nil, false)
	if err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteAccount(ctx, alice.ID, false, false); err != nil {
		t.Fatal(err)
	}

	invite("hash-2")
	if _, err := st.RegisterWithInvitation(ctx, "hash-2", "alice", "alice@example.org", "pw", nil, false); !errors.Is(err, store.ErrConflict) {
		t.Errorf("the former holder, same address, another case: %v, want ErrConflict", err)
	}
	if _, err := st.CreateUser(ctx, "ALICE", "other@example.org", "x", model.RoleUser); !errors.Is(err, store.ErrConflict) {
		t.Errorf("create-user: %v, want ErrConflict", err)
	}
	// Refusée, l'invitation reste utilisable ; un autre nom passe.
	if _, err := st.CheckInvitation(ctx, "hash-2"); err != nil {
		t.Errorf("the invitation must stay usable: %v", err)
	}

	if err := st.ReleaseUsername(ctx, "ALICE"); err != nil {
		t.Fatalf("release: %v", err)
	}
	if err := st.ReleaseUsername(ctx, "alice"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("release twice: %v, want ErrNotFound", err)
	}
	again, err := st.RegisterWithInvitation(ctx, "hash-2", "alice", "alice@example.org", "pw", nil, false)
	if err != nil {
		t.Fatalf("once released, the former holder signs up again: %v", err)
	}

	// Supprimé de nouveau : réservé de nouveau, gardé par la purge du jour, oublié un an et un jour plus tard.
	if err := st.DeleteAccount(ctx, again.ID, true, true); err != nil {
		t.Fatal(err)
	}
	if purged, err := st.PurgeExpired(ctx, time.Now()); err != nil || purged["reserved_usernames"] != 0 {
		t.Errorf("purge of the day: %v %v", err, purged)
	}
	if purged, err := st.PurgeExpired(ctx, time.Now().Add(model.RetainReservedName+24*time.Hour)); err != nil || purged["reserved_usernames"] != 1 {
		t.Errorf("purge past a year: %v %v", err, purged)
	}
	if err := st.ReleaseUsername(ctx, "alice"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("after the purge, nothing to release: %v", err)
	}
}
