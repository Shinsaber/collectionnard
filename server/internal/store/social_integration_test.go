//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// member creates an account named after the test in st.
func member(t *testing.T, st *store.PgStore, prefix string, role string) *model.User {
	t.Helper()
	name := unique(prefix)
	u, err := st.CreateUser(ctx, name, name+"@example.org", "x", role)
	if err != nil {
		t.Fatal(err)
	}
	return u
}

// reviewedItem creates in st an item whose type opens reviews with one
// criterion, and returns it with its review type.
func reviewedItem(t *testing.T, st *store.PgStore) (*model.Item, *model.ReviewType) {
	t.Helper()
	rt, err := st.CreateReviewType(ctx, model.ReviewTypeCreate{Name: unique("soc_rt"),
		AttributesSchema: json.RawMessage(`{"type":"object","properties":{"story":{"type":"integer","minimum":0,"maximum":10}}}`)})
	if err != nil {
		t.Fatal(err)
	}
	it, err := st.CreateItemType(ctx, model.ItemTypeCreate{Name: unique("soc_it"), AttributesSchema: json.RawMessage(`{"type":"object"}`), ReviewTypeID: &rt.ID})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		dropOwnType(st, it.ID)
		_ = st.DeleteReviewType(ctx, rt.ID)
	})
	item, err := st.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
	if err != nil {
		t.Fatal(err)
	}
	return item, rt
}

