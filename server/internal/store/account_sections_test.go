package store

import (
	"bufio"
	"os"
	"slices"
	"strings"
	"testing"
)

// Phase 8, lot 2: the export of an account (GET /me/export) has a section for
// every table whose column the map of the personal data (testdata/personal_data.txt,
// guard G16) declares exported, and every section is such a table, a table that
// names the member through their collections (lots, share links), or one of the
// two halves of a table split by who reads it (the loans of a borrower, the
// gifts a member received). A column declared exported but forgotten by the
// export fails here; so does a section that the map does not know.
func TestAccountExportCoversPersonalData(t *testing.T) {
	f, err := os.Open("testdata/personal_data.txt")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = f.Close() }()
	exported := map[string]bool{}
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line, _, _ := strings.Cut(sc.Text(), "#")
		entry, reason, ok := strings.Cut(line, "|")
		if !ok {
			continue
		}
		parts := strings.Split(reason, ";")
		export := strings.TrimSpace(parts[len(parts)-1])
		table, _, _ := strings.Cut(strings.TrimSpace(entry), ".")
		if !strings.HasPrefix(export, "non") && !strings.HasPrefix(export, "jamais") {
			exported[table] = true
		}
	}
	if err := sc.Err(); err != nil {
		t.Fatal(err)
	}
	if len(exported) < 15 {
		t.Fatalf("only %d exported tables read: the guard no longer reads the map", len(exported))
	}
	sections := AccountSections()
	for table := range exported {
		if !slices.Contains(sections, table) {
			t.Errorf("%s : déclarée exportée dans testdata/personal_data.txt, sans section dans l'export (accountSections)", table)
		}
	}
	reachedBy := map[string]string{
		"collection_items": "collections", "share_links": "collections",
		"borrowings": "loans", "received_gifts": "gift_reservations",
	}
	for _, s := range sections {
		if table, ok := reachedBy[s]; ok {
			s = table
		}
		if !exported[s] {
			t.Errorf("section %s : aucune colonne exportée de cette table dans testdata/personal_data.txt", s)
		}
	}
}

// Audit S-017: a column that the map declares « ni à l'auteur » — who hid, reviewed or decided — never leaves in the
// export of the author of the content: it is a secret of the section named after its table. The map already said
// « non exporté », meaning the rows of the moderator; the export gave the column all the same with the rows of the
// author, and a moderator among the friends of the member was named by recoupment.
func TestAccountExportHidesModerators(t *testing.T) {
	raw, err := os.ReadFile("testdata/personal_data.txt")
	if err != nil {
		t.Fatal(err)
	}
	n := 0
	for line := range strings.SplitSeq(string(raw), "\n") {
		line, _, _ = strings.Cut(line, "#")
		entry, reason, ok := strings.Cut(line, "|")
		if !ok || !strings.Contains(reason, "ni à l'auteur") {
			continue
		}
		n++
		column := strings.Fields(entry)[0]
		table, col, _ := strings.Cut(column, ".")
		i := slices.IndexFunc(accountSections, func(s accountSection) bool { return s.name == table })
		if i < 0 {
			t.Errorf("%s : aucune section %s dans l'export", column, table)
			continue
		}
		if !slices.Contains(accountSections[i].secret, col) {
			t.Errorf("%s sort dans l'export de l'auteur (section %s) : l'ajouter à ses secrets", column, table)
		}
	}
	if n < 8 {
		t.Fatalf("only %d columns marked « ni à l'auteur »: the guard no longer reads the map", n)
	}
}
