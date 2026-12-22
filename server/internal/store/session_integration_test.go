//go:build integration

package store_test

import (
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/dbmigrate"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Audits S-022 and S-026: what Authenticate reads of an account at each request
// — its role and its disabling as an admin left them, the date a new password
// cut its sessions at, and whether it has terms to accept — and no session for
// a deleted account nor for the « membre supprimé » one.
func TestSessionState(t *testing.T) {
	url := createDatabase(t, "colec_test_session", "")
	if err := dbmigrate.Migrate(ctx, url, migrationsDir); err != nil {
		t.Fatal(err)
	}
	st, err := store.NewPgStore(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(st.Close)
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })

	admin, err := st.CreateUser(ctx, "root", "root@example.org", "x", model.RoleAdmin)
	if err != nil {
		t.Fatal(err)
	}
	user, err := st.CreateUser(ctx, "camille", "camille@example.org", "x", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	state := func(t *testing.T, id uuid.UUID) model.SessionState {
		t.Helper()
		got, err := st.SessionState(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return *got
	}

	if got := state(t, user.ID); got != (model.SessionState{Role: model.RoleUser}) {
		t.Errorf("new member: %+v", got)
	}

	// Role and disabling, as an admin leaves them.
	contributor, yes, no, reason := model.RoleContributor, true, false, "spam"
	if _, err := st.UpdateUser(ctx, user.ID, model.UserUpdate{Role: &contributor}); err != nil {
		t.Fatal(err)
	}
	if got := state(t, user.ID); got.Role != model.RoleContributor {
		t.Errorf("role changed by an admin: %+v", got)
	}
	if _, err := st.UpdateUser(ctx, user.ID, model.UserUpdate{Disabled: &yes, DisabledReason: &reason}); err != nil {
		t.Fatal(err)
	}
	if got := state(t, user.ID); !got.Disabled {
		t.Errorf("disabled account: %+v", got)
	}
	if _, err := st.UpdateUser(ctx, user.ID, model.UserUpdate{Disabled: &no}); err != nil {
		t.Fatal(err)
	}
	if got := state(t, user.ID); got.Disabled {
		t.Errorf("enabled again: %+v", got)
	}

	// A new password, chosen or set by a reset link, refuses the tokens issued
	// before; the date is cut to the second, like the issue date of a token.
	before := time.Now().Truncate(time.Second)
	if err := st.SetPassword(ctx, user.ID, "new"); err != nil {
		t.Fatal(err)
	}
	cut := state(t, user.ID).ValidAfter
	if cut == nil || cut.Before(before) || cut.After(time.Now()) || cut.Nanosecond() != 0 {
		t.Errorf("new password: sessions valid after %v, want a second from %v", cut, before)
	}
	if err := st.CreatePasswordReset(ctx, admin.ID, "reset", admin.ID, time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if got := state(t, admin.ID); got.ValidAfter != nil {
		t.Errorf("a link alone cuts nothing: %+v", got)
	}
	if _, err := st.ResetPassword(ctx, "reset", "new"); err != nil {
		t.Fatal(err)
	}
	if got := state(t, admin.ID); got.ValidAfter == nil || got.ValidAfter.Before(before) {
		t.Errorf("password set by a reset link: %+v", got)
	}

	// Terms: a version that requires acceptance waits for it; a minor one does not.
	publish := func(requires bool) {
		t.Helper()
		if _, err := st.PublishLegalDocument(ctx, model.LegalTerms, model.LegalDocumentCreate{
			Body: map[string]string{"fr": "conditions"}, RequiresAcceptance: requires}, admin.ID); err != nil {
			t.Fatal(err)
		}
	}
	publish(true) // v1
	if !state(t, user.ID).TermsPending || !state(t, admin.ID).TermsPending {
		t.Error("v1 requires acceptance, from admins too")
	}
	if err := st.AcceptTerms(ctx, user.ID, 1); err != nil {
		t.Fatal(err)
	}
	if state(t, user.ID).TermsPending {
		t.Error("v1 accepted")
	}
	publish(false) // v2, a correction of form
	if state(t, user.ID).TermsPending {
		t.Error("a minor version asks for nothing")
	}
	publish(true) // v3
	if !state(t, user.ID).TermsPending {
		t.Error("v3 requires acceptance again")
	}

	// No session for an unknown account, nor for the « membre supprimé » one.
	if _, err := st.SessionState(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown account: %v", err)
	}
	if _, err := conn.Exec(ctx, `UPDATE users SET ghost = true WHERE id = $1`, user.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := st.SessionState(ctx, user.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("« membre supprimé »: %v", err)
	}
}
