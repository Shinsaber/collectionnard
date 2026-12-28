//go:build integration

package store_test

import (
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Audit S-041 : un nouveau mot de passe posé pendant la rotation d'un refresh token coupe aussi le jeton qu'elle crée.
// La rotation attend le verrou du compte, puis ne trouve plus rien à échanger.
func TestRotateRefreshToken_WaitsForANewPassword(t *testing.T) {
	st, url := freshStoreURL(t, "colec_test_rotation")
	u, err := st.CreateUser(ctx, "u", "u@example.org", "old", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	later := time.Now().Add(time.Hour)
	if err := st.CreateRefreshToken(ctx, u.ID, "rt", later); err != nil {
		t.Fatal(err)
	}
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()

	// SetPassword, stopped between its two writes.
	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `UPDATE users SET password = 'new' WHERE id = $1`, u.ID); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		_, err := st.RotateRefreshToken(ctx, "rt", "next", later)
		done <- err
	}()
	waiting := false
	for i := 0; i < 200 && !waiting; i++ {
		select {
		case err := <-done:
			t.Fatalf("the rotation did not wait for the account: %v", err)
		case <-time.After(10 * time.Millisecond):
		}
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted)`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM refresh_tokens WHERE user_id = $1`, u.ID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; !errors.Is(err, store.ErrNotFound) {
		t.Errorf("rotation after the new password: %v, want ErrNotFound", err)
	}
	var n int
	if err := conn.QueryRow(ctx, `SELECT count(*) FROM refresh_tokens WHERE user_id = $1`, u.ID).Scan(&n); err != nil || n != 0 {
		t.Errorf("%d session(s) survive the new password (%v)", n, err)
	}
}

// A disabled account keeps no session: its token is consumed, without a successor.
func TestRotateRefreshToken_DisabledAccount(t *testing.T) {
	st, url := freshStoreURL(t, "colec_test_rotation_off")
	u, _ := st.CreateUser(ctx, "u", "u@example.org", "x", model.RoleUser)
	later := time.Now().Add(time.Hour)
	if err := st.CreateRefreshToken(ctx, u.ID, "rt", later); err != nil {
		t.Fatal(err)
	}
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()
	if _, err := conn.Exec(ctx, `UPDATE users SET disabled_at = now() WHERE id = $1`, u.ID); err != nil {
		t.Fatal(err)
	}
	got, err := st.RotateRefreshToken(ctx, "rt", "next", later)
	if err != nil || got.DisabledAt == nil {
		t.Fatalf("rotate: %+v %v", got, err)
	}
	for _, hash := range []string{"rt", "next"} {
		if _, err := st.RotateRefreshToken(ctx, hash, "again", later); !errors.Is(err, store.ErrNotFound) {
			t.Errorf("%s: %v, want ErrNotFound", hash, err)
		}
	}
}

// Audit S-039 : un admin rétrogradé, désactivé ou supprimé ne garde ni invitation à un rôle supérieur ni lien de
// réinitialisation : un jeton conservé ne lui rend pas ses droits. Ses invitations de membre restent.
func TestFormerAdmin_LosesItsGrants(t *testing.T) {
	yes, roleUser := true, model.RoleUser
	for name, dismiss := range map[string]func(*store.PgStore, *model.User) error{
		"rétrogradé": func(st *store.PgStore, u *model.User) error {
			_, err := st.UpdateUser(ctx, u.ID, model.UserUpdate{Role: &roleUser})
			return err
		},
		"désactivé": func(st *store.PgStore, u *model.User) error {
			_, err := st.UpdateUser(ctx, u.ID, model.UserUpdate{Disabled: &yes})
			return err
		},
		"supprimé": func(st *store.PgStore, u *model.User) error { return st.DeleteAccount(ctx, u.ID, false, true) },
	} {
		t.Run(name, func(t *testing.T) {
			st := freshStore(t, "colec_test_grants")
			boss, _ := st.CreateUser(ctx, "boss", "boss@example.org", "x", model.RoleAdmin)
			former, _ := st.CreateUser(ctx, "former", "former@example.org", "x", model.RoleAdmin)
			member, _ := st.CreateUser(ctx, "member", "member@example.org", "x", model.RoleUser)
			later := time.Now().Add(time.Hour)
			for hash, inv := range map[string]struct {
				by   *model.User
				role string
			}{
				"admin": {former, model.RoleAdmin}, "moderator": {former, model.RoleModerator},
				"user": {former, model.RoleUser}, "other": {boss, model.RoleAdmin},
			} {
				if _, err := st.CreateInvitation(ctx, hash, inv.by.ID, inv.role, "", later); err != nil {
					t.Fatal(err)
				}
			}
			if err := st.CreatePasswordReset(ctx, member.ID, "reset", former.ID, later); err != nil {
				t.Fatal(err)
			}
			if err := dismiss(st, former); err != nil {
				t.Fatal(err)
			}
			for hash, kept := range map[string]bool{"admin": false, "moderator": false, "user": true, "other": true} {
				_, err := st.CheckInvitation(ctx, hash)
				if kept && err != nil || !kept && !errors.Is(err, store.ErrNotFound) {
					t.Errorf("invitation %s: %v, kept expected: %t", hash, err, kept)
				}
			}
			if _, err := st.ResetPassword(ctx, "reset", "new"); !errors.Is(err, store.ErrNotFound) {
				t.Errorf("reset link: %v, want ErrNotFound", err)
			}
		})
	}
}

// Audit C-029 : la copie hors ligne se demande, à l'inscription ou dans le compte ; elle est coupée par défaut.
func TestOfflineCopySetting(t *testing.T) {
	st := freshStore(t, "colec_test_offline_copy")
	admin, _ := st.CreateUser(ctx, "root", "root@example.org", "x", model.RoleAdmin)
	if admin.OfflineCopy {
		t.Error("the offline copy must be off by default")
	}
	if _, err := st.CreateInvitation(ctx, "inv", admin.ID, model.RoleUser, "", time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	u, err := st.RegisterWithInvitation(ctx, "inv", "u", "u@example.org", "pw", nil, true)
	if err != nil || !u.OfflineCopy {
		t.Fatalf("asked at sign-up: %+v %v", u, err)
	}
	if err := st.SetOfflineCopy(ctx, u.ID, false); err != nil {
		t.Fatal(err)
	}
	if got, err := st.GetUserByID(ctx, u.ID); err != nil || got.OfflineCopy {
		t.Errorf("stopped: %+v %v", got, err)
	}
	// The profile leaves the setting alone.
	if err := st.SetOfflineCopy(ctx, u.ID, true); err != nil {
		t.Fatal(err)
	}
	if got, err := st.UpdateProfile(ctx, u.ID, model.ProfileUpdate{}); err != nil || !got.OfflineCopy {
		t.Errorf("after a profile update: %+v %v", got, err)
	}
	if err := st.SetOfflineCopy(ctx, uuid.New(), true); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown account: %v", err)
	}
}
