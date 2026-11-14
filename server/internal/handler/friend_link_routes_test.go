package handler_test

// Friend links of the reader (P7-2): listed and revoked by their owner only
// (audit Q-012, guard G1). Creation and use: TestFriendLinks.

import (
	"bytes"
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

func TestMyFriendLinkRoutes(t *testing.T) {
	var listedFor, revokedBy uuid.UUID
	linkID := uuid.New()
	mock := &testutil.MockStore{
		ListFriendLinksFn: func(_ context.Context, user uuid.UUID) ([]model.FriendLink, error) {
			listedFor = user
			return []model.FriendLink{{ID: linkID, OwnerID: user, Owner: &model.ReviewAuthor{Username: "user"},
				CreatedAt: time.Now(), ExpiresAt: time.Now().Add(time.Hour)}}, nil
		},
		DeleteFriendLinkFn: func(_ context.Context, user, id uuid.UUID) error {
			if id != linkID || user != testutil.UserID {
				return store.ErrNotFound
			}
			revokedBy = user
			return nil
		},
	}
	runRouteCases(t, []routeCase{
		// The owner is the reader: the list names nobody and shows no token (shown once, at creation).
		{"my links", "GET", "/me/friend-links", testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if listedFor != testutil.UserID || !bytes.Contains(b, []byte(linkID.String())) ||
					bytes.Contains(b, []byte(`"user"`)) || bytes.Contains(b, []byte(`"token"`)) {
					t.Errorf("listed for %s: %s", listedFor, b)
				}
			}},
		{"my links anonymous", "GET", "/me/friend-links", "", "", mock, 401, nil},

		{"revoke my link", "DELETE", "/me/friend-links/" + linkID.String(), testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if revokedBy != testutil.UserID {
					t.Errorf("revoked by %s", revokedBy)
				}
			}},
		{"revoke the link of someone else (admin included)", "DELETE", "/me/friend-links/" + linkID.String(), testutil.AdminToken(), "", mock, 404, nil},
		{"revoke: invalid id", "DELETE", "/me/friend-links/nope", testutil.UserToken(), "", mock, 400, nil},
		{"revoke anonymous", "DELETE", "/me/friend-links/" + linkID.String(), "", "", mock, 401, nil},
	})
}
