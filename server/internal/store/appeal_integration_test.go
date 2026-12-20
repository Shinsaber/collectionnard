//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Exposé des motifs et contestation d'un masquage (Phase 8, lot 4b ; DSA art. 17 et 20).
func TestModerationAppeals(t *testing.T) {
	st := seededStore(t, "colec_test_appeals") // counts the open appeals of the whole base
	item, rt := reviewedItem(t, st)
	author := member(t, st, "ap_author", model.RoleUser)
	other := member(t, st, "ap_other", model.RoleUser)
	hider := member(t, st, "ap_hider", model.RoleModerator)
	second := member(t, st, "ap_second", model.RoleModerator)
	rv, err := st.PutReview(ctx, item.ID, author.ID, model.ReviewWrite{ReviewTypeID: &rt.ID, Criteria: json.RawMessage(`{"story":2}`),
		Rating: 2, Body: "Un livre écrit par un idiot.", Lang: "fr", Visibility: "public"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.ModerationDecisionOf(ctx, model.ReportTargetReview, rv.ID, author.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("decision of a content never hidden: %v", err)
	}
	if _, err := st.Moderate(ctx, model.ReportTargetReview, rv.ID, hider.ID, model.ModerationHide, "Injure envers l'auteur", model.GroundIllegal); err != nil {
		t.Fatal(err)
	}

	// The author reads the reasons, the ground, the copy; nobody else.
	d, err := st.ModerationDecisionOf(ctx, model.ReportTargetReview, rv.ID, author.ID)
	if err != nil || !d.Hidden || d.Reason != "Injure envers l'auteur" || d.Ground == nil || *d.Ground != model.GroundIllegal ||
		d.Excerpt != "Un livre écrit par un idiot." || d.ItemID == nil || *d.ItemID != item.ID || d.Appeal != nil {
		t.Fatalf("decision: %+v %v", d, err)
	}
	if _, err := st.ModerationDecisionOf(ctx, model.ReportTargetReview, rv.ID, other.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("decision read by another member: %v", err)
	}
	log, _, err := st.ListModerationLog(ctx, model.Pagination{Page: 1, PerPage: 1})
	if err != nil || len(log) != 1 || log[0].Ground == nil || *log[0].Ground != model.GroundIllegal {
		t.Errorf("journal: %+v %v", log, err)
	}

	// One open appeal per content; the moderators read it with the hide it contests.
	ap, err := st.CreateAppeal(ctx, model.ReportTargetReview, rv.ID, author.ID, "C'est une critique du livre.")
	if err != nil || ap.Status != model.AppealOpen {
		t.Fatalf("appeal: %+v %v", ap, err)
	}
	if _, err := st.CreateAppeal(ctx, model.ReportTargetReview, rv.ID, author.ID, "Encore."); !errors.Is(err, store.ErrConflict) {
		t.Errorf("second open appeal: %v", err)
	}
	if n, err := st.CountOpenAppeals(ctx); err != nil || n != 1 {
		t.Errorf("count: %d %v", n, err)
	}
	open, total, err := st.ListAppeals(ctx, model.AppealOpen, model.Pagination{Page: 1, PerPage: 20})
	if err != nil || total != 1 || len(open) != 1 {
		t.Fatalf("list: %d %+v %v", total, open, err)
	}
	got := open[0]
	if got.Author == nil || got.Author.Username != author.Username || got.AuthorID != author.ID || got.HiddenBy != hider.ID ||
		got.Hide == nil || got.Hide.Moderator == nil || got.Hide.Moderator.Username != hider.Username ||
		got.Hide.Ground == nil || !got.Hide.StillHidden || got.Hide.Excerpt != "Un livre écrit par un idiot." {
		t.Errorf("appeal for the moderators: %+v (hide %+v)", got, got.Hide)
	}
	// The author reads their appeal, never who hid nor who decides.
	if d, err := st.ModerationDecisionOf(ctx, model.ReportTargetReview, rv.ID, author.ID); err != nil || d.Appeal == nil ||
		d.Appeal.ID != ap.ID || d.Appeal.Hide != nil || d.Appeal.Author != nil {
		t.Errorf("appeal read by its author: %+v %v", d, err)
	}

	// Granted by another moderator: restored in the same transaction, with its journal entry.
	decided, err := st.DecideAppeal(ctx, ap.ID, second.ID, model.AppealDecision{Outcome: model.AppealOverturned, Decision: "Critique du livre, admise."})
	if err != nil || decided.Status != model.AppealOverturned || decided.Decision == nil || decided.DecidedAt == nil {
		t.Fatalf("overturn: %+v %v", decided, err)
	}
	if r, err := st.GetReview(ctx, rv.ID); err != nil || r.HiddenAt != nil {
		t.Errorf("review after the overturn: %+v %v", r, err)
	}
	if log, _, _ := st.ListModerationLog(ctx, model.Pagination{Page: 1, PerPage: 1}); len(log) != 1 ||
		log[0].Action != model.ModerationRestore || log[0].Reason != "Critique du livre, admise." || log[0].Ground != nil {
		t.Errorf("journal after the overturn: %+v", log)
	}
	if _, err := st.DecideAppeal(ctx, ap.ID, second.ID, model.AppealDecision{Outcome: model.AppealUpheld, Decision: "x"}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("deciding twice: %v", err)
	}

	// Upheld: the content stays hidden.
	hide := func() {
		t.Helper()
		if _, err := st.Moderate(ctx, model.ReportTargetReview, rv.ID, hider.ID, model.ModerationHide, "Injure", model.GroundTerms); err != nil {
			t.Fatal(err)
		}
	}
	hide()
	ap2, err := st.CreateAppeal(ctx, model.ReportTargetReview, rv.ID, author.ID, "Je conteste encore.")
	if err != nil {
		t.Fatal(err)
	}
	if a, err := st.DecideAppeal(ctx, ap2.ID, second.ID, model.AppealDecision{Outcome: model.AppealUpheld, Decision: "Injure confirmée."}); err != nil || a.Status != model.AppealUpheld {
		t.Errorf("uphold: %+v %v", a, err)
	}
	if r, _ := st.GetReview(ctx, rv.ID); r == nil || r.HiddenAt == nil {
		t.Errorf("review after the uphold: %+v", r)
	}

	// A restore outside of the appeal answers the open appeal.
	ap3, err := st.CreateAppeal(ctx, model.ReportTargetReview, rv.ID, author.ID, "Troisième essai, poli.")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.Moderate(ctx, model.ReportTargetReview, rv.ID, second.ID, model.ModerationRestore, "Rétabli à la relecture", ""); err != nil {
		t.Fatal(err)
	}
	if a, err := st.GetAppeal(ctx, ap3.ID); err != nil || a.Status != model.AppealOverturned || a.Decision == nil || *a.Decision != "Rétabli à la relecture" {
		t.Errorf("appeal after a restore: %+v %v", a, err)
	}

	// Deleted by its author since: the appeal can be upheld, not granted.
	hide()
	ap4, err := st.CreateAppeal(ctx, model.ReportTargetReview, rv.ID, author.ID, "Dernier essai, promis.")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.DeleteReview(ctx, item.ID, author.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := st.DecideAppeal(ctx, ap4.ID, second.ID, model.AppealDecision{Outcome: model.AppealOverturned, Decision: "x"}); !errors.Is(err, store.ErrNotHidden) {
		t.Errorf("overturn a deleted content: %v", err)
	}
	if d, err := st.ModerationDecisionOf(ctx, model.ReportTargetReview, rv.ID, author.ID); err != nil || d.Hidden || d.ItemID != nil {
		t.Errorf("decision of a deleted content: %+v %v", d, err)
	}
	if _, err := st.GetAppeal(ctx, ap4.ID); err != nil {
		t.Errorf("appeal of a deleted content: %v", err)
	}
	if _, total, err := st.ListAppeals(ctx, "", model.Pagination{Page: 1, PerPage: 20}); err != nil || total != 4 {
		t.Errorf("all appeals: %d %v", total, err)
	}
}

// Le motif d'une désactivation est gardé pour la connexion, et effacé avec la réactivation.
func TestDisabledReason(t *testing.T) {
	st := freshStore(t, "colec_test_disabled_reason")
	if _, err := st.CreateUser(ctx, "admin_dr", "admin_dr@example.org", "x", model.RoleAdmin); err != nil {
		t.Fatal(err)
	}
	u, err := st.CreateUser(ctx, "membre_dr", "membre_dr@example.org", "x", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	yes, no, why := true, false, "Harcèlement répété."
	if got, err := st.UpdateUser(ctx, u.ID, model.UserUpdate{Disabled: &yes, DisabledReason: &why}); err != nil ||
		got.DisabledAt == nil || got.DisabledReason == nil || *got.DisabledReason != why {
		t.Fatalf("disable: %+v %v", got, err)
	}
	if got, _, err := st.GetUserByUsername(ctx, "membre_dr"); err != nil || got.DisabledReason == nil || *got.DisabledReason != why {
		t.Errorf("reason read at login: %+v %v", got, err)
	}
	if got, err := st.UpdateUser(ctx, u.ID, model.UserUpdate{Disabled: &no}); err != nil || got.DisabledAt != nil || got.DisabledReason != nil {
		t.Errorf("enable: %+v %v", got, err)
	}
}
