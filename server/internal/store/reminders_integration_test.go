//go:build integration

package store_test

import (
	"testing"
	"time"

	"github.com/shinsaber/colec/internal/model"
)

// A pass of the reminders takes a bounded number of rows, the oldest first:
// the three queries had no LIMIT.
// Audit Q-018
func TestReminderQueries_AreBounded(t *testing.T) {
	// Two loans past their due date.
	_, _, lent := lentLot(t, "remind_loans", 5, 1)
	for _, due := range []string{"2000-01-03", "2000-01-02"} {
		if _, err := s.CreateLoan(ctx, lent.ID, model.LoanInput{Quantity: 1, BorrowerName: "Odile", LentAt: "2000-01-01", DueAt: &due}); err != nil {
			t.Fatal(err)
		}
	}
	all, err := s.OverdueLoans(ctx, 100)
	if err != nil || len(all) < 2 {
		t.Fatalf("prêts en retard : %d %v", len(all), err)
	}
	one, err := s.OverdueLoans(ctx, 1)
	if err != nil || len(one) != 1 || one[0].ID != all[0].ID {
		t.Errorf("un seul prêt, le plus ancien : %d %v", len(one), err)
	}

	// Two reservations whose due date comes within the notice.
	lot, giver := wishLot(t, "remind_gifts", 5)
	soon := time.Now().AddDate(0, 0, 1).Format("2006-01-02")
	for range 2 {
		if _, err := s.CreateReservation(ctx, lot.ID, giver.ID, 1, soon, ""); err != nil {
			t.Fatal(err)
		}
	}
	if all, err := s.ExpiringReservations(ctx, 100); err != nil || len(all) < 2 {
		t.Fatalf("réservations bientôt échues : %d %v", len(all), err)
	}
	if one, err := s.ExpiringReservations(ctx, 1); err != nil || len(one) != 1 {
		t.Errorf("une seule réservation bientôt échue : %d %v", len(one), err)
	}

	// Their lot leaves the list.
	if err := s.RemoveCollectionItem(ctx, lot.CollectionID, lot.ID); err != nil {
		t.Fatal(err)
	}
	if all, err := s.LeftReservations(ctx, 100); err != nil || len(all) < 2 {
		t.Fatalf("réservations dont le lot est parti : %d %v", len(all), err)
	}
	if one, err := s.LeftReservations(ctx, 1); err != nil || len(one) != 1 {
		t.Errorf("une seule réservation dont le lot est parti : %d %v", len(one), err)
	}
}

// The loans of a lot come by pages, in progress first, with their total.
// Audit Q-020
func TestListLotLoans_Paginated(t *testing.T) {
	_, _, lot := lentLot(t, "page_loans", 5, 1)
	returned := "2000-01-05"
	for _, lentAt := range []string{"2000-01-01", "2000-01-02"} {
		l, err := s.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: 1, BorrowerName: "Basile", LentAt: lentAt})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := s.UpdateLoan(ctx, l.ID, model.LoanInput{Quantity: 1, BorrowerName: "Basile", LentAt: lentAt, ReturnedAt: &returned}); err != nil {
			t.Fatal(err)
		}
	}
	first, total, err := s.ListLotLoans(ctx, lot.ID, model.Pagination{Page: 1, PerPage: 2})
	if err != nil || total != 3 || len(first) != 2 || first[0].ReturnedAt != nil || first[1].ReturnedAt == nil || first[1].LentAt != "2000-01-02" {
		t.Fatalf("page 1 : en cours, puis le rendu le plus récent : %d sur %d, %+v %v", len(first), total, first, err)
	}
	second, total, err := s.ListLotLoans(ctx, lot.ID, model.Pagination{Page: 2, PerPage: 2})
	if err != nil || total != 3 || len(second) != 1 || second[0].LentAt != "2000-01-01" {
		t.Fatalf("page 2 : %d sur %d, %+v %v", len(second), total, second, err)
	}
}
