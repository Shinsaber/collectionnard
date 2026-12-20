//go:build integration

package store_test

import (
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Profil signalé, masqué par une mise à l'écart réversible (Phase 8, lot 4c ; décision du 2026-11-21).
func TestHiddenProfiles(t *testing.T) {
	st := seededStore(t, "colec_test_hidden_profiles") // reads the moderation queue of the whole base
	author := member(t, st, "hp_author", model.RoleUser)
	reporter := member(t, st, "hp_reporter", model.RoleUser)
	mod := member(t, st, "hp_mod", model.RoleModerator)
	second := member(t, st, "hp_second", model.RoleModerator)
	if _, err := st.UpdateProfile(ctx, author.ID, model.ProfileUpdate{DisplayName: "Le Furieux", Bio: "Je déteste ce site.",
		Avatar: "/api/v1/uploads/furieux.png", ProfileVisibility: "members"}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.CreateReport(ctx, reporter.ID, model.ReportCreate{TargetKind: model.ReportTargetProfile, TargetID: author.ID,
		Reason: "abusive"}); err != nil {
		t.Fatal(err)
	}
	queue, _, err := st.ListModerationQueue(ctx, model.Pagination{Page: 1, PerPage: 50})
	if err != nil {
		t.Fatal(err)
	}
	i := slices.IndexFunc(queue, func(q model.ModerationItem) bool { return q.TargetID == author.ID })
	if i < 0 || queue[i].Profile == nil || queue[i].Profile.Bio == nil || *queue[i].Profile.Bio != "Je déteste ce site." ||
		queue[i].AuthorID != author.ID || len(queue[i].Reports) != 1 {
		t.Fatalf("queue: %+v", queue)
	}

	// Hidden: the public fields leave users, kept aside; nobody else reads them, the avatar is kept from the purge.
	if _, err := st.Moderate(ctx, model.ReportTargetProfile, author.ID, mod.ID, model.ModerationHide, "Présentation injurieuse", model.GroundTerms); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Moderate(ctx, model.ReportTargetProfile, author.ID, mod.ID, model.ModerationHide, "Encore", model.GroundTerms); !errors.Is(err, store.ErrConflict) {
		t.Errorf("hide a hidden profile: %v", err)
	}
	if u, err := st.GetUserByID(ctx, author.ID); err != nil || u.DisplayName != nil || u.Bio != nil || u.Avatar != nil {
		t.Errorf("public fields after the hide: %+v %v", u, err)
	}
	hidden, err := st.HiddenProfile(ctx, author.ID)
	if err != nil || hidden.DisplayName == nil || *hidden.DisplayName != "Le Furieux" || hidden.Reason != "Présentation injurieuse" {
		t.Fatalf("copy set aside: %+v %v", hidden, err)
	}
	if refs, err := st.ReferencedUploads(ctx); err != nil || !slices.Contains(refs, "furieux.png") {
		t.Errorf("avatar set aside, kept from the purge: %v %v", refs, err)
	}
	if queue, _, _ := st.ListModerationQueue(ctx, model.Pagination{Page: 1, PerPage: 50}); slices.ContainsFunc(queue,
		func(q model.ModerationItem) bool { return q.TargetID == author.ID }) {
		t.Error("the hide closes the reports")
	}
	if log, _, _ := st.ListModerationLog(ctx, model.Pagination{Page: 1, PerPage: 1}); len(log) != 1 || !log[0].StillHidden ||
		!strings.Contains(log[0].Excerpt, "Le Furieux") {
		t.Errorf("journal: %+v", log)
	}

	// While hidden, its holder still edits it: the public fields go to the copy, the rest applies.
	if u, err := st.UpdateProfile(ctx, author.ID, model.ProfileUpdate{DisplayName: "Le Calme", Bio: "J'aime les BD.",
		ProfileVisibility: "public"}); err != nil || u.DisplayName != nil || u.ProfileVisibility != "public" {
		t.Errorf("edit while hidden: %+v %v", u, err)
	}
	if h, _ := st.HiddenProfile(ctx, author.ID); h == nil || h.DisplayName == nil || *h.DisplayName != "Le Calme" || h.Avatar != nil {
		t.Errorf("copy after the edit: %+v", h)
	}
	if export, err := st.ExportAccount(ctx, author.ID); err != nil || !strings.Contains(string(export["hidden_profiles"]), "Le Calme") ||
		strings.Contains(string(export["hidden_profiles"]), "hidden_by") {
		t.Errorf("export: %s %v", export["hidden_profiles"], err)
	}

	// Its holder reads the decision and contests it; granted, the corrected profile comes back.
	d, err := st.ModerationDecisionOf(ctx, model.ReportTargetProfile, author.ID, author.ID)
	if err != nil || !d.Hidden || d.ItemID != nil || !strings.Contains(d.Excerpt, "Le Furieux") {
		t.Fatalf("decision: %+v %v", d, err)
	}
	ap, err := st.CreateAppeal(ctx, model.ReportTargetProfile, author.ID, author.ID, "J'ai corrigé ma présentation.")
	if err != nil {
		t.Fatal(err)
	}
	if appeals, _, err := st.ListAppeals(ctx, model.AppealOpen, model.Pagination{Page: 1, PerPage: 20}); err != nil ||
		len(appeals) != 1 || appeals[0].Hide == nil || !appeals[0].Hide.StillHidden || appeals[0].HiddenBy != mod.ID {
		t.Errorf("appeal for the moderators: %+v %v", appeals, err)
	}
	if _, err := st.DecideAppeal(ctx, ap.ID, second.ID, model.AppealDecision{Outcome: model.AppealOverturned, Decision: "Corrigé."}); err != nil {
		t.Fatal(err)
	}
	u, err := st.GetUserByID(ctx, author.ID)
	if err != nil || u.DisplayName == nil || *u.DisplayName != "Le Calme" || u.Bio == nil || *u.Bio != "J'aime les BD." || u.Avatar != nil {
		t.Errorf("profile restored: %+v %v", u, err)
	}
	if _, err := st.HiddenProfile(ctx, author.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("copy after the restore: %v", err)
	}
	if _, err := st.Moderate(ctx, model.ReportTargetProfile, author.ID, mod.ID, model.ModerationRestore, "", ""); !errors.Is(err, store.ErrConflict) {
		t.Errorf("restore a visible profile: %v", err)
	}

	// The account deleted: its open reports close with it.
	if _, err := st.CreateReport(ctx, reporter.ID, model.ReportCreate{TargetKind: model.ReportTargetProfile, TargetID: author.ID,
		Reason: "spam"}); err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteAccount(ctx, author.ID, true, false); err != nil {
		t.Fatal(err)
	}
	if queue, _, err := st.ListModerationQueue(ctx, model.Pagination{Page: 1, PerPage: 50}); err != nil ||
		slices.ContainsFunc(queue, func(q model.ModerationItem) bool { return q.TargetID == author.ID }) {
		t.Errorf("report of a deleted profile still open: %+v %v", queue, err)
	}
}
