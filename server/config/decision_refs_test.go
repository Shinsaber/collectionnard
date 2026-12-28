package config

// Guard on the references to a decision (docs/tests.md § 4). docs/decisions.md numbers its decisions from 1 in
// three sections (§ 9, 11 and 13): a bare « décision 6 » reads three ways.

import (
	"io/fs"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

var (
	decisionCited = regexp.MustCompile(`(?i)\bd[ée]cisions? [0-9]+`)
	// What tells the section: its number, the phase it was taken in (§ 11), or the audit (§ 9).
	decisionPlaced = regexp.MustCompile(`decisions\.md § (9|11|13)\b|Phase 8|audit (d['’]ergonomie|UX)`)
)

// unplacedDecision returns the line of the first decision a text cites when nothing tells its section on that line
// or next to it, 0 otherwise. The decisions cited after it are of the same section, unless they name theirs.
func unplacedDecision(text string) int {
	lines := strings.Split(text, "\n")
	for i, line := range lines {
		if decisionCited.MatchString(line) {
			if decisionPlaced.MatchString(strings.Join(lines[max(0, i-1):min(len(lines), i+2)], "\n")) {
				return 0
			}
			return i + 1
		}
	}
	return 0
}

// Audit C-042.
func TestDecisionsNameTheirSection(t *testing.T) {
	for text, want := range map[string]int{
		"// decision 11: a licence":                             1,
		"// a\n// b\n// décision 6 : confirmé":                  3,
		"// décision 11, docs/decisions.md § 11":                0,
		"// (Phase 8, lots 3 and 7,\n// decisions 6 and 7)":     0,
		"// décision 6 de l'audit d'ergonomie\n\n// décision 6": 0,
		"// une décision du mainteneur":                         0,
	} {
		if got := unplacedDecision(text); got != want {
			t.Errorf("%q: line %d, want %d", text, got, want)
		}
	}

	skipped := []string{"node_modules", "dist", ".dist", "coverage", "test-results"}
	extensions := []string{".go", ".sql", ".txt", ".json", ".ts", ".mjs", ".vue", ".css", ".sh", ".yml", ".yaml", ".example"}
	read := 0
	for _, root := range []string{"../../server", "../../web", "../../deploy", "../../db", "../../api", "../../.github"} {
		err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if d.IsDir() {
				if slices.Contains(skipped, d.Name()) {
					return filepath.SkipDir
				}
				return nil
			}
			if !slices.Contains(extensions, filepath.Ext(path)) || d.Name() == "decision_refs_test.go" {
				return nil
			}
			read++
			if line := unplacedDecision(readFile(t, path)); line != 0 {
				t.Errorf("%s:%d: « décision N » without its section; write « decisions.md § N, décision N »", path, line)
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	if read < 500 {
		t.Errorf("%d files read: the walk misses the code", read)
	}
}
