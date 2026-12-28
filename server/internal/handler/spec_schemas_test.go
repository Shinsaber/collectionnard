package handler_test

// Guards on the content of api/openapi.yaml, beyond its routes and statuses (docs/tests.md § 4): what the server always
// writes is required, the query parameters it reads are declared, a list of values repeated in the spec, in Go and in
// the front is the same everywhere.

import (
	"go/ast"
	"go/parser"
	"go/token"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/label"
	"github.com/shinsaber/colec/internal/review"
	"github.com/shinsaber/colec/internal/testutil"
	"gopkg.in/yaml.v3"
)

const schemaPrefix = "#/components/schemas/"

// goFiles parses the Go files of a package folder, tests excluded.
func goFiles(t *testing.T, dir string) []*ast.File {
	t.Helper()
	names, err := filepath.Glob(filepath.Join(dir, "*.go"))
	if err != nil || len(names) == 0 {
		t.Fatalf("%s: %v %v", dir, names, err)
	}
	var files []*ast.File
	for _, name := range names {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(token.NewFileSet(), name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		files = append(files, file)
	}
	return files
}

// frontFile reads a file of web/src.
func frontFile(t *testing.T, name string) string {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("../../../web/src", name))
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

var quoted = regexp.MustCompile(`"([a-z_]+)"`)

func quotedValues(s string) []string {
	var out []string
	for _, m := range quoted.FindAllStringSubmatch(s, -1) {
		out = append(out, m[1])
	}
	slices.Sort(out)
	return out
}

// Audit C-031: the spec stopped at 5 of the kinds of notification.
func TestNotificationKindsMatchEverywhere(t *testing.T) {
	var kinds []string
	for _, file := range goFiles(t, "../model") {
		ast.Inspect(file, func(n ast.Node) bool {
			if v, ok := n.(*ast.ValueSpec); ok && strings.HasPrefix(v.Names[0].Name, "Notify") && len(v.Values) == 1 {
				if lit, ok := v.Values[0].(*ast.BasicLit); ok {
					kind, _ := strconv.Unquote(lit.Value)
					kinds = append(kinds, kind)
				}
			}
			return true
		})
	}
	slices.Sort(kinds)
	if len(kinds) < 20 {
		t.Fatalf("only %d Notify* constants read", len(kinds))
	}
	spec := slices.Sorted(slices.Values(specEnum(t, "Notification", "kind")))
	if !slices.Equal(spec, kinds) {
		t.Errorf("Notification.kind de la spec : %v\nconstantes Notify* : %v", spec, kinds)
	}
	_, block, _ := strings.Cut(frontFile(t, "api/types.ts"), "export type NotificationKind =")
	block, _, _ = strings.Cut(block, ";")
	if front := quotedValues(block); !slices.Equal(front, kinds) {
		t.Errorf("NotificationKind de types.ts : %v\nconstantes Notify* : %v", front, kinds)
	}
}

// Audit C-037: a language added as the documentation said was refused in reviews, articles and legal texts.
func TestLanguagesMatchEverywhere(t *testing.T) {
	langs := slices.Sorted(slices.Values(label.Langs))
	if got := slices.Sorted(slices.Values(review.Languages)); !slices.Equal(got, langs) {
		t.Errorf("review.Languages : %v, label.Langs : %v", got, langs)
	}
	m := regexp.MustCompile(`export const LANGS = \[([^\]]*)\]`).FindStringSubmatch(frontFile(t, "i18n/langs.ts"))
	if m == nil {
		t.Fatal("LANGS introuvable dans i18n/langs.ts")
	}
	if front := quotedValues(m[1]); !slices.Equal(front, langs) {
		t.Errorf("LANGS de langs.ts : %v, label.Langs : %v", front, langs)
	}
	found := 0
	walkYAML(specRoot(t), func(n *yaml.Node) {
		values := mapValue(n, "enum")
		if values == nil {
			return
		}
		var enum []string
		if values.Decode(&enum) != nil || !slices.Contains(enum, label.Langs[0]) {
			return
		}
		found++
		if slices.Sort(enum); !slices.Equal(enum, langs) {
			t.Errorf("%s:%d : enum de langue %v, label.Langs : %v", specFile, values.Line, enum, langs)
		}
	})
	if found == 0 {
		t.Error("aucune enum de langue lue dans la spec")
	}
}

// --- What the server always writes is required (audit C-032) ---

func walkYAML(n *yaml.Node, visit func(*yaml.Node)) {
	visit(n)
	for _, c := range n.Content {
		walkYAML(c, visit)
	}
}

// mapValue is the value of a key of a YAML mapping, nil without it.
func mapValue(n *yaml.Node, key string) *yaml.Node {
	if n == nil || n.Kind != yaml.MappingNode {
		return nil
	}
	for i := 0; i+1 < len(n.Content); i += 2 {
		if n.Content[i].Value == key {
			return n.Content[i+1]
		}
	}
	return nil
}

// objectSchema is what an object schema of the spec says of its properties.
type objectSchema struct {
	properties map[string]*yaml.Node
	required   map[string]bool
}

func (s *apiSpec) object(n *yaml.Node) objectSchema {
	out := objectSchema{properties: map[string]*yaml.Node{}, required: map[string]bool{}}
	s.addTo(&out, n)
	return out
}

func (s *apiSpec) addTo(out *objectSchema, n *yaml.Node) {
	if ref := mapValue(n, "$ref"); ref != nil {
		component := s.Components.Schemas[strings.TrimPrefix(ref.Value, schemaPrefix)]
		s.addTo(out, &component)
		return
	}
	if all := mapValue(n, "allOf"); all != nil {
		for _, part := range all.Content {
			s.addTo(out, part)
		}
	}
	if props := mapValue(n, "properties"); props != nil {
		for i := 0; i+1 < len(props.Content); i += 2 {
			out.properties[props.Content[i].Value] = props.Content[i+1]
		}
	}
	if req := mapValue(n, "required"); req != nil {
		for _, name := range req.Content {
			out.required[name.Value] = true
		}
	}
}

// reachable lists the component schemas that a part of the operations leads to: "responses", "requestBody".
func reachable(root *yaml.Node, part string) map[string]bool {
	seen := map[string]bool{}
	var follow func(*yaml.Node)
	follow = func(n *yaml.Node) {
		walkYAML(n, func(n *yaml.Node) {
			ref := mapValue(n, "$ref")
			if ref == nil || seen[ref.Value] {
				return
			}
			seen[ref.Value] = true
			target := root
			for _, key := range strings.Split(strings.TrimPrefix(ref.Value, "#/"), "/") {
				target = mapValue(target, key)
			}
			if target != nil {
				follow(target)
			}
		})
	}
	paths := mapValue(root, "paths")
	for i := 1; i < len(paths.Content); i += 2 {
		for j := 1; j < len(paths.Content[i].Content); j += 2 {
			if node := mapValue(paths.Content[i].Content[j], part); node != nil {
				follow(node)
			}
		}
	}
	out := map[string]bool{}
	for ref := range seen {
		if name, ok := strings.CutPrefix(ref, schemaPrefix); ok {
			out[name] = true
		}
	}
	return out
}

// specRoot is the whole spec as a YAML tree.
func specRoot(t *testing.T) *yaml.Node {
	t.Helper()
	raw, err := os.ReadFile(specFile)
	if err != nil {
		t.Fatal(err)
	}
	var doc yaml.Node
	if err := yaml.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	return doc.Content[0]
}

// jsonField is a field of a Go struct as encoding/json writes it: optional when it is left out if empty, nullable when
// it is written null instead.
type jsonField struct{ optional, nullable bool }

// structIndex holds the structs of the packages that write answers, by name.
type structIndex map[string]*ast.StructType

func readStructs(t *testing.T, dirs ...string) structIndex {
	t.Helper()
	out := structIndex{}
	for _, dir := range dirs {
		for _, file := range goFiles(t, dir) {
			ast.Inspect(file, func(n ast.Node) bool {
				if spec, ok := n.(*ast.TypeSpec); ok {
					if st, ok := spec.Type.(*ast.StructType); ok && out[spec.Name.Name] == nil {
						out[spec.Name.Name] = st
					}
				}
				return true
			})
		}
	}
	return out
}

func (x structIndex) fields(name string) map[string]jsonField {
	st := x[name]
	if st == nil {
		return nil
	}
	out := map[string]jsonField{}
	for _, f := range st.Fields.List {
		var tag string
		if f.Tag != nil {
			raw, _ := strconv.Unquote(f.Tag.Value)
			tag = reflect.StructTag(raw).Get("json")
		}
		key, options, _ := strings.Cut(tag, ",")
		if len(f.Names) == 0 && key == "" { // embedded
			typ := f.Type
			if star, ok := typ.(*ast.StarExpr); ok {
				typ = star.X
			}
			if sel, ok := typ.(*ast.SelectorExpr); ok {
				typ = sel.Sel
			}
			if id, ok := typ.(*ast.Ident); ok {
				for k, v := range x.fields(id.Name) {
					if _, shadowed := out[k]; !shadowed {
						out[k] = v
					}
				}
			}
			continue
		}
		if key == "-" || key == "" {
			continue
		}
		_, pointer := f.Type.(*ast.StarExpr)
		optional := strings.Contains(options, "omitempty") || strings.Contains(options, "omitzero")
		out[key] = jsonField{optional: optional, nullable: pointer && !optional}
	}
	return out
}

// goNames are the schemas whose Go struct has another name.
var goNames = map[string]string{"Error": "APIError", "PowChallenge": "Challenge"}

// freeForm are the schemas no struct describes, with the reason.
var freeForm = map[string]string{
	"AccountExport": "one list per table that names the account (store/account_data.go)",
}

// neverNull are the pointers always set in an answer, with the reason.
var neverNull = map[string]string{
	"Friendship.user":                  "read with the friendship; reduced to the username, never removed",
	"PublicCollection.collection_type": "copied without its hidden fields (readable.public)",
}

// allowsNull tells whether a property may be null: `type: [string, "null"]`, or an alternative of oneOf / anyOf.
func allowsNull(property *yaml.Node) bool {
	found := false
	for _, key := range []string{"type", "oneOf", "anyOf"} {
		if n := mapValue(property, key); n != nil {
			walkYAML(n, func(n *yaml.Node) { found = found || n.Value == "null" })
		}
	}
	return found
}

func TestSpecRequiresWhatTheServerWrites(t *testing.T) {
	spec, err := readSpec()
	if err != nil {
		t.Fatal(err)
	}
	root := specRoot(t)
	structs := readStructs(t, "../model", ".", "../external", "../store", "../domains", "../pow")
	compared := 0
	requests := reachable(root, "requestBody")
	for _, name := range slices.Sorted(maps.Keys(reachable(root, "responses"))) {
		node := spec.Components.Schemas[name]
		schema := spec.object(&node)
		if len(schema.properties) == 0 || freeForm[name] != "" {
			continue
		}
		goName := name
		if alias := goNames[name]; alias != "" {
			goName = alias
		}
		fields := structs.fields(goName)
		if fields == nil {
			t.Errorf("%s : aucune structure Go de ce nom", name)
			continue
		}
		compared++
		for _, key := range slices.Sorted(maps.Keys(fields)) {
			switch _, known := schema.properties[key]; {
			case !known:
				t.Errorf("%s.%s : écrit par le serveur, absent de la spec", name, key)
			// A schema sent as well as received may ask less of the client than what the server writes.
			case !fields[key].optional && !schema.required[key] && !requests[name]:
				t.Errorf("%s.%s : toujours écrit par le serveur, facultatif dans la spec", name, key)
			case fields[key].optional && schema.required[key]:
				t.Errorf("%s.%s : obligatoire dans la spec, le serveur l'omet quand il est vide", name, key)
			case fields[key].nullable && neverNull[name+"."+key] == "" && !allowsNull(schema.properties[key]):
				t.Errorf("%s.%s : le serveur peut écrire null, la spec ne le dit pas", name, key)
			}
		}
		for _, key := range slices.Sorted(maps.Keys(schema.properties)) {
			if _, ok := fields[key]; !ok {
				t.Errorf("%s.%s : dans la spec, jamais écrit par le serveur", name, key)
			}
		}
	}
	if compared < 60 {
		t.Errorf("only %d schemas compared", compared)
	}

	// The lists described where they are answered, without a named schema.
	pages := structs.fields("PaginatedResponse")
	walkYAML(root, func(n *yaml.Node) {
		if props := mapValue(n, "properties"); mapValue(props, "per_page") != nil {
			page := spec.object(n)
			for _, key := range slices.Sorted(maps.Keys(pages)) {
				if page.properties[key] == nil || !page.required[key] {
					t.Errorf("%s:%d : liste paginée sans %s, ou facultatif", specFile, n.Line, key)
				}
			}
		}
	})
}

// --- Query parameters (audit C-033) ---

// queryReads returns, for each function of the package, the query parameters it reads, itself or by what it calls.
func queryReads(t *testing.T) func(name string) map[string]bool {
	t.Helper()
	direct, calls, helpers := map[string]map[string]bool{}, map[string][]string{}, map[string]bool{}
	isQuery := func(x ast.Expr) bool {
		if call, ok := x.(*ast.CallExpr); ok {
			sel, ok := call.Fun.(*ast.SelectorExpr)
			return ok && sel.Sel.Name == "Query"
		}
		id, ok := x.(*ast.Ident)
		return ok && id.Name == "q"
	}
	callee := func(call *ast.CallExpr) string {
		switch fn := call.Fun.(type) {
		case *ast.Ident:
			return fn.Name
		case *ast.SelectorExpr:
			if id, ok := fn.X.(*ast.Ident); ok && id.Name == "h" {
				return fn.Sel.Name
			}
		}
		return ""
	}
	eachCall := func(visit func(fn string, call *ast.CallExpr)) {
		for _, file := range goFiles(t, ".") {
			for _, decl := range file.Decls {
				if fn, ok := decl.(*ast.FuncDecl); ok && fn.Body != nil {
					ast.Inspect(fn.Body, func(n ast.Node) bool {
						if call, ok := n.(*ast.CallExpr); ok {
							visit(fn.Name.Name, call)
						}
						return true
					})
				}
			}
		}
	}
	add := func(fn string, arg ast.Expr) bool {
		lit, ok := arg.(*ast.BasicLit)
		if !ok || lit.Kind != token.STRING {
			return false
		}
		if direct[fn] == nil {
			direct[fn] = map[string]bool{}
		}
		name, _ := strconv.Unquote(lit.Value)
		direct[fn][name] = true
		return true
	}
	eachCall(func(fn string, call *ast.CallExpr) {
		sel, ok := call.Fun.(*ast.SelectorExpr)
		if ok && sel.Sel.Name == "Get" && len(call.Args) == 1 && isQuery(sel.X) && !add(fn, call.Args[0]) {
			helpers[fn] = true // reads the parameter its caller names
		}
	})
	eachCall(func(fn string, call *ast.CallExpr) {
		name := callee(call)
		if name == "" {
			return
		}
		calls[fn] = append(calls[fn], name)
		if helpers[name] {
			for _, arg := range call.Args {
				add(fn, arg)
			}
		}
	})
	return func(name string) map[string]bool {
		out, seen := map[string]bool{}, map[string]bool{}
		var visit func(string)
		visit = func(fn string) {
			if seen[fn] {
				return
			}
			seen[fn] = true
			maps.Copy(out, direct[fn])
			for _, c := range calls[fn] {
				visit(c)
			}
		}
		visit(name)
		return out
	}
}

// queryExceptions are the parameters that this reading cannot follow, or that change nothing, with the reason.
var queryExceptions = map[string]string{
	"GET /api/v1/items attr":                   "prefix read by itemquery",
	"GET /api/v1/items/export attr":            "prefix read by itemquery",
	"GET /api/v1/collections/{}/items attr":    "prefix read by itemquery",
	"GET /api/v1/collections/{}/groups attr":   "prefix read by itemquery",
	"GET /api/v1/collections/{}/groups sort":   "read with the search of the lots, without effect: groups sort by label",
	"GET /api/v1/collections/{}/groups parent": "read with the search of the lots, without effect: every group is listed",
	"GET /api/v1/uploads/{} w":                 "read by a function of Router()",
}

func TestQueryParametersMatchSpec(t *testing.T) {
	spec, err := readSpec()
	if err != nil {
		t.Fatal(err)
	}
	declared := map[string]map[string]bool{}
	for path, ops := range spec.Paths {
		shared := ops["parameters"]
		for method, op := range ops {
			names := map[string]bool{}
			for _, list := range []*yaml.Node{&shared, mapValue(&op, "parameters")} {
				if list == nil {
					continue
				}
				for _, p := range list.Content {
					if ref := mapValue(p, "$ref"); ref != nil {
						component := spec.Components.Parameters[ref.Value[strings.LastIndex(ref.Value, "/")+1:]]
						p = &component
					}
					if in := mapValue(p, "in"); in != nil && in.Value == "query" {
						names[mapValue(p, "name").Value] = true
					}
				}
			}
			declared[normalize(method, spec.Servers[0].URL+path)] = names
		}
	}

	reads := queryReads(t)
	checked := 0
	unused := maps.Clone(queryExceptions)
	h := testutil.NewTestHandler(&testutil.MockStore{})
	err = chi.Walk(h.Router(), func(method, route string, handler http.Handler, _ ...func(http.Handler) http.Handler) error {
		if chain, ok := handler.(*chi.ChainHandler); ok {
			handler = chain.Endpoint
		}
		name := runtime.FuncForPC(reflect.ValueOf(handler).Pointer()).Name()
		name = strings.TrimSuffix(name[strings.LastIndex(name, ".")+1:], "-fm")
		route = strings.Replace(strings.TrimSuffix(route, "/"), "/*", "/{filename}", 1)
		key := normalize(method, route)
		read := reads(name)
		checked += len(read)
		for _, p := range slices.Sorted(maps.Keys(read)) {
			if delete(unused, key+" "+p); !declared[key][p] && queryExceptions[key+" "+p] == "" {
				t.Errorf("%s (%s) : paramètre %q lu, absent de la spec", key, name, p)
			}
		}
		for _, p := range slices.Sorted(maps.Keys(declared[key])) {
			if delete(unused, key+" "+p); !read[p] && queryExceptions[key+" "+p] == "" {
				t.Errorf("%s (%s) : paramètre %q déclaré, jamais lu", key, name, p)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if checked < 50 {
		t.Errorf("only %d parameters read", checked)
	}
	for exception := range unused {
		t.Errorf("exception sans objet : %s", exception)
	}
}

// Audit C-033: a route the specification reserves to a role refuses a plain member (routeGuards checks
// that every such route is seen refusing, here or in its own test).
func TestReservedRoutesRefuseAMember(t *testing.T) {
	srv := testutil.NewTestServer(&testutil.MockStore{})
	defer srv.Close()
	id := uuid.NewString()
	for _, route := range []struct{ method, path string }{
		{http.MethodPost, "/domains/books/install"},
		{http.MethodPost, "/moderation/articles/" + id + "/dismiss"},
		{http.MethodPost, "/moderation/articles/" + id + "/reject"},
		{http.MethodPost, "/moderation/comments/" + id + "/restore"},
		{http.MethodPost, "/moderation/profiles/" + id + "/restore"},
		{http.MethodPost, "/moderation/reviews/" + id + "/dismiss"},
		{http.MethodPost, "/moderation/reviews/" + id + "/restore"},
		{http.MethodPost, "/proposals/" + id + "/reject"},
		{http.MethodPut, "/relations/" + id},
		{http.MethodPut, "/users/" + id},
	} {
		status, code, raw := callJSON(t, srv, route.method, "/api/v1"+route.path, testutil.UserToken(), map[string]any{})
		if status != http.StatusForbidden || code != "forbidden" {
			t.Errorf("%s %s: %d %s", route.method, route.path, status, raw)
		}
	}
}
