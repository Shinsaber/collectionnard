package handler_test

// Routes of the reader's own space (/me/…, …/reviews/mine): each one reads or
// writes the caller's rows only, whatever the id in the path (audit Q-012,
// guard G1).

import (
	"bytes"
	"context"
	"encoding/json"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// --- Reviews of the reader (I-0) ---

func TestMyReviewRoutes(t *testing.T) {
	var listedFor uuid.UUID
	var listedLevels []string
	var deletedItem, deletedFor uuid.UUID
	mine := &model.Review{ID: reviewID, ItemID: reviewItemID, UserID: testutil.UserID, Rating: 7, Visibility: "anonymous", Body: "texte"}
	mock := &testutil.MockStore{
		ListUserReviewsFn: func(_ context.Context, user uuid.UUID, levels []string, _ model.Pagination) ([]model.Review, int, error) {
			listedFor, listedLevels = user, levels
			return []model.Review{*mine}, 1, nil
		},
		GetMyReviewFn: func(_ context.Context, item, user uuid.UUID) (*model.Review, error) {
			if item != reviewItemID || user != testutil.UserID {
				return nil, store.ErrNotFound
			}
			r := *mine
			return &r, nil
		},
		DeleteReviewFn: func(_ context.Context, item, user uuid.UUID) (uuid.UUID, error) {
			if item != reviewItemID || user != testutil.UserID {
				return uuid.Nil, store.ErrNotFound
			}
			deletedItem, deletedFor = item, user
			return mine.ID, nil
		},
		ReactionsOfFn: func(_ context.Context, ids []uuid.UUID, viewer uuid.UUID) (map[uuid.UUID]map[string]int, map[uuid.UUID][]string, error) {
			return map[uuid.UUID]map[string]int{reviewID: {"interesting": 2}}, map[uuid.UUID][]string{}, nil
		},
	}
	mineOf := "/items/" + reviewItemID.String() + "/reviews/mine"
	runRouteCases(t, []routeCase{
		{"my reviews: every level of mine", "GET", "/me/reviews", testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if listedFor != testutil.UserID || listedLevels != nil {
					t.Errorf("listed for %s with levels %v", listedFor, listedLevels)
				}
				if !bytes.Contains(b, []byte(`"interesting":2`)) || !bytes.Contains(b, []byte(`"total":1`)) {
					t.Errorf("reviews with their reactions: %s", b)
				}
			}},
		{"my reviews anonymous", "GET", "/me/reviews", "", "", mock, 401, nil},

		{"my review of an item", "GET", mineOf, testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				var rv model.Review
				if json.Unmarshal(b, &rv) != nil || rv.ID != reviewID || rv.Reactions["interesting"] != 2 {
					t.Errorf("review: %s", b)
				}
			}},
		{"my review: none from this reader", "GET", mineOf, testutil.AdminToken(), "", mock, 404, nil},
		{"my review: invalid item id", "GET", "/items/nope/reviews/mine", testutil.UserToken(), "", mock, 400, nil},
		{"my review anonymous", "GET", mineOf, "", "", mock, 401, nil},

		{"delete my review", "DELETE", mineOf, testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if deletedItem != reviewItemID || deletedFor != testutil.UserID {
					t.Errorf("deleted %s for %s", deletedItem, deletedFor)
				}
			}},
		{"delete: no review of this reader", "DELETE", mineOf, testutil.AdminToken(), "", mock, 404, nil},
		{"delete anonymous", "DELETE", mineOf, "", "", mock, 401, nil},
	})
}

// --- Recommendations received (I-4) ---

