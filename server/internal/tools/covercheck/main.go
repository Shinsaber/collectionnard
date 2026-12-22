// Command covercheck compares a Go coverage profile with the floors of
// coverage-floors.txt and fails when a scope is under its floor, or over it by
// raiseMargin points (the floor is then raised, docs/tests.md § 2).
//
//	go test -tags integration -coverpkg=./... -coverprofile=cover.out ./...
//	go run ./internal/tools/covercheck cover.out
//
// The profile of several test binaries lists a block once per binary: blocks are
// merged first, so a statement covered by any of them counts once, as covered.
package main

import (
	"bufio"
	"flag"
	"fmt"
	"io"
	"math"
	"os"
	"path"
	"sort"
	"strconv"
	"strings"
)

// raiseMargin: a floor exceeded by that many points is due for a raise, in the same
// commit: covercheck fails until it is raised (audit Q-027 ; signalled only, the
// floor of handler stayed behind for several lots).
const raiseMargin = 2.0

// tally counts the statements of a scope.
type tally struct{ total, covered int }

func (t tally) percent() float64 {
	if t.total == 0 {
		return 0
	}
	return 100 * float64(t.covered) / float64(t.total)
}

// floors is the content of coverage-floors.txt.
type floors struct {
	total    *int           // floor of all the packages together
	exact    map[string]int // floor of one package
	defaults map[string]int // "internal/..." → floor of every other package under internal/
	excluded map[string]bool
}

// parseProfile reads a coverage profile and returns the statements of each
// package, named relative to the module ("." for its root).
func parseProfile(r io.Reader, module string) (map[string]tally, error) {
	type block struct {
		pkg     string
		stmts   int
		covered bool
	}
	blocks := map[string]*block{}
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for n := 1; sc.Scan(); n++ {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "mode:") {
			continue
		}
		// file.go:startLine.startCol,endLine.endCol statements count
		fields := strings.Fields(line)
		colon := strings.LastIndex(fields[0], ":")
		if len(fields) != 3 || colon < 0 {
			return nil, fmt.Errorf("ligne %d : bloc de couverture illisible : %q", n, line)
		}
		stmts, err1 := strconv.Atoi(fields[1])
		count, err2 := strconv.Atoi(fields[2])
		if err1 != nil || err2 != nil {
			return nil, fmt.Errorf("ligne %d : bloc de couverture illisible : %q", n, line)
		}
		b := blocks[fields[0]]
		if b == nil {
			pkg := strings.TrimPrefix(strings.TrimPrefix(path.Dir(fields[0][:colon]), module), "/")
			if pkg == "" {
				pkg = "."
			}
			b = &block{pkg: pkg, stmts: stmts}
			blocks[fields[0]] = b
		}
		b.covered = b.covered || count > 0
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	pkgs := map[string]tally{}
	for _, b := range blocks {
		t := pkgs[b.pkg]
		t.total += b.stmts
		if b.covered {
			t.covered += b.stmts
		}
		pkgs[b.pkg] = t
	}
	return pkgs, nil
}

// parseFloors reads coverage-floors.txt: "total N", "<package> N",
// "<prefix>/... N" and "exclude <package>", with # comments.
func parseFloors(r io.Reader) (*floors, error) {
	f := &floors{exact: map[string]int{}, defaults: map[string]int{}, excluded: map[string]bool{}}
	sc := bufio.NewScanner(r)
	for n := 1; sc.Scan(); n++ {
		line, _, _ := strings.Cut(sc.Text(), "#")
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		if len(fields) != 2 {
			return nil, fmt.Errorf("ligne %d : attendu « périmètre plancher » ou « exclude paquet »", n)
		}
		if fields[0] == "exclude" {
			f.excluded[fields[1]] = true
			continue
		}
		v, err := strconv.Atoi(fields[1])
		if err != nil || v < 0 || v > 100 {
			return nil, fmt.Errorf("ligne %d : plancher %q hors de 0 à 100", n, fields[1])
		}
		switch prefix, isDefault := strings.CutSuffix(fields[0], "/..."); {
		case fields[0] == "total":
			f.total = &v
		case isDefault:
			f.defaults[prefix] = v
		default:
			f.exact[fields[0]] = v
		}
	}
	return f, sc.Err()
}

// floorOf returns the floor of a package: its own line, else the longest
// "prefix/..." line that holds it.
func (f *floors) floorOf(pkg string) (floor int, explicit, ok bool) {
	if v, found := f.exact[pkg]; found {
		return v, true, true
	}
	best := ""
	for prefix := range f.defaults {
		if strings.HasPrefix(pkg, prefix+"/") && len(prefix) >= len(best) {
			best, ok = prefix, true
		}
	}
	return f.defaults[best], false, ok
}

