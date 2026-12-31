package config

// Guards on the hardening of the example deployment (audit of 2026-12-21, lot B): docker-compose.prod.yml, the
// Dockerfiles and the CI keep what the audit asked for.

import (
	"net/url"
	"regexp"
	"strings"
	"testing"

	"github.com/shinsaber/colec/internal/dbmigrate"
	"gopkg.in/yaml.v3"
)

const (
	prodCompose = "../../docker-compose.prod.yml"
	ciFile      = "../../.github/workflows/ci.yml"
	weeklyFile  = "../../.github/workflows/images-hebdo.yml"
)

type composeService struct {
	Environment map[string]string `yaml:"environment"`
	Ports       []string          `yaml:"ports"`
	User        string            `yaml:"user"`
	CapDrop     []string          `yaml:"cap_drop"`
	SecurityOpt []string          `yaml:"security_opt"`
	Logging     *struct {
		Options map[string]string `yaml:"options"`
	} `yaml:"logging"`
}

func composeServices(t *testing.T, file string) map[string]composeService {
	t.Helper()
	var compose struct {
		Services map[string]composeService `yaml:"services"`
	}
	if err := yaml.Unmarshal([]byte(readFile(t, file)), &compose); err != nil {
		t.Fatalf("%s : %v", file, err)
	}
	if len(compose.Services) < 4 {
		t.Fatalf("%s : %d services read", file, len(compose.Services))
	}
	return compose.Services
}

// Audit S-020 : sans réglage, le port publié ne répond que sur la boucle locale, pour le reverse-proxy de l'hôte ;
// Docker publie ses ports avant le pare-feu de l'hôte. Audit S-045 : le fichier de développement aussi, dont le jeu de
// démonstration crée le compte admin / admin.
func TestComposePublishesOnLoopbackOnly(t *testing.T) {
	loopback := regexp.MustCompile(`^(127\.0\.0\.1:\d+|\$\{[A-Z_]+:-127\.0\.0\.1:\d+\}):\d+$`)
	for _, file := range composeFiles {
		published := 0
		for name, service := range composeServices(t, file) {
			for _, port := range service.Ports {
				published++
				if !loopback.MatchString(port) {
					t.Errorf("%s : le service %s publie %q, hors de 127.0.0.1 par défaut", file, name, port)
				}
			}
		}
		if published == 0 {
			t.Errorf("%s : aucun port publié lu", file)
		}
	}
	if !regexp.MustCompile(`(?m)^# ?WEB_PORT=127\.0\.0\.1:\d+$`).MatchString(readFile(t, envExampleFile)) {
		t.Errorf("%s : WEB_PORT n'y est pas proposé sur 127.0.0.1", envExampleFile)
	}
}

// Audit S-021 : le serveur se connecte avec le rôle applicatif, les migrations avec le propriétaire des tables, qui
// ouvre le rôle applicatif avec son mot de passe.
func TestComposeConnectsTheServerWithItsRole(t *testing.T) {
	for _, file := range composeFiles {
		services := composeServices(t, file)
		user := func(service string) string {
			raw := strings.NewReplacer("${", "", "}", "").Replace(services[service].Environment["DATABASE_URL"])
			u, err := url.Parse(raw)
			if err != nil || u.User == nil {
				t.Fatalf("%s : DATABASE_URL de %s illisible : %v", file, service, err)
			}
			pw, _ := u.User.Password()
			return u.User.Username() + ":" + pw
		}
		if got := user("server"); got != dbmigrate.AppRole+":POSTGRES_APP_PASSWORD" {
			t.Errorf("%s : le serveur se connecte en %q, pas avec le rôle %s", file, got, dbmigrate.AppRole)
		}
		if got := user("migrate"); got != "colec:POSTGRES_PASSWORD" {
			t.Errorf("%s : les migrations se connectent en %q, pas avec le propriétaire", file, got)
		}
		if pw := services["migrate"].Environment["POSTGRES_APP_PASSWORD"]; !strings.HasPrefix(pw, "${POSTGRES_APP_PASSWORD:?") {
			t.Errorf("%s : migrate n'exige pas POSTGRES_APP_PASSWORD (%q)", file, pw)
		}
	}
}

