package handler_test

// Routes of the moderation (I-1, I-3): admins and moderators only, never on
// one's own content; every action reaches the store with its kind, and the
// author hears of a hide or a restore, not of a dismissal (audit Q-012,
// guard G1).

import (
	"bytes"
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

func TestModerationReadRoutes(t *testing.T) {
	var logPage model.Pagination
	var historyOf uuid.UUID
	mock := &testutil.MockStore{
		CountModerationQueueFn: func(context.Context) (int, error) { return 4, nil },
		CountPendingArticlesFn: func(context.Context) (int, error) { return 2, nil },
		ListModerationLogFn: func(_ context.Context, pg model.Pagination) ([]model.ModerationLogEntry, int, error) {
			logPage = pg
			return []model.ModerationLogEntry{{ID: uuid.New(), Action: model.ModerationHide, TargetKind: model.ReportTargetReview,
				TargetID: reviewID, Reason: "Propos injurieux"}}, 1, nil
		},
		ModerationHistoryFn: func(_ context.Context, user uuid.UUID) (*model.ModerationHistory, error) {
			if user != authorID {
				return nil, store.ErrNotFound
			}
			historyOf = user
			return &model.ModerationHistory{User: model.ReviewAuthor{Username: "camille"},
				Recap: model.ModerationRecap{HiddenTotal: 3}, Entries: []model.ModerationLogEntry{}, Dismissed: []model.Report{}}, nil
		},
		ListPendingArticlesFn: func(_ context.Context, _ model.Pagination) ([]model.Article, int, error) {
			return []model.Article{{ID: articleID, AuthorID: authorID, Status: model.ArticlePending, Title: "Tome 12"}}, 1, nil
		},
	}
	history := "/moderation/users/" + authorID.String() + "/history"
	runRouteCases(t, []routeCase{
		{"count (moderator): reports and waiting articles", "GET", "/moderation/count", testutil.ModeratorToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				var out map[string]int
				if json.Unmarshal(b, &out) != nil || out["count"] != 4 || out["pending_articles"] != 2 {
					t.Errorf("count: %s", b)
				}
			}},
		{"count (member)", "GET", "/moderation/count", testutil.UserToken(), "", mock, 403, nil},
		{"count (contributor)", "GET", "/moderation/count", testutil.ContributorToken(), "", mock, 403, nil},
		{"count anonymous", "GET", "/moderation/count", "", "", mock, 401, nil},

		{"log (admin), page forwarded", "GET", "/moderation/log?page=2", testutil.AdminToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if logPage.Page != 2 || !bytes.Contains(b, []byte("Propos injurieux")) {
					t.Errorf("log page %+v: %s", logPage, b)
				}
			}},
		{"log (member)", "GET", "/moderation/log", testutil.UserToken(), "", mock, 403, nil},
		{"log anonymous", "GET", "/moderation/log", "", "", mock, 401, nil},

		{"history of a member (moderator)", "GET", history, testutil.ModeratorToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if historyOf != authorID || !bytes.Contains(b, []byte(`"hidden_total":3`)) {
					t.Errorf("history of %s: %s", historyOf, b)
				}
			}},
		{"history of an unknown member", "GET", "/moderation/users/" + uuid.New().String() + "/history", testutil.ModeratorToken(), "", mock, 404, nil},
		{"history: invalid id", "GET", "/moderation/users/nope/history", testutil.ModeratorToken(), "", mock, 400, nil},
		{"history (member)", "GET", history, testutil.UserToken(), "", mock, 403, nil},
		{"history anonymous", "GET", history, "", "", mock, 401, nil},

		{"waiting articles (moderator)", "GET", "/moderation/articles", testutil.ModeratorToken(), "", mock, 200,
			func(t *testing.T, b []byte) {
				if !bytes.Contains(b, []byte("Tome 12")) || !bytes.Contains(b, []byte(`"total":1`)) {
					t.Errorf("waiting articles: %s", b)
				}
			}},
		{"waiting articles (contributor)", "GET", "/moderation/articles", testutil.ContributorToken(), "", mock, 403, nil},
		{"waiting articles anonymous", "GET", "/moderation/articles", "", "", mock, 401, nil},
	})
}

