package handler_test

// Guards on the whole API (docs/tests.md § 4).
//
// G1: every route of Router() is exercised by the tests of this package, with
// at least one success and one refusal. G2: every error code is translated by
// the front in fr and en and listed by the Error schema of the spec, and every
// error status answered in a test is declared by its operation.
//
// Known deviations are listed in testdata/*.txt; those lists may only shrink.

import (
	"flag"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/shinsaber/colec/internal/guard"
	"github.com/shinsaber/colec/internal/testutil"
	"gopkg.in/yaml.v3"
)

const (
	specFile     = "../../../api/openapi.yaml"
	localesDir   = "../../../web/src/i18n/locales"
	untestedFile = "testdata/untested_routes.txt"
	statusesFile = "testdata/undeclared_statuses.txt"
	codesFile    = "testdata/error_code_exceptions.txt"
)

// TestMain runs the suite, then the guards that need every request it made.
func TestMain(m *testing.M) {
	code := m.Run()
	// A filtered or failed run says nothing about the routes that were not called.
	if code == 0 && wholeSuite() {
		if problems := routeGuards(); len(problems) > 0 {
			fmt.Fprintln(os.Stderr, "--- FAIL: gardes des routes (G1, G2 : docs/tests.md § 4)")
			for _, p := range problems {
				fmt.Fprintln(os.Stderr, "    "+p)
			}
			fmt.Fprintln(os.Stderr, "FAIL")
			code = 1
		}
	}
	os.Exit(code)
}

func wholeSuite() bool {
	for _, name := range []string{"test.run", "test.skip", "test.list"} {
		if f := flag.Lookup(name); f != nil && f.Value.String() != "" {
			return false
		}
	}
	return true
}

// routeGuards compares the requests recorded by the test servers with the
// router (G1) and with the spec (G2).
func routeGuards() []string {
	routes, err := routerRoutes()
	if err != nil {
		return []string{err.Error()}
	}
	declared, err := specStatuses()
	if err != nil {
		return []string{err.Error()}
	}
	hits := testutil.RouteHits()

	var untested, undeclared []string
	for _, route := range routes {
		var success, refusal bool
		for _, status := range hits[route] {
			if status < http.StatusBadRequest {
				success = true
				continue
			}
			refusal = true
			if !declared[specKey(route)][strconv.Itoa(status)] {
				undeclared = append(undeclared, fmt.Sprintf("%s %d", route, status))
			}
		}
		switch {
		case !success && !refusal:
			untested = append(untested, route+" sans test")
		case !success:
			untested = append(untested, route+" sans succès")
		case !refusal:
			untested = append(untested, route+" sans refus")
		}
	}

	var problems []string
	for file, found := range map[string][]string{untestedFile: untested, statusesFile: undeclared} {
		list, err := guard.Load(file)
		if err != nil {
			return []string{err.Error()}
		}
		problems = append(problems, list.Diff(found)...)
	}
	sort.Strings(problems)
	return problems
}

// routerRoutes lists the routes of Router() as "METHOD pattern".
func routerRoutes() ([]string, error) {
	var routes []string
	h := testutil.NewTestHandler(&testutil.MockStore{})
	err := chi.Walk(h.Router(), func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if route != "/" {
			route = strings.TrimSuffix(route, "/")
		}
		routes = append(routes, method+" "+route)
		return nil
	})
	sort.Strings(routes)
	return routes, err
}

// specKey names a route the way the spec does (see TestRoutesMatchOpenAPI).
func specKey(route string) string {
	method, path, _ := strings.Cut(route, " ")
	return normalize(method, strings.Replace(path, "/*", "/{filename}", 1))
}

// apiSpec is what the guards read of api/openapi.yaml.
type apiSpec struct {
	Servers []struct {
		URL string `yaml:"url"`
	} `yaml:"servers"`
	Paths      map[string]map[string]yaml.Node `yaml:"paths"`
	Components struct {
		Schemas map[string]yaml.Node `yaml:"schemas"`
	} `yaml:"components"`
}

func readSpec() (*apiSpec, error) {
	raw, err := os.ReadFile(specFile)
	if err != nil {
		return nil, err
	}
	var spec apiSpec
	if err := yaml.Unmarshal(raw, &spec); err != nil {
		return nil, fmt.Errorf("%s : %w", specFile, err)
	}
	if len(spec.Servers) == 0 {
		return nil, fmt.Errorf("%s : aucune entrée servers", specFile)
	}
	return &spec, nil
}

