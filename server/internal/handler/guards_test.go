package handler_test

// Guards on the whole API (docs/tests.md § 4).
//
// G1: every route of Router() is exercised by the tests of this package, with
// at least one success and one refusal. G2: every error code is translated by
// the front in fr and en and listed by the Error schema of the spec, and every
// error answered in a test is declared by its operation: its status, and its
// code, named by the response of that status.
//
// Known deviations are listed in testdata/*.txt; those lists may only shrink.

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/guard"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/testutil"
	"gopkg.in/yaml.v3"
)

const (
	specFile     = "../../../api/openapi.yaml"
	localesDir   = "../../../web/src/i18n/locales"
	untestedFile = "testdata/untested_routes.txt"
	statusesFile = "testdata/undeclared_statuses.txt"
	unnamedFile  = "testdata/unnamed_codes.txt"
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
	declared, err := specResponses()
	if err != nil {
		return []string{err.Error()}
	}
	hits := testutil.RouteHits()

	var untested, undeclared, unnamed, unforbidden []string
	for _, route := range routes {
		var success, refusal, forbidden bool
		for _, answer := range hits[route] {
			if answer.Status < http.StatusBadRequest {
				success = true
				continue
			}
			refusal = true
			forbidden = forbidden || answer.Code == "forbidden"
			response, ok := declared[specKey(route)][strconv.Itoa(answer.Status)]
			switch {
			case !ok:
				undeclared = append(undeclared, fmt.Sprintf("%s %d", route, answer.Status))
			case answer.Code != "" && !response.named[answer.Code]:
				unnamed = append(unnamed, fmt.Sprintf("%s %d %s", route, answer.Status, answer.Code))
			}
		}
		if response, ok := declared[specKey(route)]["403"]; ok && response.named["forbidden"] && !forbidden {
			unforbidden = append(unforbidden, route+" : la spec réserve cette route à un rôle (403 forbidden), aucun test ne le voit refuser")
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

	// Audit C-033: reads open to every member were declared reserved.
	problems := unforbidden
	for file, found := range map[string][]string{untestedFile: untested, statusesFile: undeclared, unnamedFile: unnamed} {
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
		Schemas    map[string]yaml.Node    `yaml:"schemas"`
		Responses  map[string]specResponse `yaml:"responses"`
		Parameters map[string]yaml.Node    `yaml:"parameters"`
	} `yaml:"components"`
}

// specResponse is a response of an operation, or the component it refers to.
type specResponse struct {
	Ref         string `yaml:"$ref"`
	Description string `yaml:"description"`
	Content     map[string]struct {
		Schema struct {
			Ref string `yaml:"$ref"`
		} `yaml:"schema"`
		Example struct {
			Error string `yaml:"error"`
		} `yaml:"example"`
	} `yaml:"content"`
}

// declaredResponse is what the spec says of one status of an operation.
type declaredResponse struct {
	named   map[string]bool // what it quotes or gives as an example: the error codes it names
	isError bool            // its body is the Error schema
}

var quotedCode = regexp.MustCompile("`([a-z_]+)`")

// read adds to d what a response declares: the error codes it names (the one
// of its example, those its description quotes) and whether it is an Error.
func (r specResponse) read(d *declaredResponse) {
	for _, m := range quotedCode.FindAllStringSubmatch(r.Description, -1) {
		d.named[m[1]] = true
	}
	for _, content := range r.Content {
		if content.Example.Error != "" {
			d.named[content.Example.Error] = true
		}
		if content.Schema.Ref == "#/components/schemas/Error" {
			d.isError = true
		}
	}
}

// errorEnum lists the codes of the Error schema.
func errorEnum(spec *apiSpec) (map[string]bool, error) {
	var schema struct {
		Properties struct {
			Error struct {
				Enum []string `yaml:"enum"`
			} `yaml:"error"`
		} `yaml:"properties"`
	}
	node := spec.Components.Schemas["Error"]
	if err := node.Decode(&schema); err != nil {
		return nil, fmt.Errorf("%s : schéma Error : %w", specFile, err)
	}
	listed := map[string]bool{}
	for _, code := range schema.Properties.Error.Enum {
		listed[code] = true
	}
	return listed, nil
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

// specResponses returns, for each operation of the spec, the statuses it
// declares and what each of them says.
func specResponses() (map[string]map[string]declaredResponse, error) {
	spec, err := readSpec()
	if err != nil {
		return nil, err
	}
	const refPrefix = "#/components/responses/"
	out := map[string]map[string]declaredResponse{}
	for p, ops := range spec.Paths {
		for method, node := range ops {
			switch method {
			case "get", "post", "put", "delete", "patch":
			default:
				continue
			}
			var op struct {
				Responses map[string]specResponse `yaml:"responses"`
			}
			if err := node.Decode(&op); err != nil {
				return nil, fmt.Errorf("%s : %s %s : %w", specFile, method, p, err)
			}
			statuses := map[string]declaredResponse{}
			for status, response := range op.Responses {
				d := declaredResponse{named: map[string]bool{}}
				response.read(&d)
				if response.Ref != "" {
					component, ok := spec.Components.Responses[strings.TrimPrefix(response.Ref, refPrefix)]
					if !ok {
						return nil, fmt.Errorf("%s : %s %s %s : réponse %s introuvable", specFile, method, p, status, response.Ref)
					}
					component.read(&d)
				}
				statuses[status] = d
			}
			out[normalize(method, spec.Servers[0].URL+p)] = statuses
		}
	}
	return out, nil
}

// Two errors need no test of their own to be answered: any operation can fail
// on the server side, and every route behind a token refuses an invalid one.
// The spec declares 500 on every operation, and 401 wherever the router
// answers it (audit C-010: /share* without 401, /external/* without 500).
func TestSpecDeclaresCommonErrors(t *testing.T) {
	declared, err := specResponses()
	if err != nil {
		t.Fatal(err)
	}
	routes, err := routerRoutes()
	if err != nil {
		t.Fatal(err)
	}
	// Served without the recorder: these requests are no test of their route (G1).
	router := testutil.NewTestHandler(&testutil.MockStore{}).Router()
	refused := 0
	for _, route := range routes {
		responses, ok := declared[specKey(route)]
		if !ok {
			continue // TestRoutesMatchOpenAPI reports it
		}
		if _, ok := responses["500"]; !ok {
			t.Errorf("%s : 500 non déclaré dans la spec", route)
		}
		method, pattern, _ := strings.Cut(route, " ")
		req := httptest.NewRequest(method, pathParam.ReplaceAllString(pattern, uuid.NewString()), nil)
		req.Header.Set("Authorization", "Bearer invalid")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			continue
		}
		refused++
		if _, ok := responses["401"]; !ok {
			t.Errorf("%s : refuse un jeton invalide (401), statut non déclaré dans la spec", route)
		}
	}
	if refused < 100 {
		t.Fatalf("only %d routes refused an invalid token: the guard no longer reaches the router", refused)
	}
}

// Every write behind a token waits for the terms (audit S-026): any operation
// that refuses a member with terms to accept names terms_pending in its 403,
// whether a test provokes it or not.
func TestSpecDeclaresTermsPending(t *testing.T) {
	declared, err := specResponses()
	if err != nil {
		t.Fatal(err)
	}
	routes, err := routerRoutes()
	if err != nil {
		t.Fatal(err)
	}
	mock := &testutil.MockStore{SessionStateFn: func(context.Context, uuid.UUID) (*model.SessionState, error) {
		return &model.SessionState{Role: model.RoleAdmin, TermsPending: true}, nil
	}}
	// Served without the recorder: these requests are no test of their route (G1).
	router := testutil.NewTestHandler(mock).Router()
	refused := 0
	for _, route := range routes {
		responses, ok := declared[specKey(route)]
		if !ok {
			continue // TestRoutesMatchOpenAPI reports it
		}
		method, pattern, _ := strings.Cut(route, " ")
		req := httptest.NewRequest(method, pathParam.ReplaceAllString(pattern, uuid.NewString()), nil)
		req.Header.Set("Authorization", "Bearer "+testutil.AdminToken())
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		var e model.APIError
		if rec.Code != http.StatusForbidden || json.Unmarshal(rec.Body.Bytes(), &e) != nil || e.Error != "terms_pending" {
			continue
		}
		refused++
		if !responses["403"].named["terms_pending"] {
			t.Errorf("%s : refuse un membre qui doit accepter les conditions, 403 `terms_pending` non nommé dans la spec", route)
		}
	}
	if refused < 100 {
		t.Fatalf("only %d routes refused a member with terms to accept: the guard no longer reaches the router", refused)
	}
}

// An error response says which codes it carries, whether a test provokes it or
// not: every response whose body is the Error schema names at least one code
// of the enum (audits C-009 and C-010).
func TestSpecErrorResponsesNameACode(t *testing.T) {
	spec, err := readSpec()
	if err != nil {
		t.Fatal(err)
	}
	listed, err := errorEnum(spec)
	if err != nil {
		t.Fatal(err)
	}
	declared, err := specResponses()
	if err != nil {
		t.Fatal(err)
	}
	checked := 0
	for op, responses := range declared {
		for status, response := range responses {
			if status < "400" || !response.isError {
				continue
			}
			checked++
			names := false
			for code := range response.named {
				names = names || listed[code]
			}
			if !names {
				t.Errorf("%s %s : la réponse ne nomme aucun code d'erreur (entre accents graves dans sa description, ou par son exemple)", op, status)
			}
		}
	}
	if checked < 500 {
		t.Fatalf("only %d error responses read: the guard no longer reads the spec", checked)
	}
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
	listed, err := errorEnum(spec)
	if err != nil {
		t.Fatal(err)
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
// its path. A token goes in the X-Token header or in the body, never in the
// query string either, that the error log of nginx writes whole when the server
// fails (Phase 8, lot 5); and the nginx format must write neither the query
// string nor the Referer, which carries the URL of the page, token included
// (audits S-003 and S-010).
func TestNoSecretInPathNorLogs(t *testing.T) {
	routes, err := routerRoutes()
	if err != nil {
		t.Fatal(err)
	}
	for _, route := range routes {
		for _, param := range pathParam.FindAllString(route, -1) {
			if strings.Contains(strings.ToLower(param), "token") {
				t.Errorf("%s : jeton dans le chemin (%s), le passer dans l'en-tête X-Token ou dans le corps", route, param)
			}
		}
	}
	spec, err := os.ReadFile(specFile)
	if err != nil {
		t.Fatal(err)
	}
	inQuery := regexp.MustCompile(`name:\s*([A-Za-z_-]*[Tt]oken[A-Za-z_-]*)[\s,]+in:\s*query`)
	for _, m := range inQuery.FindAllStringSubmatch(string(spec), -1) {
		t.Errorf("%s : jeton en paramètre de requête (%s), que le journal d'erreurs de nginx écrit ; le passer dans l'en-tête X-Token", specFile, m[1])
	}
	if !strings.Contains(string(spec), "name: X-Token") {
		t.Errorf("%s : l'en-tête X-Token n'est plus déclaré, le garde ne lit plus les jetons", specFile)
	}

	// The access log moved to a template of the image (Phase 8, lot 3): both files are read as one.
	const nginxFile = "../../../web/nginx.conf"
	var conf string
	for _, file := range []string{nginxFile, "../../../web/nginx-access-log.inc.template"} {
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		conf += string(raw) + "\n"
	}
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

// The public reads are limited by IP address in nginx (audit 2026-11-11, Phase 8 lot 5): the pages of a profile or
// a collection, the share links, the legal texts, the visitors' notices; the rest of the API, behind a token, is bounded
// by account (handler/rate.go). An IPv6 address counts by its /64 prefix, its first 8 bytes (audit S-016), like
// middleware.RateKey.
func TestNginxLimitsPublicReads(t *testing.T) {
	raw, err := os.ReadFile("../../../web/nginx.conf")
	if err != nil {
		t.Fatal(err)
	}
	conf := string(raw)
	if !regexp.MustCompile(`(?m)^limit_req_zone\s+\$public_reads_key\s+zone=public_reads:`).MatchString(conf) {
		t.Fatal("web/nginx.conf : pas de zone public_reads par adresse IP (clé $public_reads_key)")
	}
	if !regexp.MustCompile(`(?s)map \$binary_remote_addr \$public_reads_key \{\s*"~\^\(\?s\)\(\?<prefix>\.\{8\}\)\.\{8\}\$" \$prefix;\s*default\s+\$binary_remote_addr;\s*\}`).MatchString(conf) {
		t.Fatal("web/nginx.conf : la clé de public_reads doit compter une IPv6 par son /64 (audit S-016)")
	}
	var limited []*regexp.Regexp
	for _, m := range regexp.MustCompile(`(?s)location ~ (\S+) \{([^}]*)\}`).FindAllStringSubmatch(conf, -1) {
		if strings.Contains(m[2], "limit_req zone=public_reads") {
			limited = append(limited, regexp.MustCompile(m[1]))
		}
	}
	matched := func(path string) bool {
		return slices.ContainsFunc(limited, func(re *regexp.Regexp) bool { return re.MatchString(path) })
	}
	for _, path := range []string{"/api/v1/public/users/camille", "/api/v1/public/collections/x/items", "/api/v1/share",
		"/api/v1/share/items", "/api/v1/legal/terms", "/api/v1/notices", "/api/v1/notices/status"} {
		if !matched(path) {
			t.Errorf("web/nginx.conf : %s n'est pas limité par adresse IP", path)
		}
	}
	for _, path := range []string{"/api/v1/items", "/api/v1/publications", "/api/v1/shared-items", "/api/v1/auth/login"} {
		if matched(path) {
			t.Errorf("web/nginx.conf : %s pris pour une lecture publique", path)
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

// G14 — Phase 8, lot 0 (docs/cadre-legal.md § 2.1): the browser
// calls no third party, so no visitor's address leaves for another site and no
// consent banner is needed. The policy of nginx names no origin but its own, and
// index.html loads nothing from elsewhere (the dev server sends no policy).
// Adding an origin is a decision of the maintainer, who reviews § 2.1 first.
func TestCSPNamesNoThirdParty(t *testing.T) {
	const headers = "../../../web/nginx-security-headers.conf"
	allowed := []string{"'self'", "'none'", "'unsafe-inline'", "'wasm-unsafe-eval'", "data:", "blob:"}
	policy := regexp.MustCompile(`(?m)^\s*add_header\s+Content-Security-Policy\s+"([^"]+)"`)
	for _, file := range []string{headers, "../../../web/nginx.conf"} {
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		policies := policy.FindAllStringSubmatch(string(raw), -1)
		switch {
		case file == headers && len(policies) != 1:
			t.Fatalf("%s : %d Content-Security-Policy lues, une attendue : le garde ne voit plus la politique", file, len(policies))
		case file != headers && len(policies) > 0:
			t.Errorf("%s : Content-Security-Policy hors de %s, que le garde lit", file, headers)
		}
		for _, p := range policies {
			directives := map[string]bool{}
			for _, d := range strings.Split(p[1], ";") {
				fields := strings.Fields(d)
				if len(fields) == 0 {
					continue
				}
				directives[fields[0]] = true
				for _, src := range fields[1:] {
					if !slices.Contains(allowed, src) {
						t.Errorf("%s : %s autorise %s, une origine tierce (consentement à revoir : docs/cadre-legal.md § 2.1)", file, fields[0], src)
					}
				}
			}
			if !directives["default-src"] {
				t.Errorf("%s : pas de default-src, une ressource non nommée viendrait de partout", file)
			}
		}
	}
	const index = "../../../web/index.html"
	raw, err := os.ReadFile(index)
	if err != nil {
		t.Fatal(err)
	}
	for _, m := range regexp.MustCompile(`(?i)\b(?:src|href)\s*=\s*["']((?:https?:)?//[^"']*)`).FindAllStringSubmatch(string(raw), -1) {
		t.Errorf("%s charge %s, hors de l'application", index, m[1])
	}
}

// G15 — Phase 8, lot 0: every cookie the server sets is declared, with its
// purpose, in testdata/cookies.txt, which the privacy policy repeats. One
// today: the refresh token (__Secure-colec_refresh).
// A cookie is an http.Cookie literal with a literal name; a Set-Cookie header
// written by hand would escape the list.
func TestCookiesAreDeclared(t *testing.T) {
	var names []string
	fset := token.NewFileSet()
	err := filepath.WalkDir("../..", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if d.Name() == "testdata" {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		file, err := parser.ParseFile(fset, path, nil, parser.SkipObjectResolution)
		if err != nil {
			return err
		}
		ast.Inspect(file, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.CompositeLit:
				if name, ok := cookieName(n); ok && name == "" {
					t.Errorf("%s : cookie sans nom littéral, que le garde ne peut pas lire", fset.Position(n.Pos()))
				} else if ok {
					names = append(names, name)
				}
			case *ast.BasicLit:
				if v, err := strconv.Unquote(n.Value); n.Kind == token.STRING && err == nil && strings.EqualFold(v, "Set-Cookie") {
					t.Errorf("%s : en-tête Set-Cookie écrit à la main : construire un http.Cookie", fset.Position(n.Pos()))
				}
			}
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	guard.CheckDeclared(t, "testdata/cookies.txt", names)
}

// cookieName tells whether lit is an http.Cookie literal, and its literal name
// ("" when the name is not a string literal).
func cookieName(lit *ast.CompositeLit) (string, bool) {
	sel, ok := lit.Type.(*ast.SelectorExpr)
	if !ok || sel.Sel.Name != "Cookie" {
		return "", false
	}
	if pkg, ok := sel.X.(*ast.Ident); !ok || pkg.Name != "http" {
		return "", false
	}
	for _, elt := range lit.Elts {
		kv, ok := elt.(*ast.KeyValueExpr)
		if !ok {
			continue
		}
		if key, ok := kv.Key.(*ast.Ident); ok && key.Name == "Name" {
			if v, ok := kv.Value.(*ast.BasicLit); ok && v.Kind == token.STRING {
				name, _ := strconv.Unquote(v.Value)
				return name, true
			}
		}
	}
	return "", true
}
