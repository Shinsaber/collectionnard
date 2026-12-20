package main

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestParseModulesKeepsEachModuleOnce(t *testing.T) {
	out := "b.org/x\tv1.0.0\t/mod/b\n\na.org/y\tv0.2.0\t/mod/a\nb.org/x\tv1.0.0\t/mod/b\nmalformed\n"
	want := []module{{"a.org/y", "v0.2.0", "/mod/a"}, {"b.org/x", "v1.0.0", "/mod/b"}}
	if got := parseModules([]byte(out)); !reflect.DeepEqual(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

// dir creates a module directory holding the given files.
func dir(t *testing.T, files map[string]string) string {
	t.Helper()
	d := t.TempDir()
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(d, name), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return d
}

func TestWriteGathersEveryNotice(t *testing.T) {
	goroot := dir(t, map[string]string{"LICENSE": "BSD du langage", "PATENTS": "brevets", "README.md": "pas une licence"})
	b := build{GoVersion: "go1.27.4", GoRoot: goroot, Modules: []module{
		{"a.org/y", "v0.2.0", dir(t, map[string]string{"LICENSE.md": "MIT de y\n", "NOTICE": "notice de y"})},
		{"b.org/x", "v1.0.0", dir(t, map[string]string{"copying.txt": "ISC de x"})},
	}}
	var out bytes.Buffer
	if err := write(&out, b); err != nil {
		t.Fatal(err)
	}
	text := out.String()
	for _, want := range []string{"Go standard library and runtime go1.27.4", "BSD du langage", "brevets",
		"a.org/y v0.2.0", "--- LICENSE.md ---", "MIT de y", "notice de y", "b.org/x v1.0.0", "ISC de x"} {
		if !strings.Contains(text, want) {
			t.Errorf("missing %q in:\n%s", want, text)
		}
	}
	if strings.Contains(text, "pas une licence") {
		t.Error("a README is not a notice")
	}
}

// A module without a licence file fails the build of the image: its notice cannot travel with the binary.
func TestWriteRefusesAModuleWithoutLicence(t *testing.T) {
	b := build{GoVersion: "go1.27.4", GoRoot: dir(t, nil), Modules: []module{
		{"a.org/y", "v0.2.0", dir(t, map[string]string{"LICENSE": "MIT"})},
		{"c.org/z", "v1.0.0", dir(t, map[string]string{"main.go": "package z"})},
	}}
	err := write(&bytes.Buffer{}, b)
	if err == nil || !strings.Contains(err.Error(), "c.org/z") || !strings.Contains(err.Error(), "Go go1.27.4") ||
		strings.Contains(err.Error(), "a.org/y") {
		t.Errorf("error: %v", err)
	}
	b.Modules = []module{{"d.org/gone", "v1.0.0", filepath.Join(t.TempDir(), "absent")}}
	if err := write(&bytes.Buffer{}, b); err == nil || !strings.Contains(err.Error(), "d.org/gone") {
		t.Errorf("unreadable module: %v", err)
	}
}

func TestRunReportsFailures(t *testing.T) {
	var stderr bytes.Buffer
	failing := func(string) (build, error) { return build{}, errors.New("go absent") }
	if code := run(".", failing, &bytes.Buffer{}, &stderr); code != 1 || !strings.Contains(stderr.String(), "go absent") {
		t.Errorf("run: %d %q", code, stderr.String())
	}
	if code := run(".", goList, &bytes.Buffer{}, &stderr); code != 1 {
		t.Errorf("a directory without a main package: %d", code)
	}
}

// Every module the server compiles has its licence file: the go command of the
// tests reads the real build, as the Dockerfile does. The Go of Nix drops the
// LICENSE of its GOROOT, which the golang image keeps: its build checks it.
func TestEveryModuleOfTheServerHasALicence(t *testing.T) {
	goroot := dir(t, map[string]string{"LICENSE": "Go"})
	list := func(d string) (build, error) {
		b, err := goList(d)
		b.GoRoot = goroot
		return b, err
	}
	var out, stderr bytes.Buffer
	if code := run("../../..", list, &out, &stderr); code != 0 {
		t.Fatalf("notices of the server: %d %s", code, stderr.String())
	}
	for _, want := range []string{"github.com/go-chi/chi/v5", "github.com/jackc/pgx/v5", "Go standard library"} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("missing %q", want)
		}
	}
}