// specStatuses returns the statuses each operation of the spec declares.
func specStatuses() (map[string]map[string]bool, error) {
	spec, err := readSpec()
	if err != nil {
		return nil, err
	}
	out := map[string]map[string]bool{}
	for p, ops := range spec.Paths {
		for method, node := range ops {
			switch method {
			case "get", "post", "put", "delete", "patch":
			default:
				continue
			}
			var op struct {
				Responses map[string]yaml.Node `yaml:"responses"`
			}
			if err := node.Decode(&op); err != nil {
				return nil, fmt.Errorf("%s : %s %s : %w", specFile, method, p, err)
			}
			statuses := map[string]bool{}
			for status := range op.Responses {
				statuses[status] = true
			}
			out[normalize(method, spec.Servers[0].URL+p)] = statuses
		}
	}
	return out, nil
}

// TestErrorCodes checks every code emitted by the handlers and the middleware
// against the translations of the front and the enum of the Error schema (G2).
func TestErrorCodes(t *testing.T) {
	emitted := emittedCodes(t)
	if len(emitted) < 20 {
		t.Fatalf("only %d error codes found: the guard no longer reads the code", len(emitted))
	}
	spec, err := readSpec()
	if err != nil {
		t.Fatal(err)
	}
	var schema struct {
		Properties struct {
			Error struct {
				Enum []string `yaml:"enum"`
			} `yaml:"error"`
		} `yaml:"properties"`
	}
	node := spec.Components.Schemas["Error"]
	if err := node.Decode(&schema); err != nil {
		t.Fatalf("schema Error: %v", err)
	}
	listed := map[string]bool{}
	for _, code := range schema.Properties.Error.Enum {
		listed[code] = true
	}
	fr, en := translatedCodes(t, "fr"), translatedCodes(t, "en")

	var gaps []string
	for code := range emitted {
		if !fr[code] {
			gaps = append(gaps, code+" sans traduction fr")
		}
		if !en[code] {
			gaps = append(gaps, code+" sans traduction en")
		}
		if !listed[code] {
			gaps = append(gaps, code+" absent de l'enum du schéma Error")
		}
	}
	// A code the server no longer emits must leave the contract and the catalogues.
	for code := range listed {
		if _, ok := emitted[code]; !ok {
			gaps = append(gaps, code+" dans l'enum du schéma Error, jamais émis")
		}
	}
	for lang, codes := range map[string]map[string]bool{"fr": fr, "en": en} {
		for code := range codes {
			if _, ok := emitted[code]; !ok {
				gaps = append(gaps, code+" traduit en "+lang+", jamais émis")
			}
		}
	}
	guard.Check(t, codesFile, gaps)
}

// emittedCodes reads, in the source of the handlers and of the middleware, the
// codes given to respondError / writeError and to model.APIError literals.
func emittedCodes(t *testing.T) map[string]token.Position {
	t.Helper()
	codes := map[string]token.Position{}
	fset := token.NewFileSet()
	for _, dir := range []string{".", "../middleware"} {
		files, err := filepath.Glob(filepath.Join(dir, "*.go"))
		if err != nil {
			t.Fatal(err)
		}
		for _, name := range files {
			if strings.HasSuffix(name, "_test.go") {
				continue
			}
			file, err := parser.ParseFile(fset, name, nil, parser.SkipObjectResolution)
			if err != nil {
				t.Fatal(err)
			}
			for _, decl := range file.Decls {
				fn, ok := decl.(*ast.FuncDecl)
				if !ok || fn.Body == nil {
					continue
				}
				// These two only forward the code they are given.
				forwards := fn.Name.Name == "respondError" || fn.Name.Name == "writeError"
				ast.Inspect(fn.Body, func(n ast.Node) bool {
					value := errorCodeExpr(n)
					if value == nil {
						return true
					}
					lit, ok := value.(*ast.BasicLit)
					if !ok || lit.Kind != token.STRING {
						if !forwards {
							t.Errorf("%s : code d'erreur non littéral, le garde ne peut pas le lire", fset.Position(value.Pos()))
						}
						return true
					}
					code, _ := strconv.Unquote(lit.Value)
					if _, seen := codes[code]; !seen {
						codes[code] = fset.Position(lit.Pos())
					}
					return true
				})
			}
		}
	}
	return codes
}

// errorCodeExpr returns the expression that carries an error code in n: the
// third argument of respondError / writeError, or the Error field of an
// APIError literal.
func errorCodeExpr(n ast.Node) ast.Expr {
	switch n := n.(type) {
	case *ast.CallExpr:
		if id, ok := n.Fun.(*ast.Ident); ok && (id.Name == "respondError" || id.Name == "writeError") && len(n.Args) == 4 {
			return n.Args[2]
		}
	case *ast.CompositeLit:
		if sel, ok := n.Type.(*ast.SelectorExpr); !ok || sel.Sel.Name != "APIError" {
			return nil
		}
		for _, elt := range n.Elts {
			if kv, ok := elt.(*ast.KeyValueExpr); ok {
				if key, ok := kv.Key.(*ast.Ident); ok && key.Name == "Error" {
					return kv.Value
				}
			}
		}
	}
	return nil
}

