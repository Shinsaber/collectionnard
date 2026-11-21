package handler_test

// Refusals of the account routes (P4-0) that had none (audit Q-012, guard G1).

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

func TestAccountRoutes_Refusals(t *testing.T) {
	broken := &testutil.MockStore{
		CheckInvitationFn: func(context.Context, string) (time.Time, error) { return time.Time{}, errors.New("db down") },
	}
	var listedBy *uuid.UUID
	invitations := &testutil.MockStore{
		ListInvitationsFn: func(_ context.Context, by *uuid.UUID) ([]model.Invitation, error) {
			listedBy = by
			return []model.Invitation{}, nil
		},
	}
	runRouteCases(t, []routeCase{
		// The session cookie goes with the client header (Phase 8, lot 5b): without it, a forged request.
		{"logout without the client header", "POST", "/auth/logout", "", "", nil, 403, nil},

		// MEMBER_INVITES is off in the test configuration: invitations are the admins'.
		{"list invitations (member)", "GET", "/invitations", testutil.UserToken(), "", invitations, 403,
			func(t *testing.T, _ []byte) {
				if listedBy != nil {
					t.Errorf("store asked for %v", listedBy)
				}
			}},
		{"list invitations anonymous", "GET", "/invitations", "", "", invitations, 401, nil},
		{"list invitations (admin): all of them", "GET", "/invitations", testutil.AdminToken(), "", invitations, 200,
			func(t *testing.T, _ []byte) {
				if listedBy != nil {
					t.Errorf("an admin lists every invitation, not those of %v", *listedBy)
				}
			}},

		{"reset link (member)", "POST", "/users/" + testutil.UserID.String() + "/reset-link", testutil.UserToken(), "", nil, 403, nil},
		{"reset link (moderator)", "POST", "/users/" + testutil.UserID.String() + "/reset-link", testutil.ModeratorToken(), "", nil, 403, nil},
		{"reset link of an unknown member", "POST", "/users/" + uuid.New().String() + "/reset-link", testutil.AdminToken(), "", nil, 404, nil},
		{"reset link anonymous", "POST", "/users/" + testutil.UserID.String() + "/reset-link", "", "", nil, 401, nil},
	})
	// A failing store is not an invalid invitation: the page must not tell the visitor their link is dead. The token
	// goes in the X-Token header (Phase 8, lot 5).
	srv := testutil.NewTestServer(broken)
	defer srv.Close()
	if status, _, raw := callJSON(t, srv, "GET", "/api/v1/auth/invitation", "", nil, "X-Token", "abc"); status != 500 {
		t.Errorf("check an invitation, store down: %d %s", status, raw)
	}
}

// The profile is the caller's: trimmed and bounded before it reaches the store
// (avatar: TestProfileAndPassword).
func TestUpdateProfile_Checks(t *testing.T) {
	var got model.ProfileUpdate
	var of uuid.UUID
	mock := &testutil.MockStore{
		UpdateProfileFn: func(_ context.Context, id uuid.UUID, in model.ProfileUpdate) (*model.User, error) {
			of, got = id, in
			u := testutil.RegularUser()
			u.DisplayName = &in.DisplayName
			return u, nil
		},
	}
	runRouteCases(t, []routeCase{
		{"trimmed, for the caller", "PUT", "/me/profile", testutil.UserToken(), `{"display_name":"  Camille ","bio":" BD et mangas ","profile_visibility":"members"}`, mock, 200,
			func(t *testing.T, _ []byte) {
				if of != testutil.UserID || got.DisplayName != "Camille" || got.Bio != "BD et mangas" || got.ProfileVisibility != "members" {
					t.Errorf("profile of %s: %+v", of, got)
				}
			}},
		{"display name too long", "PUT", "/me/profile", testutil.UserToken(), `{"display_name":"` + strings.Repeat("é", 101) + `"}`, mock, 400, nil},
		{"bio too long", "PUT", "/me/profile", testutil.UserToken(), `{"bio":"` + strings.Repeat("a", 2001) + `"}`, mock, 400, nil},
		{"unknown visibility", "PUT", "/me/profile", testutil.UserToken(), `{"profile_visibility":"everyone"}`, mock, 400, nil},
		{"invalid JSON", "PUT", "/me/profile", testutil.UserToken(), `{`, mock, 400, nil},
		{"anonymous", "PUT", "/me/profile", "", `{}`, mock, 401, nil},
	})
}

func TestChangePassword_Refusals(t *testing.T) {
	set := false
	mock := &testutil.MockStore{
		SetPasswordFn: func(context.Context, uuid.UUID, string) error {
			set = true
			return nil
		},
	}
	notSet := func(t *testing.T, _ []byte) {
		if set {
			t.Error("password changed")
		}
	}
	gone := &testutil.MockStore{
		GetUserPasswordHashFn: func(context.Context, uuid.UUID) (string, error) { return "", store.ErrNotFound },
	}
	runRouteCases(t, []routeCase{
		{"new password too short", "PUT", "/me/password", testutil.UserToken(), `{"current_password":"old-password","new_password":"short"}`, mock, 400,
			func(t *testing.T, b []byte) {
				notSet(t, b)
				if !strings.Contains(string(b), "weak_password") {
					t.Errorf("expected weak_password: %s", b)
				}
			}},
		{"new password over 72 bytes", "PUT", "/me/password", testutil.UserToken(), `{"current_password":"old-password","new_password":"` + strings.Repeat("é", 37) + `"}`, mock, 400, notSet},
		{"invalid JSON", "PUT", "/me/password", testutil.UserToken(), `{`, mock, 400, notSet},
		{"anonymous", "PUT", "/me/password", "", `{}`, mock, 401, notSet},
		// Lot E, tranché le 2026-11-14 : la spec ne déclarait pas ce 404 (chemin générique handleStoreError).
		{"account gone since the token was issued", "PUT", "/me/password", testutil.UserToken(), `{"current_password":"old-password","new_password":"new-password"}`, gone, 404,
			func(t *testing.T, b []byte) {
				if !strings.Contains(string(b), "not_found") {
					t.Errorf("expected not_found: %s", b)
				}
			}},
	})
}