// Audit S-028 : les journaux de Docker de chaque service sont bornés.
func TestProductionLogsAreBounded(t *testing.T) {
	for name, service := range composeServices(t, prodCompose) {
		if service.Logging == nil || service.Logging.Options["max-size"] == "" || service.Logging.Options["max-file"] == "" {
			t.Errorf("%s : les journaux de Docker du service %s ne sont pas bornés", prodCompose, name)
		}
	}
}

// Audit S-028 : le dossier des journaux, partagé par nginx et le serveur, n'est ouvert qu'à leur groupe commun.
func TestLogDirectoryIsOpenToItsGroupOnly(t *testing.T) {
	for _, file := range []string{dockerfile, "../../web/Dockerfile"} {
		raw := readFile(t, file)
		if strings.Contains(raw, "0777") || !strings.Contains(raw, "2770 /var/log/colec") ||
			!strings.Contains(raw, "-g 10002 colec-logs") {
			t.Errorf("%s : /var/log/colec n'est pas réservé au groupe colec-logs (gid 10002, mode 2770)", file)
		}
	}
}

// Audit S-037 : la couche des correctifs d'Alpine (apk upgrade) d'une image publiée n'est jamais relue du cache, sans
// quoi l'image partie n'est pas celle que Trivy a vue ; et l'image publiée est analysée chaque semaine.
func TestPublishedImagesAreFreshAndScanned(t *testing.T) {
	for _, file := range []string{dockerfile, "../../web/Dockerfile"} {
		raw := readFile(t, file)
		stages := regexp.MustCompile(`(?m)^FROM .*$`).FindAllStringIndex(raw, -1)
		last := raw[stages[len(stages)-1][0]:]
		if !regexp.MustCompile(`^FROM \S+ AS final\n`).MatchString(last) || !strings.Contains(last, "RUN apk upgrade") {
			t.Errorf("%s : l'étape finale, qui met Alpine à jour, ne s'appelle pas « final »", file)
		}
	}
	type step struct {
		Uses string         `yaml:"uses"`
		With map[string]any `yaml:"with"`
	}
	var ci struct {
		Jobs map[string]struct {
			Steps []step `yaml:"steps"`
		} `yaml:"jobs"`
	}
	if err := yaml.Unmarshal([]byte(readFile(t, ciFile)), &ci); err != nil {
		t.Fatal(err)
	}
	pushed := 0
	for name, job := range ci.Jobs {
		for _, s := range job.Steps {
			if !strings.HasPrefix(s.Uses, "docker/build-push-action@") || s.With["push"] != true {
				continue
			}
			pushed++
			if s.With["no-cache-filters"] != "final" {
				t.Errorf("ci.yml : le job %s publie une étape finale qui peut venir du cache", name)
			}
		}
	}
	if pushed == 0 {
		t.Error("ci.yml : aucune publication d'image lue")
	}
	weekly := readFile(t, weeklyFile)
	for _, want := range []string{"schedule:", "- cron:", "trivy image", "--exit-code 1", "-server", "-web"} {
		if !strings.Contains(weekly, want) {
			t.Errorf("%s : %q absent, l'image publiée n'est plus analysée chaque semaine", weeklyFile, want)
		}
	}
}

// Audit S-044 : « always » gardait un an, dans le navigateur, la réponse 404 ou 502 d'un fichier.
func TestImmutableCacheIsNotForErrors(t *testing.T) {
	conf := readFile(t, "../../web/nginx.conf")
	headers := regexp.MustCompile(`(?m)^\s*add_header Cache-Control "[^"]*immutable"[^;]*;`).FindAllString(conf, -1)
	if len(headers) < 2 {
		t.Fatalf("web/nginx.conf : %d en-têtes immutable lus", len(headers))
	}
	for _, h := range headers {
		if strings.Contains(h, "always") {
			t.Errorf("web/nginx.conf : %s vaut aussi pour les erreurs", strings.TrimSpace(h))
		}
	}
}

