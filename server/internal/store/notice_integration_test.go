//go:build integration

package store_test

import (
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Signalements de visiteurs (Phase 8, lot 4) : enregistrés sans compte, suivis par leur jeton, décidés une fois.
func TestNotices(t *testing.T) {
	st := freshStore(t, "colec_test_notices")
	mod, err := st.CreateUser(ctx, "moderatrice", "mod@example.org", "x", model.RoleModerator)
	if err != nil {
		t.Fatal(err)
	}
	notice := func(hash, category, name string) {
		t.Helper()
		if err := st.CreateNotice(ctx, model.NoticeCreate{URL: "https://example.org/u/x", Category: category,
			Explanation: "Contenu illicite à retirer.", Name: name, Email: ""}, hash); err != nil {
			t.Fatal(err)
		}
	}
	notice("hash-a", "harassment", "Dominique")
	notice("hash-b", model.NoticeChildAbuse, "")

	st1, err := st.NoticeStatusByToken(ctx, "hash-b")
	if err != nil || st1.Status != model.ReportOpen || st1.Decision != nil || st1.Category != model.NoticeChildAbuse {
		t.Fatalf("status: %v %+v", err, st1)
	}
	if _, err := st.NoticeStatusByToken(ctx, "inconnu"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown token: %v", err)
	}
	list, total, err := st.ListNotices(ctx, model.ReportOpen, model.Pagination{Page: 1, PerPage: 10})
	if err != nil || total != 2 || len(list) != 2 || list[0].Category != "harassment" || *list[0].Name != "Dominique" || list[1].Name != nil {
		t.Fatalf("open notices, oldest first: %v %d %+v", err, total, list)
	}
	if n, err := st.CountOpenNotices(ctx); err != nil || n != 2 {
		t.Errorf("count: %v %d", err, n)
	}

	decided, err := st.DecideNotice(ctx, list[0].ID, mod.ID, model.NoticeDecision{Status: model.ReportActioned, Decision: "Retiré."})
	if err != nil || decided.Status != model.ReportActioned || decided.DecidedAt == nil {
		t.Fatalf("decide: %v %+v", err, decided)
	}
	if _, err := st.DecideNotice(ctx, list[0].ID, mod.ID, model.NoticeDecision{Status: model.ReportDismissed, Decision: "x"}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("decided twice: %v", err)
	}
	if _, err := st.DecideNotice(ctx, uuid.New(), mod.ID, model.NoticeDecision{Status: model.ReportDismissed, Decision: "x"}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown notice: %v", err)
	}
	if st2, _ := st.NoticeStatusByToken(ctx, "hash-a"); st2.Decision == nil || *st2.Decision != "Retiré." {
		t.Errorf("the notifier reads the decision: %+v", st2)
	}
	all, total, _ := st.ListNotices(ctx, "", model.Pagination{Page: 1, PerPage: 10})
	if total != 2 || all[0].Status != model.ReportOpen {
		t.Errorf("open notices come first: %+v", all)
	}
	if n, _ := st.CountOpenNotices(ctx); n != 1 {
		t.Errorf("count after a decision: %d", n)
	}
}

// Un signalement « illicite » d'un membre passe en tête de la file, avant de plus anciens.
func TestIllegalReportsComeFirst(t *testing.T) {
	st := freshStore(t, "colec_test_illegal_first")
	item, _ := reviewedItem(t, st)
	reporter := member(t, st, "rep", model.RoleUser)
	var reviews []*model.Review
	for _, prefix := range []string{"old", "new"} {
		author := member(t, st, prefix, model.RoleUser)
		rv, err := st.PutReview(ctx, item.ID, author.ID, model.ReviewWrite{Rating: 5, Body: "avis " + prefix, Lang: "fr", Visibility: "public"})
		if err != nil {
			t.Fatal(err)
		}
		reviews = append(reviews, rv)
	}
	for i, reason := range []string{"spam", model.ReportIllegal} {
		if _, err := st.CreateReport(ctx, reporter.ID, model.ReportCreate{TargetKind: "review", TargetID: reviews[i].ID, Reason: reason}); err != nil {
			t.Fatal(err)
		}
	}
	queue, _, err := st.ListModerationQueue(ctx, model.Pagination{Page: 1, PerPage: 10})
	if err != nil || len(queue) != 2 || queue[0].TargetID != reviews[1].ID {
		t.Fatalf("the illegal report must come first: %v %+v", err, queue)
	}
}
