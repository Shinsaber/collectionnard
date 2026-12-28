package config

// Scripts of the example deployment (deploy/, docs/exploitation.md § 4), run by bash with restic and compose replaced
// by doubles that write each command they receive in a log: what matters is what the scripts run, and in which order.

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

const deployDir = "../../deploy"

// resticDouble answers like restic: an unknown snapshot (00000000) is an error; a known one holds the path asked for.
const resticDouble = `#!/usr/bin/env bash
line="restic $*"; printf '%s\n' "${line//$'\n'/ }" >>"$STUB_LOG"
case $1 in
version) echo "restic 0.18.0 compiled with go1.24 on linux/amd64" ;;
snapshots)
	last=${*: -1}
	path=""
	while [[ $# -gt 0 ]]; do [[ $1 == --path ]] && path=$2; shift; done
	if [[ $last == 00000000 ]]; then echo "no matching ID found for prefix \"00000000\"" >&2; exit 1; fi
	echo "[{\"paths\":[\"${path:-/colec.dump}\"],\"short_id\":\"4c9c0347\"}]" ;;
dump)
	[[ ${STUB_FAIL:-} == dump ]] && exit 1
	if [[ $* == *uploads.tar* ]]; then
		mkdir -p images && head -c 4096 /dev/zero | tee images/a.webp >images/b.webp
		tar -cf - images | if [[ ${STUB_FAIL:-} == images ]]; then head -c 3000; else cat; fi
	else echo data; fi ;;
esac
exit 0
`

// composeDouble answers like docker compose for the services of docker-compose.prod.yml.
const composeDouble = `#!/usr/bin/env bash
line="compose $*"; printf '%s\n' "${line//$'\n'/ }" >>"$STUB_LOG"
args="$*"
case $args in
"config --services") printf 'postgres\nmigrate\nserver\nweb\n' ;;
*pg_restore*) [[ $(cat) == data && ${STUB_FAIL:-} != pg_restore ]] || exit 1 ;; # the whole backup, nothing eaten before
*"-xf -"*) cat >/dev/null; [[ ${STUB_FAIL:-} == tar ]] && exit 1 ;;
*schema_version*) [[ ${STUB_FAIL:-} == before1 ]] && echo t || echo f ;;
*-AtF*) [[ ${STUB_FAIL:-} == counts ]] && exit 1; echo "migration 1" ;;
"exec -T postgres psql "*) cat >/dev/null ;; # exec -T hands its input over, whether psql needs it or not
"exec -T server find "*) printf '/data/uploads/a.webp\n/data/uploads/b.webp\n' ;;
esac
exit 0
`

type scriptRun struct {
	log []string
	err error
	out string
}