func TestRecommendations_DeleteAndBlockedBy(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	a, b, d := member(t, s, "rd_a", model.RoleUser), member(t, s, "rd_b", model.RoleUser), member(t, s, "rd_d", model.RoleUser)
	rc, err := s.CreateRecommendation(ctx, b.ID, a.ID, c.a.ID, "")
	if err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteRecommendation(ctx, rc.ID, b.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("only its recipient deletes it: %v", err)
	}
	if err := s.DeleteRecommendation(ctx, rc.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetRecommendation(ctx, rc.ID, a.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("deleted: %v", err)
	}
	if err := s.DeleteRecommendation(ctx, rc.ID, a.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("second delete: %v", err)
	}
	// One cannot recommend to oneself (constraint of the table).
	if _, err := s.CreateRecommendation(ctx, a.ID, a.ID, c.a.ID, ""); err == nil {
		t.Error("recommendation to oneself accepted")
	}

	if got, err := s.BlockedBy(ctx, uuid.Nil); err != nil || got != nil {
		t.Errorf("anonymous reader blocks nobody: %v %v", got, err)
	}
	if got, err := s.BlockedBy(ctx, a.ID); err != nil || len(got) != 0 {
		t.Errorf("nobody blocked yet: %v %v", got, err)
	}
	for _, u := range []*model.User{b, d} {
		if _, err := s.BlockUser(ctx, a.ID, u.ID); err != nil {
			t.Fatal(err)
		}
	}
	got, err := s.BlockedBy(ctx, a.ID)
	want := []uuid.UUID{b.ID, d.ID}
	slices.SortFunc(got, func(x, y uuid.UUID) int { return strings.Compare(x.String(), y.String()) })
	slices.SortFunc(want, func(x, y uuid.UUID) int { return strings.Compare(x.String(), y.String()) })
	if err != nil || !slices.Equal(got, want) {
		t.Errorf("blocked by a: %v, want %v (%v)", got, want, err)
	}
	if got, _ := s.BlockedBy(ctx, b.ID); len(got) != 0 {
		t.Errorf("a block goes one way: %v", got)
	}
	if _, err := s.BlockUser(ctx, a.ID, a.ID); err == nil {
		t.Error("blocking oneself accepted")
	}
}

// The moderation queue shows, for each kind of target, what the moderator
// needs: the content, its item, its review type, its author's record.
func TestModerationQueue_EveryKind(t *testing.T) {
	st := seededStore(t, "colec_test_moderation_kinds") // counts the open reports of the whole base
	item, rt := reviewedItem(t, st)
	author := member(t, st, "mq_author", model.RoleUser)
	reporter := member(t, st, "mq_reporter", model.RoleUser)
	mod := member(t, st, "mq_mod", model.RoleModerator)

	long := strings.Repeat("é", 2100)
	rv, err := st.PutReview(ctx, item.ID, author.ID, model.ReviewWrite{ReviewTypeID: &rt.ID, Criteria: json.RawMessage(`{"story":7}`),
		Rating: 7, Body: long, Lang: "fr", Visibility: "public"})
	if err != nil {
		t.Fatal(err)
	}
	art, err := st.CreateArticle(ctx, item.ID, author.ID, model.ArticleWrite{Title: "Annonce", URL: "https://example.org/a", Lang: "fr"}, model.ArticlePublished)
	if err != nil {
		t.Fatal(err)
	}
	onReview, err := st.CreateComment(ctx, model.CommentTargetReview, rv.ID, author.ID, "sous l'avis")
	if err != nil {
		t.Fatal(err)
	}
	onArticle, err := st.CreateComment(ctx, model.CommentTargetArticle, art.ID, author.ID, "sous l'article")
	if err != nil {
		t.Fatal(err)
	}
	targets := []model.ReportCreate{
		{TargetKind: model.ReportTargetReview, TargetID: rv.ID, Reason: "spoiler"},
		{TargetKind: model.ReportTargetArticle, TargetID: art.ID, Reason: "spam"},
		{TargetKind: model.ReportTargetComment, TargetID: onReview.ID, Reason: "off_topic"},
		{TargetKind: model.ReportTargetComment, TargetID: onArticle.ID, Reason: "other"},
	}
	for _, in := range targets {
		if _, err := st.CreateReport(ctx, reporter.ID, in); err != nil {
			t.Fatal(err)
		}
	}

	queue, total, err := st.ListModerationQueue(ctx, model.Pagination{Page: 1, PerPage: 20})
	if err != nil || total != 4 || len(queue) != 4 {
		t.Fatalf("queue: %d %d %v", total, len(queue), err)
	}
	byTarget := map[uuid.UUID]model.ModerationItem{}
	for _, q := range queue {
		byTarget[q.TargetID] = q
		if q.AuthorID != author.ID || len(q.Reports) != 1 || q.Item == nil || q.Item.ID != item.ID {
			t.Errorf("%s %s: author %s, %d reports, item %+v", q.TargetKind, q.TargetID, q.AuthorID, len(q.Reports), q.Item)
		}
	}
	if q := byTarget[rv.ID]; q.Review == nil || q.ReviewType == nil || q.ReviewType.ID != rt.ID {
		t.Errorf("review: %+v", q)
	}
	if q := byTarget[art.ID]; q.Article == nil || q.Article.ID != art.ID || q.Review != nil {
		t.Errorf("article: %+v", q)
	}
	if q := byTarget[onReview.ID]; q.Comment == nil || q.Review == nil || q.Review.ID != rv.ID {
		t.Errorf("comment of a review: %+v", q)
	}
	if q := byTarget[onArticle.ID]; q.Comment == nil || q.Article == nil || q.Article.ID != art.ID || q.Review != nil {
		t.Errorf("comment of an article: %+v", q)
	}

	// Hide, then restore; what does not apply is ErrConflict, what does not exist ErrNotFound.
	if _, err := st.Moderate(ctx, model.ReportTargetReview, rv.ID, mod.ID, model.ModerationRestore, "", ""); !errors.Is(err, store.ErrConflict) {
		t.Errorf("restore a visible review: %v", err)
	}
	if _, err := st.Moderate(ctx, model.ReportTargetReview, rv.ID, mod.ID, model.ModerationHide, "Divulgâcheur", model.GroundTerms); err != nil {
		t.Fatal(err)
	}
	if res, err := st.Moderate(ctx, model.ReportTargetReview, rv.ID, mod.ID, model.ModerationRestore, "", ""); err != nil || res.AuthorID != author.ID || res.ItemID != item.ID {
		t.Errorf("restore: %+v %v", res, err)
	}
	if got, _ := st.GetReview(ctx, rv.ID); got.HiddenAt != nil {
		t.Errorf("restored review still hidden: %+v", got.HiddenAt)
	}
	if _, err := st.Moderate(ctx, model.ReportTargetReview, rv.ID, mod.ID, "delete", "", ""); !errors.Is(err, store.ErrConflict) {
		t.Errorf("unknown action: %v", err)
	}
	for _, kind := range []string{model.ReportTargetReview, model.ReportTargetComment, model.ReportTargetArticle, "profile"} {
		if _, err := st.Moderate(ctx, kind, uuid.New(), mod.ID, model.ModerationHide, "", model.GroundTerms); !errors.Is(err, store.ErrNotFound) {
			t.Errorf("unknown %s: %v", kind, err)
		}
	}
	// The journal keeps a bounded copy of the content.
	hist, err := st.ModerationHistory(ctx, author.ID)
	if err != nil || len(hist.Entries) != 2 || hist.Recap.HiddenTotal != 1 {
		t.Fatalf("history: %+v %v", hist, err)
	}
	for _, e := range hist.Entries {
		if n := utf8.RuneCountInString(e.Excerpt); n != 2001 || !strings.HasSuffix(e.Excerpt, "…") {
			t.Errorf("excerpt of %s: %d runes", e.Action, n)
		}
		if e.StillHidden {
			t.Errorf("restored: %+v", e)
		}
	}
	if _, err := st.ModerationHistory(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown member: %v", err)
	}

	// Reactions: an unknown review is ErrNotFound; no review, nothing to count.
	if err := st.SetReaction(ctx, uuid.New(), reporter.ID, "funny", true); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("reaction to an unknown review: %v", err)
	}
	counts, mine, err := st.ReactionsOf(ctx, nil, reporter.ID)
	if err != nil || counts == nil || mine == nil || len(counts) != 0 {
		t.Errorf("no review: %v %v %v", counts, mine, err)
	}
}