func TestMyRecommendationRoutes(t *testing.T) {
	var listedFor, markedFor, dismissedFor uuid.UUID
	var marked []uuid.UUID
	recID := uuid.New()
	mock := &testutil.MockStore{
		ListRecommendationsFn: func(_ context.Context, recipient uuid.UUID, _ model.Pagination) ([]model.Recommendation, int, int, error) {
			listedFor = recipient
			return []model.Recommendation{{ID: recID, ItemID: reviewItemID, SenderID: authorID,
				Sender: &model.ReviewAuthor{Username: "camille"}, Message: "À lire"}}, 1, 1, nil
		},
		MarkRecommendationsReadFn: func(_ context.Context, recipient uuid.UUID, ids []uuid.UUID) error {
			markedFor, marked = recipient, ids
			return nil
		},
		DeleteRecommendationFn: func(_ context.Context, id, recipient uuid.UUID) error {
			if id != recID || recipient != testutil.UserID {
				return store.ErrNotFound // someone else's recommendation
			}
			dismissedFor = recipient
			return nil
		},
	}
	runRouteCases(t, []routeCase{
		{"received, with the unread count", "GET", "/me/recommendations", testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if listedFor != testutil.UserID || !bytes.Contains(b, []byte(`"unread":1`)) || !bytes.Contains(b, []byte(`"camille"`)) {
					t.Errorf("listed for %s: %s", listedFor, b)
				}
			}},
		{"received anonymous", "GET", "/me/recommendations", "", "", mock, 401, nil},

		{"mark some read", "POST", "/me/recommendations/read", testutil.UserToken(), `{"ids":["` + recID.String() + `"]}`, mock, 204,
			func(t *testing.T, _ []byte) {
				if markedFor != testutil.UserID || !slices.Equal(marked, []uuid.UUID{recID}) {
					t.Errorf("marked %v for %s", marked, markedFor)
				}
			}},
		{"mark all read (no body)", "POST", "/me/recommendations/read", testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if marked != nil {
					t.Errorf("all expected, got %v", marked)
				}
			}},
		{"mark read: invalid JSON", "POST", "/me/recommendations/read", testutil.UserToken(), `{"ids":`, mock, 400, nil},
		{"mark read anonymous", "POST", "/me/recommendations/read", "", "", mock, 401, nil},

		{"dismiss one received", "DELETE", "/me/recommendations/" + recID.String(), testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if dismissedFor != testutil.UserID {
					t.Errorf("dismissed for %s", dismissedFor)
				}
			}},
		{"dismiss one received by someone else", "DELETE", "/me/recommendations/" + recID.String(), testutil.AdminToken(), "", mock, 404, nil},
		{"dismiss: invalid id", "DELETE", "/me/recommendations/nope", testutil.UserToken(), "", mock, 400, nil},
		{"dismiss anonymous", "DELETE", "/me/recommendations/" + recID.String(), "", "", mock, 401, nil},
	})
}

// --- Blocks (I-4) ---

// The list of the blocker withholds the name of a member whose profile they
// may not see (shapeBlock): a block made from a friend request keeps no name.
func TestMyBlockRoutes(t *testing.T) {
	var listedFor, unblockedBy uuid.UUID
	blockID := uuid.New()
	mock := &testutil.MockStore{
		ListBlocksFn: func(_ context.Context, blocker uuid.UUID, _ model.Pagination) ([]model.Block, int, error) {
			listedFor = blocker
			return []model.Block{
				{ID: uuid.New(), BlockedID: authorID, BlockedProfile: "members", User: &model.ReviewAuthor{Username: "camille"}},
				{ID: uuid.New(), BlockedID: uuid.New(), BlockedProfile: "private", User: &model.ReviewAuthor{Username: "discret"}},
			}, 2, nil
		},
		DeleteBlockFn: func(_ context.Context, blocker, id uuid.UUID) error {
			if id != blockID || blocker != testutil.UserID {
				return store.ErrNotFound
			}
			unblockedBy = blocker
			return nil
		},
	}
	runRouteCases(t, []routeCase{
		{"my blocks: private profile not named", "GET", "/me/blocks", testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if listedFor != testutil.UserID {
					t.Errorf("listed for %s", listedFor)
				}
				if !bytes.Contains(b, []byte(`"camille"`)) || bytes.Contains(b, []byte("discret")) || !bytes.Contains(b, []byte(`"total":2`)) {
					t.Errorf("blocks: %s", b)
				}
			}},
		// No admin exception: the name of a private profile stays withheld.
		{"my blocks (admin): private profile not named", "GET", "/me/blocks", testutil.AdminToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if bytes.Contains(b, []byte("discret")) {
					t.Errorf("admin sees a private name: %s", b)
				}
			}},
		{"my blocks anonymous", "GET", "/me/blocks", "", "", mock, 401, nil},

		{"unblock", "DELETE", "/me/blocks/" + blockID.String(), testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if unblockedBy != testutil.UserID {
					t.Errorf("unblocked by %s", unblockedBy)
				}
			}},
		{"unblock a block of someone else", "DELETE", "/me/blocks/" + blockID.String(), testutil.AdminToken(), "", mock, 404, nil},
		{"unblock: invalid id", "DELETE", "/me/blocks/nope", testutil.UserToken(), "", mock, 400, nil},
		{"unblock anonymous", "DELETE", "/me/blocks/" + blockID.String(), "", "", mock, 401, nil},
	})
}