// moderated is what the store received of the last action, and the
// notifications sent.
type moderated struct {
	kind, action, reason string
	target, moderator    uuid.UUID
	notified             []string
}

var (
	moderatedCommentID = uuid.MustParse("e0000000-0000-0000-0000-0000000000c1")
	conflictID         = uuid.MustParse("e0000000-0000-0000-0000-0000000000c9")
)

// moderationMock: contents of authorID; Moderate records into m and answers
// ErrConflict for conflictID, an unknown content answers ErrNotFound.
func moderationMock(m *moderated) *testutil.MockStore {
	known := func(id uuid.UUID) bool {
		return id == articleID || id == reviewID || id == moderatedCommentID || id == conflictID
	}
	return &testutil.MockStore{
		GetArticleFn: func(_ context.Context, id uuid.UUID) (*model.Article, error) {
			if !known(id) {
				return nil, store.ErrNotFound
			}
			return &model.Article{ID: id, ItemID: reviewItemID, AuthorID: authorID, Status: model.ArticlePublished}, nil
		},
		GetReviewFn: func(_ context.Context, id uuid.UUID) (*model.Review, error) {
			if !known(id) {
				return nil, store.ErrNotFound
			}
			return &model.Review{ID: id, ItemID: reviewItemID, UserID: authorID, Visibility: "public", Body: "texte"}, nil
		},
		GetCommentFn: func(_ context.Context, id uuid.UUID) (*model.Comment, error) {
			if !known(id) {
				return nil, store.ErrNotFound
			}
			return &model.Comment{ID: id, TargetKind: model.CommentTargetReview, TargetID: reviewID, AuthorID: authorID, Body: "x"}, nil
		},
		ModerateFn: func(_ context.Context, kind string, target, moderator uuid.UUID, action, reason, _ string) (*model.ModerationResult, error) {
			if target == conflictID {
				return nil, store.ErrConflict
			}
			m.kind, m.target, m.moderator, m.action, m.reason = kind, target, moderator, action, reason
			return &model.ModerationResult{AuthorID: authorID, ItemID: reviewItemID}, nil
		},
		CreateNotificationsFn: func(_ context.Context, users []uuid.UUID, kind string, _ any) error {
			if len(users) != 1 || users[0] != authorID {
				m.notified = append(m.notified, "wrong recipients")
			}
			m.notified = append(m.notified, kind)
			return nil
		},
	}
}

// expect checks the last action and resets what was recorded.
func (m *moderated) expect(kind, action string, target uuid.UUID, notified ...string) func(t *testing.T, b []byte) {
	return func(t *testing.T, _ []byte) {
		t.Helper()
		if m.kind != kind || m.action != action || m.target != target || m.moderator == uuid.Nil {
			t.Errorf("moderated: %+v", *m)
		}
		if len(m.notified) != len(notified) || (len(notified) == 1 && m.notified[0] != notified[0]) {
			t.Errorf("notified %v, want %v", m.notified, notified)
		}
		*m = moderated{}
	}
}

