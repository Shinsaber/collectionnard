package guard

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

const list = `# Écarts connus.
GET   /a  sans test | Q-012
POST /b sans refus  | Q-012   # commentaire de fin de ligne

`

func TestParse(t *testing.T) {
	e, err := parse("liste.txt", strings.NewReader(list))
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"GET /a sans test": "Q-012", "POST /b sans refus": "Q-012"}
	if e.Len() != 2 || !reflect.DeepEqual(e.reasons, want) {
		t.Errorf("got %v", e.reasons)
	}
	if got := e.Reason("GET  /a sans test"); got != "Q-012" {
		t.Errorf("Reason of a listed entry, spacing aside: %q", got)
	}
	if got := e.Reason("GET /c"); got != "" {
		t.Errorf("Reason of an entry not listed: %q", got)
	}
	for name, bad := range map[string]string{
		"sans raison":  "GET /a sans test\n",
		"raison vide":  "GET /a sans test |  \n",
		"sans écart":   " | Q-012\n",
		"en double":    "GET /a | Q-012\nGET  /a | Q-013\n",
		"ligne 3 dite": "GET /a | Q-012\n\nGET /b\n",
	} {
		if _, err := parse("liste.txt", strings.NewReader(bad)); err == nil {
			t.Errorf("%s: expected an error", name)
		} else if name == "ligne 3 dite" && !strings.Contains(err.Error(), "liste.txt:3") {
			t.Errorf("%s: error does not name the line: %v", name, err)
		}
	}
}

func TestDiff(t *testing.T) {
	e, err := parse("liste.txt", strings.NewReader(list))
	if err != nil {
		t.Fatal(err)
	}
	if msgs := e.Diff([]string{"POST /b sans refus", "GET /a   sans test", "GET /a sans test"}); len(msgs) != 0 {
		t.Errorf("list and code agree, got %v", msgs)
	}
	// Un écart corrigé (/b) laisse une entrée inutile ; un nouvel écart (/c) n'est pas listé.
	msgs := e.Diff([]string{"GET /a sans test", "GET /c sans test"})
	if len(msgs) != 2 ||
		!strings.HasPrefix(msgs[0], "GET /c sans test — écart non listé") ||
		!strings.HasPrefix(msgs[1], "POST /b sans refus — entrée devenue inutile : la retirer de liste.txt") {
		t.Errorf("got %v", msgs)
	}
}

// fakeT records what a guard reports.
type fakeT struct{ errors, fatals []string }

func (f *fakeT) Helper() {}
func (f *fakeT) Errorf(format string, args ...any) {
	f.errors = append(f.errors, fmt.Sprintf(format, args...))
}
func (f *fakeT) Fatalf(format string, args ...any) {
	f.fatals = append(f.fatals, fmt.Sprintf(format, args...))
}

func TestCheck(t *testing.T) {
	file := filepath.Join(t.TempDir(), "liste.txt")
	if err := os.WriteFile(file, []byte(list), 0o600); err != nil {
		t.Fatal(err)
	}
	ok := &fakeT{}
	Check(ok, file, []string{"GET /a sans test", "POST /b sans refus"})
	if len(ok.errors)+len(ok.fatals) != 0 {
		t.Errorf("unexpected reports: %v %v", ok.errors, ok.fatals)
	}
	drift := &fakeT{}
	Check(drift, file, []string{"GET /a sans test"})
	if len(drift.errors) != 1 || !strings.Contains(drift.errors[0], "entrée devenue inutile") {
		t.Errorf("got %v", drift.errors)
	}
	missing := &fakeT{}
	Check(missing, filepath.Join(t.TempDir(), "absente.txt"), nil)
	if len(missing.fatals) != 1 {
		t.Errorf("a missing list must be fatal, got %v", missing.fatals)
	}
	// Le vrai testing.T satisfait l'interface.
	var _ Reporter = t
}

func TestCheckDeclared(t *testing.T) {
	file := filepath.Join(t.TempDir(), "cookies.txt")
	if err := os.WriteFile(file, []byte("# Cookies posés.\nsession | authentification\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	ok := &fakeT{}
	CheckDeclared(ok, file, []string{"session"})
	if len(ok.errors)+len(ok.fatals) != 0 {
		t.Errorf("unexpected reports: %v %v", ok.errors, ok.fatals)
	}
	drift := &fakeT{}
	CheckDeclared(drift, file, []string{"suivi"})
	if len(drift.errors) != 2 ||
		!strings.HasPrefix(drift.errors[0], "session — déclaration devenue inutile : la retirer de "+file) ||
		!strings.HasPrefix(drift.errors[1], "suivi — non déclaré dans "+file+" : le déclarer") {
		t.Errorf("got %v", drift.errors)
	}
	missing := &fakeT{}
	CheckDeclared(missing, filepath.Join(t.TempDir(), "absente.txt"), nil)
	if len(missing.fatals) != 1 {
		t.Errorf("a missing list must be fatal, got %v", missing.fatals)
	}
}
