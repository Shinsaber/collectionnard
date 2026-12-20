// Command notices writes the licence notices of the Go modules compiled into
// the server (Phase 8, lot 7): their licences (MIT, BSD, Apache-2.0…) ask that
// the notice travel with the binary, which the server image distributes. The
// Dockerfile writes them to /usr/share/licenses/colec-server/; a module without
// a licence file fails the command, hence the build.
//
//	go run ./internal/tools/notices > THIRD_PARTY_NOTICES.txt
package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
)

// module is one module of the build, as go list describes it.
type module struct {
	Path, Version, Dir string
}

// build is what the binary compiles: the toolchain (its standard library
// ships in the binary too) and the modules.
type build struct {
	GoVersion, GoRoot string
	Modules           []module
}

// lister describes the build of the main package in dir.
type lister func(dir string) (build, error)

// licencePrefixes: the files of a module that carry its notice, by the start of their name.
var licencePrefixes = []string{"LICENSE", "LICENCE", "COPYING", "NOTICE", "PATENTS"}

// listFormat: one line per package of a module other than the main one; a
// replaced module is read where its replacement lives.
const listFormat = `{{with .Module}}{{if not .Main}}{{.Path}}{{"\t"}}{{.Version}}{{"\t"}}` +
	`{{if .Replace}}{{.Replace.Dir}}{{else}}{{.Dir}}{{end}}{{end}}{{end}}`

// goList asks the go command: `go list -deps` over the main package, `go env` for the toolchain.
func goList(dir string) (build, error) {
	run := func(args ...string) ([]byte, error) {
		cmd := exec.Command("go", args...) //nolint:gosec // la commande go, arguments écrits ici
		cmd.Dir = dir
		cmd.Stderr = os.Stderr
		return cmd.Output()
	}
	out, err := run("list", "-deps", "-f", listFormat, ".")
	if err != nil {
		return build{}, fmt.Errorf("go list: %w", err)
	}
	env, err := run("env", "GOVERSION", "GOROOT")
	if err != nil {
		return build{}, fmt.Errorf("go env: %w", err)
	}
	lines := strings.Split(strings.TrimSpace(string(env)), "\n")
	if len(lines) != 2 {
		return build{}, fmt.Errorf("go env: unexpected output %q", env)
	}
	return build{GoVersion: lines[0], GoRoot: lines[1], Modules: parseModules(out)}, nil
}

// parseModules reads the lines of listFormat: each module once, sorted by path.
func parseModules(out []byte) []module {
	seen := map[string]module{}
	for line := range strings.SplitSeq(string(out), "\n") {
		fields := strings.Split(strings.TrimSpace(line), "\t")
		if len(fields) == 3 && fields[0] != "" {
			seen[fields[0]] = module{Path: fields[0], Version: fields[1], Dir: fields[2]}
		}
	}
	mods := make([]module, 0, len(seen))
	for _, m := range seen {
		mods = append(mods, m)
	}
	sort.Slice(mods, func(i, j int) bool { return mods[i].Path < mods[j].Path })
	return mods
}

// licenceFiles lists the notice files at the root of dir, sorted.
func licenceFiles(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var names []string
	for _, e := range entries {
		upper := strings.ToUpper(e.Name())
		for _, p := range licencePrefixes {
			if e.Type().IsRegular() && strings.HasPrefix(upper, p) {
				names = append(names, e.Name())
				break
			}
		}
	}
	sort.Strings(names)
	return names, nil
}

// section writes the notices of one component; false when it has none.
func section(w io.Writer, title, dir string) (bool, error) {
	names, err := licenceFiles(dir)
	if err != nil || len(names) == 0 {
		return false, err
	}
	_, _ = fmt.Fprintf(w, "\n%s\n%s\n", title, strings.Repeat("=", len(title)))
	for _, name := range names {
		body, err := os.ReadFile(filepath.Join(dir, name)) //nolint:gosec // fichier de licence d'un module, dossier donné par go list
		if err != nil {
			return false, err
		}
		_, _ = fmt.Fprintf(w, "\n--- %s ---\n\n%s\n", name, bytes.TrimSpace(body))
	}
	return true, nil
}

// write writes the notices of the toolchain then of every module, or fails
// naming the modules without a licence file.
func write(w io.Writer, b build) error {
	_, _ = fmt.Fprintln(w, "Notices of the software compiled into colec-server (Collectionnard, MIT licence).")
	_, _ = fmt.Fprintln(w, "Written at build time by server/internal/tools/notices.")
	var missing []string
	if ok, err := section(w, "Go standard library and runtime "+b.GoVersion, b.GoRoot); err != nil {
		return err
	} else if !ok {
		missing = append(missing, "Go "+b.GoVersion)
	}
	for _, m := range b.Modules {
		ok, err := section(w, m.Path+" "+m.Version, m.Dir)
		if err != nil {
			return fmt.Errorf("%s: %w", m.Path, err)
		}
		if !ok {
			missing = append(missing, m.Path)
		}
	}
	if len(missing) > 0 {
		return errors.New("no licence file: " + strings.Join(missing, ", "))
	}
	return nil
}

// run writes the notices of the build in dir to stdout; 1 on any failure.
func run(dir string, list lister, stdout, stderr io.Writer) int {
	b, err := list(dir)
	if err == nil {
		err = write(stdout, b)
	}
	if err != nil {
		_, _ = fmt.Fprintln(stderr, "notices:", err)
		return 1
	}
	return 0
}

func main() {
	os.Exit(run(".", goList, os.Stdout, os.Stderr))
}