var apiCodeKey = regexp.MustCompile(`^    ([a-z_]+):`)

// translatedCodes reads the keys of the `api` block of errors.ts.
func translatedCodes(t *testing.T, lang string) map[string]bool {
	t.Helper()
	file := filepath.Join(localesDir, lang, "errors.ts")
	raw, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	codes := map[string]bool{}
	inAPI := false
	for _, line := range strings.Split(string(raw), "\n") {
		switch {
		case line == "  api: {":
			inAPI = true
		case inAPI && line == "  },":
			inAPI = false
		case inAPI:
			if m := apiCodeKey.FindStringSubmatch(line); m != nil {
				codes[m[1]] = true
			}
		}
	}
	if len(codes) < 20 {
		t.Fatalf("%s: only %d codes read in the api block", file, len(codes))
	}
	return codes
}

// A secret in a path ends up in the access logs: nginx writes $uri, the server
// its path. A token goes in the query string, which neither logs, or in the
// body; and the nginx format must write neither the query string nor the
// Referer, which carries the URL of the page, token included (audits S-003 and
// S-010).
func TestNoSecretInPathNorLogs(t *testing.T) {
	routes, err := routerRoutes()
	if err != nil {
		t.Fatal(err)
	}
	for _, route := range routes {
		for _, param := range pathParam.FindAllString(route, -1) {
			if strings.Contains(strings.ToLower(param), "token") {
				t.Errorf("%s : jeton dans le chemin (%s), le passer en paramètre de requête ou dans le corps", route, param)
			}
		}
	}

	const nginxFile = "../../../web/nginx.conf"
	raw, err := os.ReadFile(nginxFile)
	if err != nil {
		t.Fatal(err)
	}
	conf := string(raw)
	formats := map[string]string{}
	for _, m := range regexp.MustCompile(`(?m)^\s*log_format\s+(\w+)\s+((?:'[^']*'\s*)+);`).FindAllStringSubmatch(conf, -1) {
		formats[m[1]] = m[2]
	}
	if len(formats) == 0 {
		t.Fatalf("%s : aucun log_format lu, le garde ne voit plus le journal", nginxFile)
	}
	// What may carry a token: the request line and its query string, the Referer, the credentials.
	forbidden := []string{"$request", "$request_uri", "$args", "$query_string", "$http_referer", "$http_authorization", "$http_cookie"}
	variable := regexp.MustCompile(`\$[a-z0-9_]+`)
	for name, format := range formats {
		for _, v := range variable.FindAllString(format, -1) {
			if slices.Contains(forbidden, v) || strings.HasPrefix(v, "$arg_") {
				t.Errorf("%s : le format %s écrit %s, qui peut porter un jeton", nginxFile, name, v)
			}
		}
	}
	// Every access log uses one of these formats: the default one writes $request and the Referer.
	logs := regexp.MustCompile(`(?m)^\s*access_log\s+([^;]+);`).FindAllStringSubmatch(conf, -1)
	if len(logs) == 0 {
		t.Errorf("%s : aucun access_log, le format par défaut de nginx s'applique", nginxFile)
	}
	for _, m := range logs {
		fields := strings.Fields(m[1])
		if fields[0] == "off" {
			continue
		}
		if len(fields) < 2 || formats[fields[1]] == "" {
			t.Errorf("%s : access_log %s sans format de ce fichier", nginxFile, m[1])
		}
	}
}

// The pages that carry a token in their URL (/share, /register, /reset-password,
// /friend) must not send it as a Referer with every call they make: nginx
// writes the Referer in its error log whatever the access log format. The
// policy never sends a path to the same origin (audit S-010).
func TestReferrerPolicySendsNoPath(t *testing.T) {
	const file = "../../../web/nginx-security-headers.conf"
	raw, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`(?m)^\s*add_header\s+Referrer-Policy\s+"?([a-z-]+)"?`).FindStringSubmatch(string(raw))
	if m == nil {
		t.Fatalf("%s : en-tête Referrer-Policy absent (le défaut des navigateurs envoie l'URL complète à la même origine)", file)
	}
	if !slices.Contains([]string{"no-referrer", "origin", "strict-origin"}, m[1]) {
		t.Errorf("%s : Referrer-Policy %s envoie le chemin et la chaîne de requête de la page à la même origine", file, m[1])
	}
}
