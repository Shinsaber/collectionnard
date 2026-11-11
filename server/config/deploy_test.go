package config

// Guard on the deployment files (docs/tests.md § 4). A variable the server
// reads is of no use to who deploys with compose unless compose hands it over,
// and a variable .env.example proposes must change something once set. The
// defect came back twice: LOG_LEVEL (audit C-002), then GRAPH_MAX_NODES (audit
// C-012).

import (
	"os"
	"regexp"
	"sort"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

const (
	envExampleFile = "../../.env.example"
	readmeFile     = "../../README.md"
	dockerfile     = "../Dockerfile"
)

var composeFiles = []string{"../../docker-compose.yml", "../../docker-compose.prod.yml"}

// envReaders: the sources that read the environment, by the compose service
// that runs them.
var envReaders = map[string][]string{
	"server":  {"config.go", "../main.go"},
	"migrate": {"../cmd.go"},
}

var (
	// os.Getenv("X"), durationEnv("X", …): a call whose first argument is a name in capitals.
	envRead = regexp.MustCompile(`\w\("([A-Z][A-Z0-9_]+)"[,)]`)
	// A line of .env.example: `NAME=value`, or `# NAME=value` for a variable with a default.
	envProposed = regexp.MustCompile(`(?m)^(?:# ?)?([A-Z][A-Z0-9_]+)=`)
	// ${NAME}, ${NAME:-default}, ${NAME:?message} in a compose file.
	envTaken   = regexp.MustCompile(`\$\{([A-Z][A-Z0-9_]+)`)
	envSetting = regexp.MustCompile(`([A-Z][A-Z0-9_]+)=`)
)

func readFile(t *testing.T, file string) string {
	t.Helper()
	raw, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func names(re *regexp.Regexp, text string) map[string]bool {
	out := map[string]bool{}
	for _, m := range re.FindAllStringSubmatch(text, -1) {
		out[m[1]] = true
	}
	return out
}

func sorted(set map[string]bool) []string {
	out := make([]string, 0, len(set))
	for name := range set {
		out = append(out, name)
	}
	sort.Strings(out)
	return out
}

// readVariables lists the variables a compose service reads in its sources.
func readVariables(t *testing.T, service string) map[string]bool {
	t.Helper()
	out := map[string]bool{}
	for _, file := range envReaders[service] {
		for name := range names(envRead, readFile(t, file)) {
			out[name] = true
		}
	}
	return out
}

// imageVariables lists the variables the ENV instructions of the image set.
func imageVariables(t *testing.T) map[string]bool {
	t.Helper()
	out := map[string]bool{}
	inEnv := false
	for _, line := range strings.Split(readFile(t, dockerfile), "\n") {
		if strings.HasPrefix(line, "ENV ") {
			inEnv = true
		}
		if !inEnv {
			continue
		}
		for name := range names(envSetting, line) {
			out[name] = true
		}
		inEnv = strings.HasSuffix(strings.TrimSpace(line), `\`)
	}
	return out
}

// serviceEnvironments returns the environment of each service of a compose file.
func serviceEnvironments(t *testing.T, file string) map[string]map[string]string {
	t.Helper()
	var compose struct {
		Services map[string]struct {
			Environment map[string]string `yaml:"environment"`
		} `yaml:"services"`
	}
	if err := yaml.Unmarshal([]byte(readFile(t, file)), &compose); err != nil {
		t.Fatalf("%s : %v", file, err)
	}
	out := map[string]map[string]string{}
	for name, service := range compose.Services {
		out[name] = service.Environment
	}
	return out
}

// Every variable the binary reads reaches it in both compose files, or comes
// with the image; and the README names it.
func TestEnvReachesTheServer(t *testing.T) {
	if n := len(readVariables(t, "server")); n < 15 {
		t.Fatalf("only %d variables read by the server: the guard no longer reads the code", n)
	}
	image := imageVariables(t)
	readme := readFile(t, readmeFile)
	for _, file := range composeFiles {
		environments := serviceEnvironments(t, file)
		for service := range envReaders {
			environment, ok := environments[service]
			if !ok {
				t.Errorf("%s : service %s introuvable", file, service)
				continue
			}
			for _, name := range sorted(readVariables(t, service)) {
				if _, handed := environment[name]; !handed && !image[name] {
					t.Errorf("%s : %s est lue par le service %s, mais ni son environnement ni l'image (%s) ne la posent",
						file, name, service, dockerfile)
				}
			}
		}
	}
	for service := range envReaders {
		for _, name := range sorted(readVariables(t, service)) {
			if !strings.Contains(readme, "`"+name+"`") {
				t.Errorf("%s : %s est lue par le service %s, sans y être documentée", readmeFile, name, service)
			}
		}
	}
}

// .env.example and the compose files name the same variables: what the first
// proposes changes something once set, what the others read is presented.
func TestEnvExampleMatchesCompose(t *testing.T) {
	proposed := names(envProposed, readFile(t, envExampleFile))
	if len(proposed) < 15 {
		t.Fatalf("%s: only %d variables read", envExampleFile, len(proposed))
	}
	server := readVariables(t, "server")
	takenSomewhere := map[string]bool{}
	for _, file := range composeFiles {
		for _, name := range sorted(names(envTaken, readFile(t, file))) {
			takenSomewhere[name] = true
			if !proposed[name] {
				t.Errorf("%s lit ${%s}, que %s ne présente pas", file, name, envExampleFile)
			}
		}
		// A variable of the server is expected to act with either file.
		environment := serviceEnvironments(t, file)["server"]
		for _, name := range sorted(proposed) {
			if server[name] && !strings.Contains(environment[name], "${"+name) {
				t.Errorf("%s : %s est proposée par %s, mais le service server ne la prend pas de l'environnement (valeur : %q)",
					file, name, envExampleFile, environment[name])
			}
		}
	}
	for _, name := range sorted(proposed) {
		if !takenSomewhere[name] {
			t.Errorf("%s propose %s, qu'aucun fichier compose ne lit : la poser dans .env ne change rien", envExampleFile, name)
		}
	}
}