func TestReviews_Edges(t *testing.T) {
	item, _ := reviewedItem(t, s)
	low, high := member(t, s, "rv_low", model.RoleUser), member(t, s, "rv_high", model.RoleUser)
	reader := member(t, s, "rv_reader", model.RoleUser)
	if _, err := s.PutReview(ctx, uuid.New(), low.ID, model.ReviewWrite{Rating: 5, Lang: "fr", Visibility: "public"}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item: %v", err)
	}
	// A rating out of bounds breaks a constraint: an error, neither 404 nor 409.
	if _, err := s.PutReview(ctx, item.ID, low.ID, model.ReviewWrite{Rating: 11, Lang: "fr", Visibility: "public"}); err == nil || errors.Is(err, store.ErrNotFound) {
		t.Errorf("rating 11: %v", err)
	}
	if _, err := s.GetMyReview(ctx, item.ID, low.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("no review written: %v", err)
	}
	for u, rating := range map[*model.User]float64{low: 3, high: 9} {
		if _, err := s.PutReview(ctx, item.ID, u.ID, model.ReviewWrite{Rating: rating, Body: "avis", Lang: "fr", Visibility: "public"}); err != nil {
			t.Fatal(err)
		}
	}
	list, _, err := s.ListItemReviews(ctx, item.ID, model.ReviewListParams{Viewer: reader.ID, Levels: []string{"members", "public"}, Sort: "rating"},
		model.Pagination{Page: 1, PerPage: 20})
	if err != nil || len(list) != 2 || list[0].UserID != high.ID || list[1].UserID != low.ID {
		t.Errorf("best rated first: %+v %v", list, err)
	}
	if _, err := s.DeleteReview(ctx, item.ID, reader.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("delete a review never written: %v", err)
	}
}

func TestArticlesAndComments_NotFound(t *testing.T) {
	item, _ := reviewedItem(t, s)
	author, other := member(t, s, "ac_author", model.RoleUser), member(t, s, "ac_other", model.RoleUser)
	art, err := s.CreateArticle(ctx, item.ID, author.ID, model.ArticleWrite{Title: "Lien", URL: "https://example.org/l", Lang: "fr"}, model.ArticlePublished)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetArticle(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown article: %v", err)
	}
	if err := s.SetArticleCommentsClosed(ctx, art.ID, other.ID, true); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("close the thread of another's article: %v", err)
	}
	if err := s.DeleteArticle(ctx, art.ID, other.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("delete another's article: %v", err)
	}
	// An URL without http(s) breaks a constraint of the table.
	if _, err := s.CreateArticle(ctx, item.ID, author.ID, model.ArticleWrite{Title: "Lien", URL: "ftp://example.org", Lang: "fr"}, model.ArticlePending); err == nil {
		t.Error("ftp link accepted")
	}
	c, err := s.CreateComment(ctx, model.CommentTargetArticle, art.ID, other.ID, "merci")
	if err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteComment(ctx, c.ID, author.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("delete another's comment: %v", err)
	}
	if err := s.DeleteComment(ctx, uuid.New(), other.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("delete an unknown comment: %v", err)
	}
	if _, err := s.GetComment(ctx, c.ID); err != nil {
		t.Errorf("the comment stays: %v", err)
	}
	if err := s.DeleteArticle(ctx, art.ID, author.ID); err != nil {
		t.Fatal(err)
	}
}

