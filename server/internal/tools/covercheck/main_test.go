package main

import (
	"bytes"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

const module = "example.org/app"

// profile of two test binaries: the second one repeats the blocks of the first.
const profile = `mode: set
example.org/app/main.go:10.2,12.3 4 0
example.org/app/internal/a/a.go:3.1,5.2 6 1
example.org/app/internal/a/a.go:7.1,9.2 4 0
example.org/app/internal/b/b.go:1.1,2.2 10 0
mode: set
example.org/app/internal/a/a.go:3.1,5.2 6 0
example.org/app/internal/a/a.go:7.1,9.2 4 0
example.org/app/internal/b/b.go:1.1,2.2 10 1
`

func TestParseProfileMergesBlocks(t *testing.T) {
	got, err := parseProfile(strings.NewReader(profile), module)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]tally{
		".":          {total: 4, covered: 0},
		"internal/a": {total: 10, covered: 6},
		"internal/b": {total: 10, covered: 10},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestParseProfileRejectsGarbage(t *testing.T) {
	for _, line := range []string{
		"example.org/app/a.go:1.1,2.2 3",       // champ manquant
		"example.org/app/a.go 3 1",             // pas de position
		"example.org/app/a.go:1.1,2.2 trois 1", // nombre illisible
		"example.org/app/a.go:1.1,2.2 3 un",    // compteur illisible
	} {
		if _, err := parseProfile(strings.NewReader("mode: set\n"+line+"\n"), module); err == nil {
			t.Errorf("%q: expected an error", line)
		}
	}
}

func TestParseFloors(t *testing.T) {
	f, err := parseFloors(strings.NewReader(`
# commentaire
total 78   # cible : 82
internal/handler 73
internal/... 90
exclude .
`))
	if err != nil {
		t.Fatal(err)
	}
	if f.total == nil || *f.total != 78 || f.exact["internal/handler"] != 73 || f.defaults["internal"] != 90 || !f.excluded["."] {
		t.Errorf("unexpected floors: %+v", f)
	}
	for _, bad := range []string{"total", "total 78 79", "internal/handler beaucoup", "total 101", "total -1"} {
		if _, err := parseFloors(strings.NewReader(bad)); err == nil {
			t.Errorf("%q: expected an error", bad)
		}
	}
}

func TestFloorOf(t *testing.T) {
	f := &floors{
		exact:    map[string]int{"internal/handler": 73},
		defaults: map[string]int{"internal": 90, "internal/external": 80},
	}
	cases := []struct {
		pkg      string
		floor    int
		explicit bool
		ok       bool
	}{
		{"internal/handler", 73, true, true},
		{"internal/label", 90, false, true},
		{"internal/external/bnf", 80, false, true}, // le préfixe le plus long l'emporte
		{"config", 0, false, false},
		{"internals/x", 0, false, false},
	}
	for _, c := range cases {
		floor, explicit, ok := f.floorOf(c.pkg)
		if floor != c.floor || explicit != c.explicit || ok != c.ok {
			t.Errorf("%s: got %d %v %v", c.pkg, floor, explicit, ok)
		}
	}
}

func TestCheck(t *testing.T) {
	seventySeven := 77
	pkgs := map[string]tally{
		".":                {total: 50, covered: 0},
		"internal/handler": {total: 100, covered: 75},
		"internal/label":   {total: 10, covered: 10},
		"internal/empty":   {total: 0, covered: 0},
	}
	base := func() *floors {
		return &floors{
			total:    &seventySeven,
			exact:    map[string]int{"internal/handler": 74},
			defaults: map[string]int{"internal": 90},
			excluded: map[string]bool{".": true},
		}
	}

	t.Run("au-dessus des planchers, sous la marge", func(t *testing.T) {
		f := base()
		var out bytes.Buffer
		if failures := check(pkgs, f, &out); len(failures) != 0 {
			t.Fatalf("unexpected failures: %v", failures)
		}
		// 85 sur 110 : le paquet exclu ne pèse pas dans le total.
		for _, want := range []string{"internal/handler", "75.0 %", "total", "77.3 %"} {
			if !strings.Contains(out.String(), want) {
				t.Errorf("output lacks %q:\n%s", want, out.String())
			}
		}
		if strings.Contains(out.String(), "à relever") {
			t.Errorf("no raise within the margin:\n%s", out.String())
		}
	})

	// Audit Q-027 : un plancher dépassé de 2 points fait échouer la vérification, comme sous le plancher ; le seul
	// signaler laissait le plancher de handler en retard plusieurs lots (82 pour 84,2 au lot D de l'audit du 2026-12-21).
	t.Run("à relever", func(t *testing.T) {
		f := base()
		f.exact["internal/handler"] = 73
		seventy := 70
		f.total = &seventy
		var out bytes.Buffer
		failures := check(pkgs, f, &out)
		want := []string{
			"internal/handler : 75.0 % pour un plancher de 73 %, à relever à 75 % dans ce commit",
			"total : 77.3 % pour un plancher de 70 %, à relever à 77 % dans ce commit",
		}
		if strings.Join(failures, "\n") != strings.Join(want, "\n") {
			t.Errorf("failures:\n%s\nwant:\n%s", strings.Join(failures, "\n"), strings.Join(want, "\n"))
		}
		// Le plancher commun aux autres paquets ne se relève pas paquet par paquet.
		if strings.Count(out.String(), "à relever") != 2 || !strings.Contains(out.String(), "à relever : plancher à 75 %") {
			t.Errorf("expected a raise hint for internal/handler and total only:\n%s", out.String())
		}
	})

	t.Run("sous un plancher", func(t *testing.T) {
		f := base()
		f.exact["internal/handler"] = 76
		var out bytes.Buffer
		failures := check(pkgs, f, &out)
		if len(failures) != 1 || !strings.Contains(failures[0], "internal/handler : 75.0 % pour un plancher de 76 %") {
			t.Errorf("failures: %v", failures)
		}
		if !strings.Contains(out.String(), "SOUS LE PLANCHER") {
			t.Errorf("output: %s", out.String())
		}
	})

	t.Run("total sous son plancher", func(t *testing.T) {
		f := base()
		eighty := 80
		f.total = &eighty
		if failures := check(pkgs, f, &bytes.Buffer{}); len(failures) != 1 || !strings.HasPrefix(failures[0], "total :") {
			t.Errorf("failures: %v", failures)
		}
	})

	t.Run("paquet sans plancher", func(t *testing.T) {
		withConfig := map[string]tally{"config": {total: 10, covered: 9}}
		for k, v := range pkgs {
			withConfig[k] = v
		}
		failures := check(withConfig, base(), &bytes.Buffer{})
		if len(failures) != 1 || !strings.Contains(failures[0], "config : aucun plancher") {
			t.Errorf("failures: %v", failures)
		}
	})

	t.Run("ligne sans paquet", func(t *testing.T) {
		f := base()
		f.exact["internal/gone"] = 50
		f.excluded["internal/testutil"] = true
		failures := check(pkgs, f, &bytes.Buffer{})
		want := []string{
			"exclude internal/testutil : ligne sans paquet dans le profil, la retirer",
			"internal/gone : ligne sans paquet dans le profil, la retirer",
		}
		if !reflect.DeepEqual(failures, want) {
			t.Errorf("failures: %v", failures)
		}
	})

	t.Run("sans ligne total", func(t *testing.T) {
		f := base()
		f.total = nil
		var out bytes.Buffer
		if failures := check(pkgs, f, &out); len(failures) != 0 || strings.Contains(out.String(), "total") {
			t.Errorf("failures %v, output:\n%s", failures, out.String())
		}
	})
}

func TestPercentOfNothing(t *testing.T) {
	if got := (tally{}).percent(); got != 0 {
		t.Errorf("got %v", got)
	}
}

func TestRun(t *testing.T) {
	dir := t.TempDir()
	write := func(name, content string) string {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
		return p
	}
	mod := write("go.mod", "module "+module+"\n\ngo 1.26.0\n")
	prof := write("cover.out", profile)
	ok := write("ok.txt", "total 79\ninternal/... 60\nexclude .\n")
	low := write("low.txt", "total 79\ninternal/a 61\ninternal/... 60\nexclude .\n")

	cases := []struct {
		name   string
		args   []string
		code   int
		stderr string
	}{
		{"planchers tenus", []string{"-floors", ok, "-mod", mod, prof}, 0, ""},
		{"sous un plancher", []string{"-floors", low, "-mod", mod, prof}, 1, "internal/a : 60.0 % pour un plancher de 61 %"},
		{"sans profil", []string{"-floors", ok, "-mod", mod}, 2, "usage"},
		{"option inconnue", []string{"-nope", prof}, 2, "usage"},
		{"profil absent", []string{"-floors", ok, "-mod", mod, filepath.Join(dir, "absent.out")}, 1, "absent.out"},
		{"profil illisible", []string{"-floors", ok, "-mod", mod, write("bad.out", "mode: set\nn'importe quoi\n")}, 1, "illisible"},
		{"planchers absents", []string{"-floors", filepath.Join(dir, "absent.txt"), "-mod", mod, prof}, 1, "absent.txt"},
		{"planchers illisibles", []string{"-floors", write("bad.txt", "total beaucoup\n"), "-mod", mod, prof}, 1, "hors de 0 à 100"},
		{"go.mod absent", []string{"-floors", ok, "-mod", filepath.Join(dir, "absent.mod"), prof}, 1, "absent.mod"},
		{"go.mod sans module", []string{"-floors", ok, "-mod", write("empty.mod", "go 1.26.0\n"), prof}, 1, "ligne « module » absente"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var stdout, stderr bytes.Buffer
			if code := run(c.args, &stdout, &stderr); code != c.code {
				t.Fatalf("code %d, want %d\nstdout: %s\nstderr: %s", code, c.code, stdout.String(), stderr.String())
			}
			if c.stderr != "" && !strings.Contains(stderr.String(), c.stderr) {
				t.Errorf("stderr lacks %q: %s", c.stderr, stderr.String())
			}
		})
	}
}