func TestModerationActionRoutes(t *testing.T) {
	m := &moderated{}
	mock := moderationMock(m)
	own := moderationMock(&moderated{})
	own.GetArticleFn = func(_ context.Context, id uuid.UUID) (*model.Article, error) {
		return &model.Article{ID: id, AuthorID: testutil.ModeratorID, Status: model.ArticlePublished}, nil
	}
	own.GetCommentFn = func(_ context.Context, id uuid.UUID) (*model.Comment, error) {
		return &model.Comment{ID: id, TargetKind: model.CommentTargetReview, TargetID: reviewID, AuthorID: testutil.ModeratorID}, nil
	}
	article := "/moderation/articles/" + articleID.String()
	comment := "/moderation/comments/" + moderatedCommentID.String()
	review := "/moderation/reviews/" + reviewID.String()
	reason := `{"reason":" Lien publicitaire ","ground":"terms"}`
	runRouteCases(t, []routeCase{
		// Articles.
		{"hide an article", "POST", article + "/hide", testutil.ModeratorToken(), reason, mock, 204,
			func(t *testing.T, b []byte) {
				if m.reason != "Lien publicitaire" {
					t.Errorf("reason %q", m.reason)
				}
				m.expect(model.ReportTargetArticle, model.ModerationHide, articleID, model.NotifyArticleHidden)(t, b)
			}},
		{"hide an article without a reason", "POST", article + "/hide", testutil.ModeratorToken(), `{"reason":" "}`, mock, 422, nil},
		{"hide my own article", "POST", article + "/hide", testutil.ModeratorToken(), reason, own, 403, nil},
		{"hide an article (member)", "POST", article + "/hide", testutil.UserToken(), reason, mock, 403, nil},
		{"hide an article anonymous", "POST", article + "/hide", "", reason, mock, 401, nil},
		{"restore an article (admin)", "POST", article + "/restore", testutil.AdminToken(), "", mock, 204,
			m.expect(model.ReportTargetArticle, model.ModerationRestore, articleID, model.NotifyArticleRestored)},
		{"restore an article not hidden", "POST", "/moderation/articles/" + conflictID.String() + "/restore", testutil.AdminToken(), "", mock, 409, nil},
		{"restore an unknown article", "POST", "/moderation/articles/" + uuid.New().String() + "/restore", testutil.AdminToken(), "", mock, 404, nil},
		{"restore an article (contributor)", "POST", article + "/restore", testutil.ContributorToken(), "", mock, 403, nil},
		{"restore an article anonymous", "POST", article + "/restore", "", "", mock, 401, nil},
		{"dismiss the reports of an article: author not told", "POST", article + "/dismiss", testutil.ModeratorToken(), "", mock, 204,
			m.expect(model.ReportTargetArticle, model.ModerationDismiss, articleID)},
		{"dismiss the reports of my own article", "POST", article + "/dismiss", testutil.ModeratorToken(), "", own, 403, nil},
		{"dismiss the reports of an article: invalid id", "POST", "/moderation/articles/nope/dismiss", testutil.ModeratorToken(), "", mock, 400, nil},
		{"dismiss the reports of an article anonymous", "POST", article + "/dismiss", "", "", mock, 401, nil},

		// Comments.
		{"hide a comment (member)", "POST", comment + "/hide", testutil.UserToken(), reason, mock, 403, nil},
		{"hide a comment without a reason", "POST", comment + "/hide", testutil.ModeratorToken(), "", mock, 422, nil},
		{"restore a comment", "POST", comment + "/restore", testutil.ModeratorToken(), "", mock, 204,
			m.expect(model.ReportTargetComment, model.ModerationRestore, moderatedCommentID, model.NotifyCommentRestore)},
		{"restore my own comment", "POST", comment + "/restore", testutil.ModeratorToken(), "", own, 403, nil},
		{"restore an unknown comment", "POST", "/moderation/comments/" + uuid.New().String() + "/restore", testutil.ModeratorToken(), "", mock, 404, nil},
		{"restore a comment anonymous", "POST", comment + "/restore", "", "", mock, 401, nil},
		{"dismiss the reports of a comment", "POST", comment + "/dismiss", testutil.AdminToken(), "", mock, 204,
			m.expect(model.ReportTargetComment, model.ModerationDismiss, moderatedCommentID)},
		{"dismiss the reports of a comment twice", "POST", "/moderation/comments/" + conflictID.String() + "/dismiss", testutil.AdminToken(), "", mock, 409, nil},
		{"dismiss the reports of a comment (member)", "POST", comment + "/dismiss", testutil.UserToken(), "", mock, 403, nil},
		{"dismiss the reports of a comment anonymous", "POST", comment + "/dismiss", "", "", mock, 401, nil},

		// Reviews: the successes they lacked.
		{"restore a review", "POST", review + "/restore", testutil.ModeratorToken(), "", mock, 204,
			m.expect(model.ReportTargetReview, model.ModerationRestore, reviewID, model.NotifyReviewRestored)},
		{"dismiss the reports of a review", "POST", review + "/dismiss", testutil.ModeratorToken(), "", mock, 204,
			m.expect(model.ReportTargetReview, model.ModerationDismiss, reviewID)},
	})
}