// Audit S-030 : aucun conteneur de la production ne garde de capacité, ni ne peut en gagner.
func TestProductionContainersDropTheirCapabilities(t *testing.T) {
	for name, service := range composeServices(t, prodCompose) {
		if strings.Join(service.CapDrop, ",") != "ALL" || !strings.Contains(strings.Join(service.SecurityOpt, ","), "no-new-privileges:true") {
			t.Errorf("%s : le service %s garde des capacités (cap_drop %v, security_opt %v)", prodCompose, name,
				service.CapDrop, service.SecurityOpt)
		}
	}
}

// Audit S-030 : une action de la CI est épinglée sur une seule empreinte, et `npm ci` n'exécute aucun script
// d'installation (en CI comme dans l'image).
func TestSupplyChainPinsAndScripts(t *testing.T) {
	ci := readFile(t, ciFile) + readFile(t, weeklyFile)
	if loose := regexp.MustCompile(`uses: [^\n]*@[^0-9a-f\n][^\n]*`).FindAllString(ci, -1); len(loose) != 0 {
		t.Errorf("actions sans empreinte : %q", loose)
	}
	pins := map[string]map[string]bool{}
	for _, m := range regexp.MustCompile(`uses: ([\w.-]+/[\w.-]+)@([0-9a-f]{40})`).FindAllStringSubmatch(ci, -1) {
		if pins[m[1]] == nil {
			pins[m[1]] = map[string]bool{}
		}
		pins[m[1]][m[2]] = true
	}
	if len(pins) < 5 {
		t.Fatalf("ci.yml : %d actions épinglées lues", len(pins))
	}
	for action, shas := range pins {
		if len(shas) != 1 {
			t.Errorf("ci.yml : %s est épinglée sur %d empreintes", action, len(shas))
		}
	}
	for _, file := range []string{ciFile, "../../web/Dockerfile"} {
		// Une commande (pas l'intitulé d'une étape) : après `run:`, `&&` ou `RUN`.
		calls := regexp.MustCompile(`(?:run:|&&|RUN)\s*npm ci[^\n'"&]*`).FindAllString(readFile(t, file), -1)
		if len(calls) == 0 {
			t.Errorf("%s : aucun npm ci lu", file)
		}
		for _, call := range calls {
			if !strings.Contains(call, "--ignore-scripts") {
				t.Errorf("%s : %q exécute les scripts d'installation", file, call)
			}
		}
	}
}

// Retour du 2026-12-31 : construite depuis une machine en `umask 0077`, l'image gardait des fichiers lisibles par root
// seul, et ni le serveur ni nginx ne démarraient. Les donner à leur utilisateur (`--chown`) lui permettrait de les
// réécrire : ils restent à root, lisibles par tous.
func TestImageFilesReadableNotOwned(t *testing.T) {
	const chmod = "--chmod=u=rwX,go=rX"
	for _, file := range []string{"../Dockerfile", "../../web/Dockerfile"} {
		_, final, found := strings.Cut(readFile(t, file), " AS final\n")
		if !found {
			t.Fatalf("%s : étape « final » introuvable", file)
		}
		copies := regexp.MustCompile(`(?m)^(?:COPY|ADD) .*$`).FindAllString(final, -1)
		if len(copies) == 0 {
			t.Errorf("%s : aucune copie lue dans l'étape « final »", file)
		}
		for _, line := range copies {
			if !strings.Contains(line, chmod+" ") || strings.Contains(line, "--chown") {
				t.Errorf("%s : %q, attendu %s et aucun --chown", file, line, chmod)
			}
		}
	}
}
