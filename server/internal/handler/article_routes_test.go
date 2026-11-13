package handler_test

// Routes of the articles (I-3) and of their threads (I-2): written by their
// author only, a thread open once the article is published (audit Q-012,
// guard G1).

import (
	"bytes"
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// tokenFor signs a token for any member, like the test servers expect.
func tokenFor(t *testing.T, id uuid.UUID, role string) string {
	t.Helper()
	tok, err := middleware.NewAuth(testutil.TestSecret, testutil.TestAccessTTL).GenerateToken(id, role)
	if err != nil {
		t.Fatal(err)
	}
	return tok
}

// articleOf returns a GetArticleFn answering articleID with the given status.
func articleOf(status string, closed bool) func(context.Context, uuid.UUID) (*model.Article, error) {
	return func(_ context.Context, id uuid.UUID) (*model.Article, error) {
		if id != articleID {
			return nil, store.ErrNotFound
		}
		return &model.Article{ID: articleID, ItemID: reviewItemID, AuthorID: authorID, AuthorProfile: "public",
			Author: &model.ReviewAuthor{Username: "camille"}, Status: status, CommentsClosed: closed}, nil
	}
}

func TestArticleWriteRoutes(t *testing.T) {
	type write struct {
		id, author uuid.UUID
		in         model.ArticleWrite
		status     string
	}
	var got write
	var deletedBy uuid.UUID
	mock := &testutil.MockStore{
		UpdateArticleFn: func(_ context.Context, id, author uuid.UUID, in model.ArticleWrite, status string) (*model.Article, error) {
			if id != articleID || author == testutil.AdminID {
				return nil, store.ErrNotFound // not the author's
			}
			got = write{id, author, in, status}
			return &model.Article{ID: id, ItemID: reviewItemID, AuthorID: author, Title: in.Title, URL: in.URL, Status: status}, nil
		},
		DeleteArticleFn: func(_ context.Context, id, author uuid.UUID) error {
			if id != articleID || author != testutil.UserID {
				return store.ErrNotFound
			}
			deletedBy = author
			return nil
		},
	}
	path := "/articles/" + articleID.String()
	body := `{"title":" Tome 13 ","url":"https://example.org/t13","lang":"fr"}`
	runRouteCases(t, []routeCase{
		// Edited by a member, the article waits again for the moderation.
		{"edit (member): pending again", "PUT", path, testutil.UserToken(), body, mock, 200,
			func(t *testing.T, b []byte) {
				if got.author != testutil.UserID || got.status != model.ArticlePending || got.in.Title != "Tome 13" {
					t.Errorf("forwarded: %+v", got)
				}
				if !bytes.Contains(b, []byte(`"mine":true`)) {
					t.Errorf("article: %s", b)
				}
			}},
		{"edit (moderator): published", "PUT", path, testutil.ModeratorToken(), body, mock, 200,
			func(t *testing.T, _ []byte) {
				if got.author != testutil.ModeratorID || got.status != model.ArticlePublished {
					t.Errorf("forwarded: %+v", got)
				}
			}},
		{"edit the article of someone else (admin included)", "PUT", path, testutil.AdminToken(), body, mock, 404, nil},
		{"edit: no title", "PUT", path, testutil.UserToken(), `{"title":"","url":"https://example.org","lang":"fr"}`, mock, 422, nil},
		{"edit: link that is not http(s)", "PUT", path, testutil.UserToken(), `{"title":"x","url":"javascript:alert(1)","lang":"fr"}`, mock, 422, nil},
		{"edit: invalid JSON", "PUT", path, testutil.UserToken(), `{`, mock, 400, nil},
		{"edit anonymous", "PUT", path, "", body, mock, 401, nil},

		{"delete my article", "DELETE", path, testutil.UserToken(), "", mock, 204,
			func(t *testing.T, _ []byte) {
				if deletedBy != testutil.UserID {
					t.Errorf("deleted by %s", deletedBy)
				}
			}},
		{"delete the article of someone else (admin included)", "DELETE", path, testutil.AdminToken(), "", mock, 404, nil},
		{"delete: invalid id", "DELETE", "/articles/nope", testutil.UserToken(), "", mock, 400, nil},
		{"delete anonymous", "DELETE", path, "", "", mock, 401, nil},
	})
}

func TestArticleThreadRoutes(t *testing.T) {
	now := time.Now()
	var created struct {
		kind           string
		target, author uuid.UUID
		body           string
	}
	var notified []uuid.UUID
	var notifiedKind string
	var closedBy uuid.UUID
	var closed *bool
	published := &testutil.MockStore{
		GetArticleFn: articleOf(model.ArticlePublished, false),
		ListCommentsFn: func(_ context.Context, kind string, target, _ uuid.UUID, _ model.Pagination) ([]model.Comment, int, error) {
			if kind != model.CommentTargetArticle || target != articleID {
				t.Errorf("thread %s %s", kind, target)
			}
			return []model.Comment{
				{ID: uuid.New(), AuthorID: authorID, AuthorProfile: "public", Author: &model.ReviewAuthor{Username: "camille"}, Body: "merci"},
				{ID: uuid.New(), AuthorID: uuid.New(), AuthorProfile: "private", Author: &model.ReviewAuthor{Username: "discret"}, Body: "b"},
				{ID: uuid.New(), AuthorID: uuid.New(), AuthorProfile: "public", Author: &model.ReviewAuthor{Username: "parti"}, DeletedAt: &now},
			}, 3, nil
		},
		CreateCommentFn: func(_ context.Context, kind string, target, author uuid.UUID, body string) (*model.Comment, error) {
			created.kind, created.target, created.author, created.body = kind, target, author, body
			return &model.Comment{ID: uuid.New(), TargetKind: kind, TargetID: target, AuthorID: author, Body: body}, nil
		},
		CreateNotificationsFn: func(_ context.Context, users []uuid.UUID, kind string, _ any) error {
			notified, notifiedKind = users, kind
			return nil
		},
		SetArticleCommentsClosedFn: func(_ context.Context, id, user uuid.UUID, c bool) error {
			if id != articleID || user != authorID {
				return store.ErrNotFound // only the author closes their thread
			}
			closedBy, closed = user, &c
			return nil
		},
	}
	pending := &testutil.MockStore{GetArticleFn: articleOf(model.ArticlePending, false)}
	closedThread := &testutil.MockStore{GetArticleFn: articleOf(model.ArticlePublished, true)}
	blocked := &testutil.MockStore{
		GetArticleFn: articleOf(model.ArticlePublished, false),
		IsBlockedFn: func(_ context.Context, blocker, who uuid.UUID) (bool, error) {
			return blocker == authorID && who == testutil.UserID, nil
		},
	}
	authorToken := tokenFor(t, authorID, "user")
	thread := "/articles/" + articleID.String() + "/comments"
	noLeak := func(t *testing.T, b []byte) {
		t.Helper()
		if bytes.Contains(b, []byte("discret")) || bytes.Contains(b, []byte("parti")) {
			t.Errorf("a private or deleted author is named: %s", b)
		}
	}
	runRouteCases(t, []routeCase{
		{"thread of a published article (member)", "GET", thread, testutil.UserToken(), "", published, 200,
			func(t *testing.T, b []byte) {
				noLeak(t, b)
				if !bytes.Contains(b, []byte(`"camille"`)) || !bytes.Contains(b, []byte(`"target_author":true`)) {
					t.Errorf("thread: %s", b)
				}
			}},
		{"thread (anonymous)", "GET", thread, "", "", published, 200, noLeak},
		{"thread (admin): no exception", "GET", thread, testutil.AdminToken(), "", published, 200, noLeak},
		{"thread of an unknown article", "GET", "/articles/" + uuid.New().String() + "/comments", "", "", published, 404, nil},

		{"comment", "POST", thread, testutil.UserToken(), `{"body":"  Bonne nouvelle  "}`, published, 201,
			func(t *testing.T, b []byte) {
				if created.kind != model.CommentTargetArticle || created.target != articleID || created.author != testutil.UserID || created.body != "Bonne nouvelle" {
					t.Errorf("created: %+v", created)
				}
				if notifiedKind != model.NotifyArticleComment || len(notified) != 1 || notified[0] != authorID {
					t.Errorf("notified %v (%s)", notified, notifiedKind)
				}
				var c model.Comment
				if json.Unmarshal(b, &c) != nil || !c.Mine {
					t.Errorf("comment: %s", b)
				}
			}},
		{"comment a pending article", "POST", thread, testutil.UserToken(), `{"body":"x"}`, pending, 404, nil},
		{"comment a closed thread", "POST", thread, testutil.UserToken(), `{"body":"x"}`, closedThread, 409, nil},
		{"comment when the author blocked me", "POST", thread, testutil.UserToken(), `{"body":"x"}`, blocked, 403, nil},
		{"comment: empty body", "POST", thread, testutil.UserToken(), `{"body":"  "}`, published, 422, nil},
		{"comment anonymous", "POST", thread, "", `{"body":"x"}`, published, 401, nil},

		{"close my thread", "POST", thread + "/close", authorToken, "", published, 204,
			func(t *testing.T, _ []byte) {
				if closedBy != authorID || closed == nil || !*closed {
					t.Errorf("closed by %s: %v", closedBy, closed)
				}
			}},
		{"close the thread of someone else", "POST", thread + "/close", testutil.ModeratorToken(), "", published, 404, nil},
		{"close anonymous", "POST", thread + "/close", "", "", published, 401, nil},
		{"reopen my thread", "POST", thread + "/open", authorToken, "", published, 204,
			func(t *testing.T, _ []byte) {
				if closed == nil || *closed {
					t.Errorf("reopened: %v", closed)
				}
			}},
		{"reopen the thread of someone else", "POST", thread + "/open", testutil.UserToken(), "", published, 404, nil},
		{"reopen: invalid id", "POST", "/articles/nope/comments/open", authorToken, "", published, 400, nil},
		{"reopen anonymous", "POST", thread + "/open", "", "", published, 401, nil},

		{"articles of an unknown item", "GET", "/items/" + uuid.New().String() + "/articles", testutil.UserToken(), "", published, 404, nil},
	})
}
