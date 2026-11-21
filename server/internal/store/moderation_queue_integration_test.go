//go:build integration

package store_test

import (
	"context"
	"encoding/json"
	"reflect"
	"slices"
	"sync/atomic"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// queryCounter counts the statements a store sends (pgx.QueryTracer).
type queryCounter struct{ n atomic.Int64 }

func (c *queryCounter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	c.n.Add(1)
	return ctx
}

func (*queryCounter) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// countingStore gives a test a copy of the seeded database of its own, behind
// a store that counts the queries it sends.
func countingStore(t *testing.T, name string) (*store.PgStore, *queryCounter) {
	t.Helper()
	cfg, err := pgxpool.ParseConfig(createDatabase(t, name, seedDBName))
	if err != nil {
		t.Fatal(err)
	}
	counter := &queryCounter{}
	cfg.ConnConfig.Tracer = counter
	st, err := store.NewPgStoreFromConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(st.Close)
	return st, counter
}

// maxQueueQueries bounds the queries of a page of the moderation queue,
// whatever its size (audit Q-015).
const maxQueueQueries = 12

// moderationEntry builds an entry of the queue one target at a time, with the
// getters, as the store did before audit Q-015: the reference the batched
// queue must give back, its reports aside.
func moderationEntry(t *testing.T, st *store.PgStore, kind string, id uuid.UUID) model.ModerationItem {
	t.Helper()
	it := model.ModerationItem{TargetKind: kind, TargetID: id}
	itemOf := func(id uuid.UUID) {
		if item, err := st.GetItem(ctx, id); err == nil {
			it.Item = item
		}
	}
	reviewID := uuid.Nil
	switch kind {
	case model.ReportTargetReview:
		reviewID = id
	case model.ReportTargetArticle:
		if a, err := st.GetArticle(ctx, id); err == nil {
			it.Article, it.AuthorID = a, a.AuthorID
			itemOf(a.ItemID)
		}
	case model.ReportTargetComment:
		if c, err := st.GetComment(ctx, id); err == nil {
			it.Comment, it.AuthorID = c, c.AuthorID
			if c.TargetKind == model.CommentTargetReview {
				reviewID = c.TargetID
			} else if a, err := st.GetArticle(ctx, c.TargetID); err == nil {
				it.Article = a
				itemOf(a.ItemID)
			}
		}
	}
	if reviewID != uuid.Nil {
		if r, err := st.GetReview(ctx, reviewID); err == nil {
			it.Review = r
			if kind == model.ReportTargetReview {
				it.AuthorID = r.UserID
			}
			if r.ReviewTypeID != nil {
				if rt, err := st.GetReviewType(ctx, *r.ReviewTypeID); err == nil {
					it.ReviewType = rt
				}
			}
			itemOf(r.ItemID)
		}
	}
	if it.AuthorID != uuid.Nil {
		recap, err := st.ModerationRecap(ctx, it.AuthorID)
		if err != nil {
			t.Fatal(err)
		}
		it.AuthorRecap = *recap
	}
	return it
}

// Audit Q-015: a page of the moderation queue is loaded in a bounded number of
// queries, whatever its size, and gives back what the target-by-target loading
// gave: reviews (with or without a review type), comments of a review or of an
// article, articles, and targets gone or never known (no author, no recap).
func TestModerationQueue_BatchedQueries(t *testing.T) {
	st, queries := countingStore(t, "colec_test_moderation_batch") // counts the open reports of the whole base
	itemA, rtA := reviewedItem(t, st)
	itemB, _ := reviewedItem(t, st)
	tagged, err := st.CreateItem(ctx, model.ItemCreate{ItemTypeID: itemA.ItemTypeID, Attributes: json.RawMessage(`{}`),
		Tags: []string{"zeta", "alpha"}})
	if err != nil {
		t.Fatal(err)
	}
	authors := []*model.User{member(t, st, "mq_author", model.RoleUser), member(t, st, "mq_author", model.RoleUser),
		member(t, st, "mq_author", model.RoleUser)}
	reporters := []*model.User{member(t, st, "mq_reporter", model.RoleUser), member(t, st, "mq_reporter", model.RoleUser)}
	mod := member(t, st, "mq_mod", model.RoleModerator)

	var reviews, articles, reviewComments, articleComments []uuid.UUID
	review := func(item *model.Item, author *model.User, typed bool) {
		in := model.ReviewWrite{Rating: 6, Body: "avis", Lang: "fr", Visibility: "public"}
		if typed {
			in.ReviewTypeID, in.Criteria = &rtA.ID, json.RawMessage(`{"story":6}`)
		}
		rv, err := st.PutReview(ctx, item.ID, author.ID, in)
		if err != nil {
			t.Fatal(err)
		}
		reviews = append(reviews, rv.ID)
	}
	for _, a := range authors {
		review(itemA, a, true)
	}
	review(tagged, authors[0], true)
	review(tagged, authors[1], true)
	review(itemB, authors[2], false) // no review type
	for i, item := range []*model.Item{itemA, itemB, tagged} {
		art, err := st.CreateArticle(ctx, item.ID, authors[i].ID,
			model.ArticleWrite{Title: "Annonce", URL: "https://example.org/a", Lang: "fr"}, model.ArticlePublished)
		if err != nil {
			t.Fatal(err)
		}
		articles = append(articles, art.ID)
	}
	comment := func(kind string, target uuid.UUID, author *model.User) uuid.UUID {
		c, err := st.CreateComment(ctx, kind, target, author.ID, "commentaire")
		if err != nil {
			t.Fatal(err)
		}
		return c.ID
	}
	for i := range 5 {
		reviewComments = append(reviewComments, comment(model.CommentTargetReview, reviews[i], authors[(i+1)%3]))
	}
	for i := range 3 {
		articleComments = append(articleComments, comment(model.CommentTargetArticle, articles[i], authors[(i+2)%3]))
	}

	// authors[0] has a hidden comment and a dismissed report; reporters[1] a
	// dismissed report: their records are not empty.
	hidden := comment(model.CommentTargetReview, reviews[1], authors[0])
	dismissed := comment(model.CommentTargetReview, reviews[0], authors[1])
	for _, rep := range []struct {
		by     *model.User
		target uuid.UUID
	}{{reporters[0], hidden}, {authors[0], dismissed}, {reporters[1], dismissed}} {
		if _, err := st.CreateReport(ctx, rep.by.ID, model.ReportCreate{TargetKind: model.ReportTargetComment, TargetID: rep.target, Reason: "other"}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := st.Moderate(ctx, model.ReportTargetComment, hidden, mod.ID, model.ModerationHide, "Hors sujet", model.GroundTerms); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Moderate(ctx, model.ReportTargetComment, dismissed, mod.ID, model.ModerationDismiss, "", ""); err != nil {
		t.Fatal(err)
	}

	// Twenty targets, the kinds mixed in the order of their first report.
	type target struct {
		kind string
		id   uuid.UUID
	}
	var targets []target
	unknown := []uuid.UUID{uuid.New(), uuid.New(), uuid.New()} // gone, or never known
	pools := []struct {
		kind string
		ids  []uuid.UUID
	}{
		{model.ReportTargetReview, reviews},
		{model.ReportTargetComment, reviewComments},
		{model.ReportTargetArticle, articles},
		{model.ReportTargetComment, articleComments},
		{model.ReportTargetReview, unknown[:1]},
		{model.ReportTargetComment, unknown[1:2]},
		{model.ReportTargetArticle, unknown[2:]},
	}
	for round := range len(reviews) {
		for _, p := range pools {
			if round < len(p.ids) {
				targets = append(targets, target{p.kind, p.ids[round]})
			}
		}
	}
	if len(targets) != 20 {
		t.Fatalf("%d targets", len(targets))
	}
	reportsOf := map[uuid.UUID][]uuid.UUID{}
	for i, tg := range targets {
		by := []*model.User{reporters[0]}
		if i%3 == 0 {
			by = append(by, reporters[1])
		}
		for _, u := range by {
			rep, err := st.CreateReport(ctx, u.ID, model.ReportCreate{TargetKind: tg.kind, TargetID: tg.id, Reason: "spam"})
			if err != nil {
				t.Fatal(err)
			}
			reportsOf[tg.id] = append(reportsOf[tg.id], rep.ID)
		}
	}

	queries.n.Store(0)
	queue, total, err := st.ListModerationQueue(ctx, model.Pagination{Page: 1, PerPage: 20})
	n := queries.n.Load()
	if err != nil || total != len(targets) || len(queue) != len(targets) {
		t.Fatalf("queue: %d %d %v", total, len(queue), err)
	}
	t.Logf("a page of %d targets: %d queries", len(queue), n)
	if n > maxQueueQueries {
		t.Errorf("a page of %d targets takes %d queries, want at most %d", len(queue), n, maxQueueQueries)
	}

	usernames := map[uuid.UUID]string{reporters[0].ID: reporters[0].Username, reporters[1].ID: reporters[1].Username}
	for i, q := range queue {
		if tg := targets[i]; q.TargetKind != tg.kind || q.TargetID != tg.id {
			t.Fatalf("entry %d: %s %s, want %s %s (oldest report first)", i, q.TargetKind, q.TargetID, tg.kind, tg.id)
		}
		var got []uuid.UUID
		for _, rep := range q.Reports {
			got = append(got, rep.ID)
			wantDismissed := 0
			if rep.ReporterID == reporters[1].ID {
				wantDismissed = 1
			}
			if rep.Status != model.ReportOpen || rep.TargetID != q.TargetID || rep.Reporter == nil ||
				rep.Reporter.Username != usernames[rep.ReporterID] || rep.ReporterDismissed != wantDismissed {
				t.Errorf("%s %s: report %+v", q.TargetKind, q.TargetID, rep)
			}
		}
		want := slices.Clone(reportsOf[q.TargetID])
		slices.SortFunc(got, func(a, b uuid.UUID) int { return slices.Compare(a[:], b[:]) })
		slices.SortFunc(want, func(a, b uuid.UUID) int { return slices.Compare(a[:], b[:]) })
		if !slices.Equal(got, want) {
			t.Errorf("%s %s: reports %v, want %v", q.TargetKind, q.TargetID, got, want)
		}
		ref := moderationEntry(t, st, q.TargetKind, q.TargetID)
		ref.Reports = q.Reports
		if !reflect.DeepEqual(q, ref) {
			gotJSON, _ := json.Marshal(q)
			wantJSON, _ := json.Marshal(ref)
			t.Errorf("%s %s differs from the one-by-one loading:\n got %s\nwant %s", q.TargetKind, q.TargetID, gotJSON, wantJSON)
		}
	}

	// What the reference itself gives, spelled out on a few entries.
	byTarget := map[uuid.UUID]model.ModerationItem{}
	for _, q := range queue {
		byTarget[q.TargetID] = q
	}
	if q := byTarget[reviews[0]]; q.AuthorID != authors[0].ID || q.ReviewType == nil || q.ReviewType.ID != rtA.ID ||
		q.AuthorRecap != (model.ModerationRecap{Hidden90d: 1, HiddenTotal: 1, Dismissed90d: 1}) {
		t.Errorf("review of authors[0]: %+v", q)
	}
	if q := byTarget[reviews[3]]; q.Item == nil || len(q.Item.Tags) != 2 || q.Item.Tags[0].Name != "alpha" {
		t.Errorf("tags of the item: %+v", q.Item)
	}
	if q := byTarget[reviews[5]]; q.Review == nil || q.ReviewType != nil || q.Item == nil || q.Item.ID != itemB.ID {
		t.Errorf("review without a review type: %+v", q)
	}
	if q := byTarget[articleComments[1]]; q.Comment == nil || q.Article == nil || q.Article.ID != articles[1] || q.Review != nil || q.Item == nil || q.Item.ID != itemB.ID {
		t.Errorf("comment of an article: %+v", q)
	}
	for _, id := range unknown {
		if q := byTarget[id]; q.AuthorID != uuid.Nil || q.Review != nil || q.Comment != nil || q.Article != nil || q.Item != nil ||
			q.AuthorRecap != (model.ModerationRecap{}) || len(q.Reports) == 0 {
			t.Errorf("unknown %s: %+v", q.TargetKind, q)
		}
	}

	// Page after page, the same order, each page bounded as well.
	var paged []model.ModerationItem
	for page := 1; page <= 3; page++ {
		queries.n.Store(0)
		part, _, err := st.ListModerationQueue(ctx, model.Pagination{Page: page, PerPage: 7})
		if err != nil {
			t.Fatal(err)
		}
		if n := queries.n.Load(); n > maxQueueQueries {
			t.Errorf("page %d of 7 targets takes %d queries", page, n)
		}
		paged = append(paged, part...)
	}
	if !reflect.DeepEqual(paged, queue) {
		t.Errorf("pages of 7 differ from the page of 20")
	}
}
