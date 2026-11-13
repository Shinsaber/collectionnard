//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// ownershipType is the Ownership collection type of the `collections` package.
var ownershipType = uuid.MustParse("d0000000-0000-0000-0000-000000000001")

// lentLot creates a collection of a new member with a lot of quantity copies,
// lent of which are on loan.
func lentLot(t *testing.T, username string, quantity, lent int) (*model.User, *model.Collection, *model.CollectionItem) {
	t.Helper()
	owner, err := s.CreateUser(ctx, username, username+"@example.org", "x", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	col, err := s.CreateCollection(ctx, owner.ID, model.CollectionCreate{Name: "Prêts de " + username, CollectionTypeID: ownershipType})
	if err != nil {
		t.Fatal(err)
	}
	lot, err := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: itemDVD,
		Attributes: json.RawMessage(`{"condition":"good"}`), Quantity: &quantity})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: lent, BorrowerName: "Odile"}); err != nil {
		t.Fatal(err)
	}
	return owner, col, lot
}

// An import keeps the invariant "copies on loan <= quantity" and the loans
// themselves: it neither lowers a lot under its loans nor drops a lot on loan
// because the file no longer lists it.
// Audit S-013
func TestImportCollection_KeepsLoans(t *testing.T) {
	owner, col, lot := lentLot(t, "imp_loans", 3, 2)
	// A second lot, without a loan: the import may drop it.
	one := 1
	spare, err := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: itemPilot, Attributes: json.RawMessage(`{}`), Quantity: &one})
	if err != nil {
		t.Fatal(err)
	}
	entry := func(file *model.CollectionExport) int {
		for i := range file.Items {
			if file.Items[i].ID == lot.ID {
				return i
			}
		}
		t.Fatalf("lot %s absent de l'export", lot.ID)
		return -1
	}
	check := func(what string) {
		t.Helper()
		got, err := s.GetCollectionLot(ctx, col.ID, lot.ID)
		if err != nil || got.Quantity != 3 {
			t.Fatalf("%s : le lot prêté doit rester à 3 exemplaires : %+v %v", what, got, err)
		}
		if loans, _, err := s.ListLotLoans(ctx, lot.ID, model.Pagination{Page: 1, PerPage: 20}); err != nil || len(loans) != 1 || loans[0].Quantity != 2 {
			t.Fatalf("%s : le prêt doit rester : %+v %v", what, loans, err)
		}
		if _, err := s.GetCollectionLot(ctx, col.ID, spare.ID); err != nil {
			t.Fatalf("%s : rien ne doit être écrit quand l'import est refusé : %v", what, err)
		}
	}

	// Quantity lowered under the copies on loan.
	file := collectionFile(t, s, col.ID)
	i := entry(file)
	file.Items[i].Quantity = 1
	rep, err := s.ImportCollection(ctx, owner.ID, file, false)
	if err != nil || rep.Applied || len(rep.Errors) != 1 || rep.Errors[0].Index != i || !strings.Contains(rep.Errors[0].Message, "on loan") {
		t.Fatalf("quantité sous les prêts : %v %+v", err, rep)
	}
	check("quantité sous les prêts")

	// Lot on loan missing from the file (and the spare one too, which alone would be dropped).
	file = collectionFile(t, s, col.ID)
	file.Items = nil
	rep, err = s.ImportCollection(ctx, owner.ID, file, false)
	if err != nil || rep.Applied || len(rep.Errors) != 1 || rep.Errors[0].Index != -1 ||
		rep.Errors[0].ID == nil || *rep.Errors[0].ID != lot.ID || !strings.Contains(rep.Errors[0].Message, "on loan") {
		t.Fatalf("lot prêté absent du fichier : %v %+v", err, rep)
	}
	check("lot prêté absent du fichier")

	// Down to the copies on loan, and without the spare lot: accepted.
	file = collectionFile(t, s, col.ID)
	i = entry(file)
	file.Items = []model.CollectionExportItem{file.Items[i]}
	file.Items[0].Quantity = 2
	rep, err = s.ImportCollection(ctx, owner.ID, file, false)
	if err != nil || !rep.Applied || len(rep.Errors) != 0 {
		t.Fatalf("quantité égale aux prêts : %v %+v", err, rep)
	}
	if got, _ := s.GetCollectionLot(ctx, col.ID, lot.ID); got == nil || got.Quantity != 2 {
		t.Errorf("lot ramené à 2 : %+v", got)
	}
	if _, err := s.GetCollectionLot(ctx, col.ID, spare.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("le lot sans prêt absent du fichier est retiré : %v", err)
	}
}

// Confirming a gift takes copies out of the lot: never those on loan.
// Audit S-013
func TestReceiveGift_KeepsLoans(t *testing.T) {
	_, col, lot := lentLot(t, "gift_loans", 2, 2)
	giver, _ := s.CreateUser(ctx, "gift_loans_giver", "gift_loans_giver@example.org", "x", model.RoleUser)
	later := time.Now().AddDate(0, 0, 30).Format("2006-01-02")
	r, err := s.CreateReservation(ctx, lot.ID, giver.ID, 1, later, "")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.HandOverReservation(ctx, r.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.ReceiveGift(ctx, r.ID, nil, nil); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("réception sur un lot entièrement prêté : %v", err)
	}
	if got, err := s.GetCollectionLot(ctx, col.ID, lot.ID); err != nil || got.Quantity != 2 {
		t.Errorf("le lot garde ses exemplaires prêtés : %+v %v", got, err)
	}
}
