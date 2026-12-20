package logfile

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func TestDailyWritesOneFileADay(t *testing.T) {
	dir := t.TempDir()
	d := NewDaily(dir, "server")
	clock := time.Date(2026, 11, 21, 23, 59, 0, 0, time.UTC)
	d.now = func() time.Time { return clock }
	write := func(s string) {
		t.Helper()
		if _, err := d.Write([]byte(s)); err != nil {
			t.Fatal(err)
		}
	}
	write("a\n")
	write("b\n")
	clock = clock.Add(2 * time.Minute) // minuit passé, en UTC
	write("c\n")
	if err := d.Close(); err != nil {
		t.Fatal(err)
	}
	for file, want := range map[string]string{"server-2026-11-21.log": "a\nb\n", "server-2026-11-22.log": "c\n"} {
		got, err := os.ReadFile(filepath.Join(dir, file))
		if err != nil || string(got) != want {
			t.Errorf("%s: %v %q", file, err, got)
		}
	}
	// Reprise après fermeture : on rouvre le fichier du jour et on y ajoute.
	write("d\n")
	_ = d.Close()
	if got, _ := os.ReadFile(d.Path(clock)); string(got) != "c\nd\n" {
		t.Errorf("append after close: %q", got)
	}
	if err := d.Close(); err != nil {
		t.Errorf("closing twice: %v", err)
	}
}

func TestDailyFailsInAMissingDirectory(t *testing.T) {
	d := NewDaily(filepath.Join(t.TempDir(), "absent"), "server")
	if _, err := d.Write([]byte("x")); err == nil {
		t.Error("a missing directory must fail the write")
	}
}

func TestPurgeDeletesOldLogsOnly(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	for name, age := range map[string]time.Duration{
		"server-old.log":    200 * 24 * time.Hour,
		"nginx-old.log":     190 * 24 * time.Hour,
		"server-recent.log": 10 * 24 * time.Hour,
		"notes-old.txt":     400 * 24 * time.Hour,
	} {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(p, now.Add(-age), now.Add(-age)); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, "old.log"), 0o700); err != nil {
		t.Fatal(err)
	}
	removed, err := Purge(dir, now.Add(-183*24*time.Hour))
	slices.Sort(removed)
	if err != nil || !slices.Equal(removed, []string{"nginx-old.log", "server-old.log"}) {
		t.Fatalf("removed %v (%v)", removed, err)
	}
	left, _ := os.ReadDir(dir)
	if len(left) != 3 {
		t.Errorf("left %d entries, want 3 (recent log, other file, directory)", len(left))
	}
	if _, err := Purge(filepath.Join(dir, "absent"), now); err == nil {
		t.Error("a missing directory must be reported")
	}
}