// --- Loans (P7-3) ---

// What I lent: the lender (myself) is not repeated in the list, the note and
// the collection are mine to see.
func TestMyLoanRoutes(t *testing.T) {
	var listedFor uuid.UUID
	var status string
	var pg model.Pagination
	mock := &testutil.MockStore{
		ListLoansFn: func(_ context.Context, owner uuid.UUID, s string, p model.Pagination) ([]model.Loan, int, error) {
			listedFor, status, pg = owner, s, p
			return []model.Loan{{ID: uuid.New(), Quantity: 1, BorrowerName: "Camille", Note: "rendre avant l'été",
				CollectionName: "Mes BD", OwnerID: testutil.UserID, Owner: &model.ReviewAuthor{Username: "user"},
				CreatedAt: time.Now(), UpdatedAt: time.Now()}}, 1, nil
		},
	}
	runRouteCases(t, []routeCase{
		{"my loans, status and page forwarded", "GET", "/me/loans?status=active&page=3", testutil.UserToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if listedFor != testutil.UserID || status != "active" || pg.Page != 3 {
					t.Errorf("listed for %s, status %q, page %d", listedFor, status, pg.Page)
				}
				if bytes.Contains(b, []byte(`"owner"`)) || !bytes.Contains(b, []byte("rendre avant")) || !bytes.Contains(b, []byte("Mes BD")) {
					t.Errorf("loans: %s", b)
				}
			}},
		{"my loans, any status", "GET", "/me/loans", testutil.UserToken(), "", mock, 200,
			func(t *testing.T, _ []byte) {
				if status != "" {
					t.Errorf("status %q", status)
				}
			}},
		{"my loans: unknown status", "GET", "/me/loans?status=late", testutil.UserToken(), "", mock, 400, nil},
		{"my loans anonymous", "GET", "/me/loans", "", "", mock, 401, nil},
	})
}

// --- Notifications, friends, quota, stats: the refusals they lacked ---

func TestMyRoutes_Refusals(t *testing.T) {
	runRouteCases(t, []routeCase{
		{"notifications anonymous", "GET", "/me/notifications", "", "", nil, 401, nil},
		{"notifications read: invalid JSON", "POST", "/me/notifications/read", testutil.UserToken(), `{"ids":[1]}`, nil, 400, nil},
		{"notifications read anonymous", "POST", "/me/notifications/read", "", "", nil, 401, nil},
		{"friends anonymous", "GET", "/me/friends", "", "", nil, 401, nil},
		{"friend requests anonymous", "GET", "/me/friend-requests", "", "", nil, 401, nil},
		{"proposal quota anonymous", "GET", "/proposals/quota", "", "", nil, 401, nil},
		{"catalog stats anonymous", "GET", "/stats", "", "", nil, 401, nil},
	})
}