// runScript runs deploy/<script> with args, stdin, and the doubles; fail names the step that fails (pg_restore, tar,
// dump, images: a truncated archive, counts), env adds variables.
func runScript(t *testing.T, script, stdin, fail string, args []string, env ...string) scriptRun {
	t.Helper()
	dir := t.TempDir()
	bin := filepath.Join(dir, "bin")
	if err := os.Mkdir(bin, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, body := range map[string]string{"restic": resticDouble, "compose": composeDouble} {
		if err := os.WriteFile(filepath.Join(bin, name), []byte(body), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	logFile := filepath.Join(dir, "log")
	path, err := filepath.Abs(filepath.Join(deployDir, script))
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("bash", append([]string{path}, args...)...)
	cmd.Dir = dir
	cmd.Stdin = strings.NewReader(stdin)
	cmd.Env = append(os.Environ(),
		"PATH="+bin+string(os.PathListSeparator)+os.Getenv("PATH"),
		"STUB_LOG="+logFile, "STUB_FAIL="+fail,
		"COLEC_BACKUP_ENV="+filepath.Join(dir, "absent.env"),
		"RESTIC_REPOSITORY=double:", "COLEC_DIR="+dir, "COLEC_COMPOSE="+filepath.Join(bin, "compose"))
	cmd.Env = append(cmd.Env, env...)
	out, err := cmd.CombinedOutput()
	raw, _ := os.ReadFile(logFile)
	return scriptRun{log: strings.Split(strings.TrimSpace(string(raw)), "\n"), err: err, out: string(out)}
}

// first returns the index of the first command of the log that contains every part, -1 if none.
func (r scriptRun) first(parts ...string) int {
	for i, line := range r.log {
		if containsAll(line, parts) {
			return i
		}
	}
	return -1
}

// last returns the index of the last command of the log that contains every part, -1 if none.
func (r scriptRun) last(parts ...string) int {
	for i := len(r.log) - 1; i >= 0; i-- {
		if containsAll(r.log[i], parts) {
			return i
		}
	}
	return -1
}

func containsAll(line string, parts []string) bool {
	for _, p := range parts {
		if !strings.Contains(line, p) {
			return false
		}
	}
	return true
}

// Audit S-018 : un identifiant d'instantané mal tapé arrête la restauration avant qu'elle n'arrête ni ne détruise rien.
func TestRestoreRefusesAnUnknownSnapshotFirst(t *testing.T) {
	for _, args := range [][]string{{"--remplacer", "--base", "00000000"}, {"--remplacer", "--images", "00000000"}} {
		r := runScript(t, "restauration.sh", "REMPLACER\n", "", args)
		if r.err == nil {
			t.Errorf("%v: no error\n%s", args, r.out)
		}
		for _, step := range []string{" stop ", "DROP DATABASE", "pg_restore", "RENAME", "rm -rf", "restic dump"} {
			if i := r.first(step); i >= 0 {
				t.Errorf("%v: %q ran before the snapshot was found: %s", args, step, r.log[i])
			}
		}
	}
}

// Audit S-018 : une sauvegarde illisible laisse l'instance intacte ; ce qui a été restauré à côté part, l'instance
// redémarre.
func TestRestoreUndoesWhatItRestoredBeside(t *testing.T) {
	for fail, step := range map[string]string{"pg_restore": "pg_restore", "tar": "-xf -", "dump": "restic dump",
		"before1": "schema_version"} { // version 1.0, lot 9: a backup of a 0.x version
		r := runScript(t, "restauration.sh", "REMPLACER\n", fail, []string{"--remplacer"})
		if r.err == nil {
			t.Errorf("%s fails: no error\n%s", fail, r.out)
		}
		if r.first("RENAME") >= 0 || r.first("DROP DATABASE IF EXISTS colec ") >= 0 || r.first("! -name .restauration") >= 0 {
			t.Errorf("%s fails: the instance was touched:\n%s", fail, strings.Join(r.log, "\n"))
		}
		failed := r.first(step)
		dropped, removed := r.last("DROP DATABASE IF EXISTS colec_restauration"), r.last("rm -rf /data/uploads/.restauration")
		if failed < 0 || dropped <= failed || removed <= failed || r.last("up -d") <= failed {
			t.Errorf("%s fails (step %d): copy beside not removed (%d, %d) or instance not restarted:\n%s", fail, failed,
				dropped, removed, strings.Join(r.log, "\n"))
		}
	}
}

// Audit S-018 : la base et les images restaurées ne prennent la place de l'instance qu'une fois relues en entier.
func TestRestoreSwapsOnlyAfterReading(t *testing.T) {
	r := runScript(t, "restauration.sh", "REMPLACER\n", "", []string{"--remplacer"})
	if r.err != nil {
		t.Fatalf("%v\n%s", r.err, r.out)
	}
	order := []int{
		r.first("restic snapshots", "/colec.dump"), r.first("restic snapshots", "/uploads.tar"),
		r.first(" stop ", "server"), r.first("pg_restore", "colec_restauration"), r.first("-xf -"),
		r.first("RENAME TO colec_avant_"), r.first("! -name .restauration"), r.first("up -d"),
	}
	for i := 1; i < len(order); i++ {
		if order[i-1] < 0 || order[i] <= order[i-1] {
			t.Fatalf("steps out of order %v:\n%s", order, strings.Join(r.log, "\n"))
		}
	}
	if !strings.Contains(r.out, "dropdb -U colec colec_avant_") {
		t.Errorf("the old base is not named for its removal:\n%s", r.out)
	}
}

// Audit S-018 : l'essai ne laisse pas sa copie de la base, même quand il échoue en route.
func TestRestoreTrialRemovesItsCopy(t *testing.T) {
	r := runScript(t, "restauration.sh", "", "pg_restore", []string{"--essai"})
	if r.err == nil {
		t.Errorf("no error\n%s", r.out)
	}
	if r.last("DROP DATABASE IF EXISTS colec_essai") <= r.first("pg_restore", "colec_essai") {
		t.Errorf("colec_essai left behind:\n%s", strings.Join(r.log, "\n"))
	}
	if r.first(" stop ") >= 0 {
		t.Errorf("the trial stopped the instance:\n%s", strings.Join(r.log, "\n"))
	}
}

// Audit S-042 : la première commande SQL héritait du tube de la sauvegarde, et pouvait en avaler le début.
// Audit S-043 : une archive d'images tronquée, ou un compte impossible, donnait un essai réussi.
func TestRestoreTrial(t *testing.T) {
	r := runScript(t, "restauration.sh", "", "", []string{"--essai"})
	if r.err != nil || !strings.Contains(r.out, "2 dans la sauvegarde, 2 sur l'instance") || !strings.Contains(r.out, "migration") {
		t.Errorf("%v\n%s", r.err, r.out)
	}
	for _, fail := range []string{"images", "counts"} {
		if r := runScript(t, "restauration.sh", "", fail, []string{"--essai"}); r.err == nil {
			t.Errorf("%s fails: the trial succeeds\n%s", fail, r.out)
		}
	}
}

// Audit S-019 : un serveur dont les clés ne peuvent pas effacer laisse la purge du dépôt à une autre machine.
func TestBackupLeavesThePruneWhenAsked(t *testing.T) {
	for prune, want := range map[string]bool{"": true, "COLEC_PRUNE=oui": true, "COLEC_PRUNE=non": false} {
		r := runScript(t, "sauvegarde.sh", "", "", nil, prune)
		if r.err != nil {
			t.Fatalf("%q: %v\n%s", prune, r.err, r.out)
		}
		if got := r.first("restic forget") >= 0; got != want || r.first("restic backup", "colec.dump") < 0 {
			t.Errorf("%q: forget %v, want %v:\n%s", prune, got, want, strings.Join(r.log, "\n"))
		}
		// The privacy policy promises 30 days: prune keeps no pack that still holds forgotten data (restic keeps up to
		// 5 % of unused data by default, which could outlive the announced duration).
		if want && r.first("restic forget", "--keep-within 30d", "--prune", "--max-unused 0") < 0 {
			t.Errorf("%q: forget does not repack every unused byte:\n%s", prune, strings.Join(r.log, "\n"))
		}
	}
}
