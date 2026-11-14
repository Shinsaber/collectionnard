package handler_test

// Routes of the comments and threads of reviews (I-2), and the refusals the
// review routes lacked (audit Q-012, guard G1).

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// Only its author edits or removes a comment: the store is asked with the caller.
func TestOwnCommentRoutes(t *testing.T) {
	id := uuid.New()
	var editedBy, deletedBy uuid.UUID
	var editedBody string
	mock := &testutil.MockStore{
		UpdateCommentFn: func(_ context.Context, cid, author uuid.UUID, body string) (*model.Comment, error) {
			if cid != id || author != testutil.UserID {
				return nil, store.ErrNotFound
			}
			editedBy, editedBody = author, body
			return &model.Comment{ID: cid, AuthorID: author, Body: body}, nil
		},
		DeleteCommentFn: func(_ context.Context, cid, author uuid.UUID) error {
			if cid != id || author != testutil.UserID {
				return store.ErrNotFound
			}
			deletedBy = author
			return nil
		},
	}
	path := "/comments/" + id.String()
	runRouteCases(t, []routeCase{
		{"edit my comment", "PUT", path, testutil.UserToken(), `{"body":"  corrigé  "}`, mock, 200,
			func(t *testing.T, b []byte) {
				var c model.Comment
				if editedBy != testutil.UserID || editedBody != "corrigé" || json.Unmarshal(b, &c) != nil || !c.Mine {
					t.Errorf("edited by %s %q: %s", editedBy, editedBody, b)
				}
			}},
		{"edit: empty body", "PUT", path, testutil.UserToken(), `{"body":" "}`, mock, 422, nil},
		{"edit anonymous", "PUT", path, "", `{"body":"x"}`, mock, 401, nil},
		{"delete my comment", "DELETE", path, testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if deletedBy != testutil.UserID {
					t.Errorf("deleted by %s", deletedBy)
				}
			}},
		{"delete the comment of someone else (admin included)", "DELETE", path, testutil.AdminToken(), "", mock, 404, nil},
		{"delete anonymous", "DELETE", path, "", "", mock, 401, nil},
	})
}

func TestReviewThreadClosingRoutes(t *testing.T) {
	var by uuid.UUID
	var closed *bool
	mock := &testutil.MockStore{
		SetReviewCommentsClosedFn: func(_ context.Context, id, user uuid.UUID, c bool) error {
			if id != reviewID || user != testutil.UserID {
				return store.ErrNotFound // only the author of the review
			}
			by, closed = user, &c
			return nil
		},
	}
	thread := "/reviews/" + reviewID.String() + "/comments"
	runRouteCases(t, []routeCase{
		{"close the thread of my review", "POST", thread + "/close", testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if by != testutil.UserID || closed == nil || !*closed {
					t.Errorf("closed by %s: %v", by, closed)
				}
			}},
		{"reopen the thread of my review", "POST", thread + "/open", testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if closed == nil || *closed {
					t.Errorf("reopened: %v", closed)
				}
			}},
		{"reopen the thread of someone else's review (admin included)", "POST", thread + "/open", testutil.AdminToken(), "", mock, 404, nil},
		{"reopen: invalid id", "POST", "/reviews/nope/comments/open", testutil.UserToken(), "", mock, 400, nil},
		{"reopen anonymous", "POST", thread + "/open", "", "", mock, 401, nil},
	})
}

func TestReviewRoutes_Refusals(t *testing.T) {
	own := &testutil.MockStore{GetReviewFn: reviewBy(testutil.UserID, "public", "x")}
	noteOnly := &testutil.MockStore{GetReviewFn: reviewBy(authorID, "anonymous", "")}
	reaction := "/reviews/" + reviewID.String() + "/reactions/interesting"
	runRouteCases(t, []routeCase{
		{"remove a reaction from my own review", "DELETE", reaction, testutil.UserToken(), "", own, 403, nil},
		{"remove a reaction from a note only", "DELETE", reaction, testutil.UserToken(), "", noteOnly, 404, nil},
		{"remove an unknown reaction", "DELETE", "/reviews/" + reviewID.String() + "/reactions/mean", testutil.UserToken(), "", own, 400, nil},
		{"remove a reaction anonymous", "DELETE", reaction, "", "", own, 401, nil},
		// Unknown item: GetItemReviewType answers ErrNotFound.
		{"summary of an unknown item", "GET", "/items/" + uuid.New().String() + "/reviews/summary", "", "", nil, 404, nil},
		{"summary: invalid id", "GET", "/items/nope/reviews/summary", "", "", nil, 400, nil},
	})
}