func TestProposal_Update(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	author, mod := member(t, s, "pu_author", model.RoleUser), member(t, s, "pu_mod", model.RoleContributor)
	payload := &model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion, Items: []model.ExportItem{
		{ID: c.a.ID, ItemTypeID: c.itemType, Attributes: json.RawMessage(`{"title":"corrigé"}`)}}}
	p, err := s.CreateProposal(ctx, author.ID, model.ProposalInput{Kind: model.ProposalCatalog, Title: "Brouillon", Description: "d", Payload: payload})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreateProposal(ctx, author.ID, model.ProposalInput{Kind: model.ProposalCatalog, Title: "x", ItemID: new(uuid.New())}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("create on an unknown item: %v", err)
	}

	// The content of a draft is replaced, the empty description cleared.
	up, err := s.UpdateProposal(ctx, p.ID, model.ProposalInput{Title: "Correction", Payload: payload, ItemID: &c.a.ID})
	if err != nil || up.Title != "Correction" || up.Description != nil || up.Payload == nil || up.ItemID == nil || *up.ItemID != c.a.ID {
		t.Fatalf("update: %+v %v", up, err)
	}
	if up, err = s.UpdateProposal(ctx, p.ID, model.ProposalInput{Title: "Sans charge", Description: "plus tard"}); err != nil || up.Payload != nil || up.ItemID != nil || up.Description == nil || *up.Description != "plus tard" {
		t.Errorf("payload removed: %+v %v", up, err)
	}
	if _, err := s.UpdateProposal(ctx, p.ID, model.ProposalInput{Title: "x", ItemID: new(uuid.New())}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item: %v", err)
	}
	// No editable proposal of that id: ErrConflict (the handler has read the proposal first).
	if _, err := s.UpdateProposal(ctx, uuid.New(), model.ProposalInput{Title: "x"}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("no draft of that id: %v", err)
	}

	// Pending: frozen; sent back for changes: editable again, not decided.
	if p, err = s.SubmitProposal(ctx, p.ID, nil); err != nil || p.Status != model.ProposalPending || p.Base != nil {
		t.Fatalf("submit without base: %+v %v", p, err)
	}
	if _, err := s.UpdateProposal(ctx, p.ID, model.ProposalInput{Title: "trop tard"}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("update a pending proposal: %v", err)
	}
	back, err := s.ReviewProposal(ctx, p.ID, model.ProposalChangesRequested, mod.ID, "préciser")
	if err != nil || back.Status != model.ProposalChangesRequested || back.DecidedAt != nil || back.Reviewer == nil || back.ReviewComment == nil || *back.ReviewComment != "préciser" {
		t.Fatalf("changes requested: %+v %v", back, err)
	}
	if up, err := s.UpdateProposal(ctx, p.ID, model.ProposalInput{Title: "Précisé", Payload: payload}); err != nil || up.Status != model.ProposalChangesRequested {
		t.Errorf("update after changes requested: %+v %v", up, err)
	}
	if _, err := s.ReviewProposal(ctx, uuid.New(), model.ProposalRejected, mod.ID, ""); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("decide an unknown proposal: %v", err)
	}

	list, total, err := s.ListProposals(ctx, model.ProposalFilter{AuthorID: &author.ID, Status: model.ProposalChangesRequested}, model.Pagination{Page: 1, PerPage: 20})
	if err != nil || total != 1 || len(list) != 1 || list[0].ID != p.ID {
		t.Errorf("by author and status: %d %+v %v", total, list, err)
	}
	if _, total, _ := s.ListProposals(ctx, model.ProposalFilter{AuthorID: &author.ID, Status: model.ProposalPending}, model.Pagination{Page: 1, PerPage: 20}); total != 0 {
		t.Errorf("no pending one: %d", total)
	}
	if _, err := s.GetProposal(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown proposal: %v", err)
	}
	if _, err := s.CreateProposalComment(ctx, uuid.New(), mod.ID, "?"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("comment on an unknown proposal: %v", err)
	}
	if got, total, err := s.ListProposalComments(ctx, p.ID, model.Pagination{Page: 1, PerPage: 20}); err != nil || got == nil || len(got) != 0 || total != 0 {
		t.Errorf("no comment yet: %v %v", got, err)
	}
	// Audit S-040: read by pages, and everyone who wrote is told of the next message, whatever the page.
	for i, by := range []uuid.UUID{author.ID, mod.ID, author.ID} {
		c, err := s.CreateProposalComment(ctx, p.ID, by, strconv.Itoa(i))
		if err != nil || c.AuthorID != by || c.Body != strconv.Itoa(i) || c.Author.Username == "" {
			t.Fatalf("comment %d: %+v %v", i, c, err)
		}
	}
	if got, total, err := s.ListProposalComments(ctx, p.ID, model.Pagination{Page: 2, PerPage: 2}); err != nil || total != 3 || len(got) != 1 || got[0].Body != "2" {
		t.Errorf("second page: %+v, %d, %v", got, total, err)
	}
	if ids, err := s.ProposalCommenters(ctx, p.ID); err != nil || len(ids) != 2 || !slices.Contains(ids, author.ID) || !slices.Contains(ids, mod.ID) {
		t.Errorf("commenters: %v %v", ids, err)
	}
	if _, err := s.WithdrawProposal(ctx, p.ID); err != nil {
		t.Fatal(err)
	}
}
