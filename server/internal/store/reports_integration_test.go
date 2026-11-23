//go:build integration

package store_test

import (
	"encoding/json"
	"testing"

	"github.com/shinsaber/colec/internal/model"
)

// A report does not outlive its target: once the content is gone (deleted by
// its author, or with its item) no moderation action can close it, the queue
// would keep it for ever and its badge would never come back to zero. A report
// closed that way is not a report the moderation dismissed: it does not count
// against the reporter.
// Audit Q-013
func TestReports_ClosedWithTheirTarget(t *testing.T) {
	it, _ := s.CreateItemType(ctx, model.ItemTypeCreate{Name: "TestReportsGone", AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	rt, _ := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: "TestReportsGoneReview"})
	if _, err := s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true, Value: &rt.ID}}); err != nil {
		t.Fatal(err)
	}
	item, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
	author, _ := s.CreateUser(ctx, "gone_author", "gone_author@example.org", "x", model.RoleUser)
	other, _ := s.CreateUser(ctx, "gone_other", "gone_other@example.org", "x", model.RoleUser)
	reporter, err := s.CreateUser(ctx, "gone_reporter", "gone_reporter@example.org", "x", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	base, err := s.CountModerationQueue(ctx)
	if err != nil {
		t.Fatal(err)
	}
	// open: the targets with an open report, beyond those other tests left.
	open := func(what string, want int) {
		t.Helper()
		n, err := s.CountModerationQueue(ctx)
		if err != nil || n-base != want {
			t.Fatalf("%s : %d signalement(s) ouvert(s), attendu %d (%v)", what, n-base, want, err)
		}
	}
	report := func(kind string, id any) {
		t.Helper()
		in := model.ReportCreate{TargetKind: kind, Reason: "spam"}
		switch v := id.(type) {
		case *model.Review:
			in.TargetID = v.ID
		case *model.Comment:
			in.TargetID = v.ID
		case *model.Article:
			in.TargetID = v.ID
		}
		if _, err := s.CreateReport(ctx, reporter.ID, in); err != nil {
			t.Fatal(err)
		}
	}
	write := model.ReviewWrite{Rating: 5, Body: "avis signalé", Lang: "fr", Visibility: "public"}

	// A review deleted by its author.
	rv, err := s.PutReview(ctx, item.ID, author.ID, write)
	if err != nil {
		t.Fatal(err)
	}
	report("review", rv)
	open("avis signalé", 1)
	if _, err := s.DeleteReview(ctx, item.ID, author.ID); err != nil {
		t.Fatal(err)
	}
	open("avis supprimé par son auteur", 0)

	// An article deleted by its author.
	art, err := s.CreateArticle(ctx, item.ID, author.ID, model.ArticleWrite{Title: "Signalé", URL: "https://example.org/x", Lang: "fr"}, model.ArticlePublished)
	if err != nil {
		t.Fatal(err)
	}
	report("article", art)
	open("article signalé", 1)
	if err := s.DeleteArticle(ctx, art.ID, author.ID); err != nil {
		t.Fatal(err)
	}
	open("article supprimé par son auteur", 0)

	// A comment: the last of its thread is erased, one followed by another becomes a trace.
	rv, _ = s.PutReview(ctx, item.ID, author.ID, write)
	last, err := s.CreateComment(ctx, "review", rv.ID, other.ID, "dernier du fil")
	if err != nil {
		t.Fatal(err)
	}
	report("comment", last)
	open("commentaire signalé", 1)
	if err := s.DeleteComment(ctx, last.ID, other.ID); err != nil {
		t.Fatal(err)
	}
	open("commentaire effacé", 0)
	first, _ := s.CreateComment(ctx, "review", rv.ID, other.ID, "premier")
	reply, _ := s.CreateComment(ctx, "review", rv.ID, author.ID, "réponse")
	report("comment", first)
	if err := s.DeleteComment(ctx, first.ID, other.ID); err != nil {
		t.Fatal(err)
	}
	open("commentaire devenu une trace", 0)

	// The item goes, with its reviews and their threads.
	report("review", rv)
	report("comment", reply)
	open("avis et commentaire signalés", 2)
	if err := s.DeleteItem(ctx, item.ID); err != nil {
		t.Fatal(err)
	}
	open("item supprimé", 0)

	if recap, err := s.ModerationRecap(ctx, reporter.ID); err != nil || recap.Dismissed90d != 0 {
		t.Errorf("un signalement clos avec sa cible n'est pas classé sans suite par la modération : %+v %v", recap, err)
	}
}
