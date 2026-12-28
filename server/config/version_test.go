package config

// Guard on the version number (docs/tests.md § 4). The images take theirs from the git tag; the front, the API
// specification and the version log each write it: up to v0.9.0, the first two had stayed at 0.1.0.

import (
	"os"
	"regexp"
	"testing"
)

func TestVersionIsTheSameEverywhere(t *testing.T) {
	want := ""
	for _, source := range []struct {
		path    string
		version *regexp.Regexp
	}{
		// First heading of the log: the version being prepared, or the last one published.
		{"../../docs/versions.md", regexp.MustCompile(`(?m)^## (\d+\.\d+\.\d+) — `)},
		{"../../web/package.json", regexp.MustCompile(`(?m)^  "version": "([^"]+)"`)},
		{"../../web/package-lock.json", regexp.MustCompile(`(?m)^  "version": "([^"]+)"`)},
		{"../../web/package-lock.json", regexp.MustCompile(`(?m)^      "name": "collectionnard-web",\n      "version": "([^"]+)"`)},
		{"../../api/openapi.yaml", regexp.MustCompile(`(?m)^  version: (\S+)$`)},
	} {
		raw, err := os.ReadFile(source.path)
		if err != nil {
			t.Fatal(err)
		}
		found := source.version.FindSubmatch(raw)
		if found == nil {
			t.Errorf("%s: no version read, the guard no longer sees it", source.path)
			continue
		}
		if want == "" {
			want = string(found[1])
		}
		if got := string(found[1]); got != want {
			t.Errorf("%s: version %s, docs/versions.md says %s", source.path, got, want)
		}
	}
}
