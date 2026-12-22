package handler

import (
	"os"
	"path/filepath"
	"sync"
	"time"
)

// uploadFiles places the uploaded files under their content hash, and keeps
// the one an upload has just stored from being removed by that upload, refused
// afterwards, when another has reused it meanwhile (audit Q-030): two uploads
// of the same content would otherwise both take the file for theirs, and the
// refused one would remove the file the other's item or profile names. The lock
// covers only the files, never the database: the uploads are rare and the
// section short.
type uploadFiles struct {
	mu sync.Mutex
	// fresh: the files stored by an upload not finished yet, and its claim;
	// a file another upload reuses leaves it (it belongs to both from then on).
	fresh map[string]uint64
	next  uint64
}

// place moves tmp to dir/name, or reuses the file already there (its date
// refreshed: the grace period of the purge starts again, the image is about to
// be named). claim, for a file this upload stored, is what drop and keep take.
func (f *uploadFiles) place(dir, tmp, name string) (claim uint64, reused bool, err error) {
	dest := filepath.Join(dir, name)
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, statErr := os.Stat(dest); statErr == nil {
		delete(f.fresh, name)
		now := time.Now()
		return 0, true, os.Chtimes(dest, now, now)
	}
	// Lecture publique (comme les fichiers créés par os.Create auparavant) : images servies à tous.
	if err := os.Chmod(tmp, 0o644); err != nil { //nolint:gosec // images publiques
		return 0, false, err
	}
	if err := os.Rename(tmp, dest); err != nil {
		return 0, false, err
	}
	if f.fresh == nil {
		f.fresh = map[string]uint64{}
	}
	f.next++
	f.fresh[name] = f.next
	return f.next, false, nil
}

// keep ends the claim of an upload accepted: its file stays.
func (f *uploadFiles) keep(name string, claim uint64) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if claim != 0 && f.fresh[name] == claim {
		delete(f.fresh, name)
	}
}

// drop removes the file an upload stored and then refused, unless another
// upload has reused it since.
func (f *uploadFiles) drop(dir, name string, claim uint64) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if claim == 0 || f.fresh[name] != claim {
		return
	}
	delete(f.fresh, name)
	_ = os.Remove(filepath.Join(dir, name))
}
