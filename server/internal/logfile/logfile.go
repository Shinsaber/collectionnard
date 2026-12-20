// Package logfile writes a log as one file a day in a directory (LOG_DIR,
// Phase 8, lot 3): a file whose last line is older than the retention is
// deleted whole by the retention task, which a single growing file or the
// size-based rotation of Docker could not do.
package logfile

import (
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Daily is an io.Writer that appends to <dir>/<prefix>-<YYYY-MM-DD>.log, the
// date being UTC; it opens the file of the day on the first write of the day.
type Daily struct {
	dir, prefix string
	now         func() time.Time

	mu   sync.Mutex
	day  string
	file *os.File
}

// NewDaily returns a writer of daily files in dir, which must exist.
func NewDaily(dir, prefix string) *Daily {
	return &Daily{dir: dir, prefix: prefix, now: time.Now}
}

// Path is the file the writer appends to at t.
func (d *Daily) Path(t time.Time) string {
	return filepath.Join(d.dir, fmt.Sprintf("%s-%s.log", d.prefix, t.UTC().Format("2006-01-02")))
}

func (d *Daily) Write(p []byte) (int, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	t := d.now()
	if day := t.UTC().Format("2006-01-02"); day != d.day || d.file == nil {
		if d.file != nil {
			_ = d.file.Close()
			d.file = nil
		}
		f, err := os.OpenFile(d.Path(t), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o640) //nolint:gosec // dossier choisi par l'exploitant (LOG_DIR)
		if err != nil {
			return 0, err
		}
		d.file, d.day = f, day
	}
	return d.file.Write(p)
}

// Close closes the file of the day.
func (d *Daily) Close() error {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.file == nil {
		return nil
	}
	err := d.file.Close()
	d.file = nil
	return err
}

// Purge deletes the .log files of dir last written before cutoff and returns
// their names. Other files and directories are left alone.
func Purge(dir string, cutoff time.Time) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var removed []string
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".log" {
			continue
		}
		info, err := e.Info()
		if err != nil || !info.ModTime().Before(cutoff) {
			continue
		}
		if err := os.Remove(filepath.Join(dir, e.Name())); err != nil {
			return removed, err
		}
		removed = append(removed, e.Name())
	}
	return removed, nil
}