// check prints one line per scope and returns the failures: scopes under their
// floor or due for a raise, packages without a floor, lines of the file that
// match nothing.
func check(pkgs map[string]tally, f *floors, out io.Writer) []string {
	var failures []string
	names := make([]string, 0, len(pkgs))
	for name := range pkgs {
		names = append(names, name)
	}
	sort.Strings(names)

	line := func(scope string, t tally, floor int, explicit bool) {
		note := ""
		switch pct := t.percent(); {
		case pct < float64(floor):
			note = "  SOUS LE PLANCHER"
			failures = append(failures, fmt.Sprintf("%s : %.1f %% pour un plancher de %d %%", scope, pct, floor))
		case explicit && pct-float64(floor) >= raiseMargin:
			note = fmt.Sprintf("  à relever : plancher à %d %%", int(math.Floor(pct)))
			failures = append(failures, fmt.Sprintf("%s : %.1f %% pour un plancher de %d %%, à relever à %d %% dans ce commit",
				scope, pct, floor, int(math.Floor(pct))))
		}
		_, _ = fmt.Fprintf(out, "%-48s %6.1f %%   plancher %3d %%%s\n", scope, t.percent(), floor, note)
	}

	var all tally
	for _, name := range names {
		t := pkgs[name]
		if f.excluded[name] || t.total == 0 {
			continue
		}
		all.total += t.total
		all.covered += t.covered
		floor, explicit, ok := f.floorOf(name)
		if !ok {
			failures = append(failures, fmt.Sprintf("%s : aucun plancher, ajouter le paquet au fichier des planchers", name))
			continue
		}
		line(name, t, floor, explicit)
	}
	if f.total != nil {
		line("total", all, *f.total, true)
	}

	// A line that matches no package hides a renamed or deleted package.
	var stale []string
	for name := range f.exact {
		if pkgs[name].total == 0 {
			stale = append(stale, name)
		}
	}
	for name := range f.excluded {
		if pkgs[name].total == 0 {
			stale = append(stale, "exclude "+name)
		}
	}
	sort.Strings(stale)
	for _, s := range stale {
		failures = append(failures, fmt.Sprintf("%s : ligne sans paquet dans le profil, la retirer", s))
	}
	return failures
}

// modulePath reads the module line of a go.mod.
func modulePath(file string) (string, error) {
	raw, err := os.ReadFile(file) //nolint:gosec // chemin donné par l'appelant (CI, développeur)
	if err != nil {
		return "", err
	}
	for _, line := range strings.Split(string(raw), "\n") {
		if rest, ok := strings.CutPrefix(strings.TrimSpace(line), "module "); ok {
			return strings.TrimSpace(rest), nil
		}
	}
	return "", fmt.Errorf("%s : ligne « module » absente", file)
}

func run(args []string, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet("covercheck", flag.ContinueOnError)
	fs.SetOutput(stderr)
	floorsFile := fs.String("floors", "coverage-floors.txt", "fichier des planchers")
	modFile := fs.String("mod", "go.mod", "go.mod du module mesuré")
	if err := fs.Parse(args); err != nil || fs.NArg() != 1 {
		_, _ = fmt.Fprintln(stderr, "usage : covercheck [-floors fichier] [-mod go.mod] profil")
		return 2
	}
	fail := func(err error) int {
		_, _ = fmt.Fprintln(stderr, "covercheck :", err)
		return 1
	}
	module, err := modulePath(*modFile)
	if err != nil {
		return fail(err)
	}
	profile, err := os.Open(fs.Arg(0))
	if err != nil {
		return fail(err)
	}
	defer func() { _ = profile.Close() }()
	pkgs, err := parseProfile(profile, module)
	if err != nil {
		return fail(fmt.Errorf("%s : %w", fs.Arg(0), err))
	}
	ff, err := os.Open(*floorsFile)
	if err != nil {
		return fail(err)
	}
	defer func() { _ = ff.Close() }()
	f, err := parseFloors(ff)
	if err != nil {
		return fail(fmt.Errorf("%s : %w", *floorsFile, err))
	}
	failures := check(pkgs, f, stdout)
	if len(failures) == 0 {
		return 0
	}
	_, _ = fmt.Fprintf(stderr, "\ncovercheck : couverture refusée (%s, docs/tests.md § 2)\n", *floorsFile)
	for _, msg := range failures {
		_, _ = fmt.Fprintln(stderr, "  "+msg)
	}
	return 1
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}
