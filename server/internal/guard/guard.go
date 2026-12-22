// Package guard supports the guard tests (docs/tests.md § 4). A guard checks a
// convention on the whole code; when the code already deviates, it starts with
// the list of the known deviations, and that list may only shrink.
package guard

import (
	"bufio"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"
)

// Exceptions is the list of the known deviations from a convention, read from a
// text file: one "deviation | reason" per line, with # comments. The reason
// names the audit finding that will remove the line.
type Exceptions struct {
	file    string
	reasons map[string]string
}

// Load reads an exception list.
func Load(file string) (*Exceptions, error) {
	f, err := os.Open(file) //nolint:gosec // chemin écrit dans le test de garde
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()
	return parse(file, f)
}

func parse(file string, r io.Reader) (*Exceptions, error) {
	e := &Exceptions{file: file, reasons: map[string]string{}}
	sc := bufio.NewScanner(r)
	for n := 1; sc.Scan(); n++ {
		line, _, _ := strings.Cut(sc.Text(), "#")
		if strings.TrimSpace(line) == "" {
			continue
		}
		entry, reason, _ := strings.Cut(line, "|")
		entry, reason = normalize(entry), strings.TrimSpace(reason)
		if entry == "" || reason == "" {
			return nil, fmt.Errorf("%s:%d : attendu « écart | raison »", file, n)
		}
		if _, dup := e.reasons[entry]; dup {
			return nil, fmt.Errorf("%s:%d : entrée en double : %s", file, n, entry)
		}
		e.reasons[entry] = reason
	}
	return e, sc.Err()
}

// normalize makes an entry independent of its spacing.
func normalize(s string) string { return strings.Join(strings.Fields(s), " ") }

// Len returns the number of listed deviations.
func (e *Exceptions) Len() int { return len(e.reasons) }

// Reason returns what the list says of entry, "" when it does not list it: a guard that checks the content of a
// declaration, not only its presence.
func (e *Exceptions) Reason(entry string) string { return e.reasons[normalize(entry)] }

// Diff compares the deviations found in the code with the list. It returns one
// message per deviation that is not listed, and one per entry that nothing
// justifies any more: fixing a deviation means removing its line.
func (e *Exceptions) Diff(found []string) []string {
	return e.diff(found, "écart non listé dans %s : le corriger", "entrée devenue inutile : la retirer de %s")
}

func (e *Exceptions) diff(found []string, unlisted, stale string) []string {
	seen := map[string]bool{}
	var msgs []string
	for _, f := range found {
		f = normalize(f)
		if seen[f] {
			continue
		}
		seen[f] = true
		if _, listed := e.reasons[f]; !listed {
			msgs = append(msgs, f+" — "+fmt.Sprintf(unlisted, e.file))
		}
	}
	for entry := range e.reasons {
		if !seen[entry] {
			msgs = append(msgs, entry+" — "+fmt.Sprintf(stale, e.file))
		}
	}
	sort.Strings(msgs)
	return msgs
}

// Reporter is the part of testing.TB the guards need.
type Reporter interface {
	Helper()
	Errorf(format string, args ...any)
	Fatalf(format string, args ...any)
}

// Check fails the test for every deviation not listed in file and for every
// entry of file that is no longer needed.
func Check(t Reporter, file string, found []string) {
	t.Helper()
	e, err := Load(file)
	if err != nil {
		t.Fatalf("liste d'exceptions : %v", err)
		return
	}
	for _, msg := range e.Diff(found) {
		t.Errorf("%s", msg)
	}
}

// CheckDeclared is Check for a list of declarations rather than deviations: a
// file "thing | what it is for" where everything the code holds must appear (a
// cookie, a column that names a member), and a line nothing matches any more is
// removed. Adding a line is a decision of the maintainer, as for Check.
func CheckDeclared(t Reporter, file string, found []string) {
	t.Helper()
	e, err := Load(file)
	if err != nil {
		t.Fatalf("liste des déclarations : %v", err)
		return
	}
	for _, msg := range e.diff(found, "non déclaré dans %s : le déclarer, avec sa raison", "déclaration devenue inutile : la retirer de %s") {
		t.Errorf("%s", msg)
	}
}
