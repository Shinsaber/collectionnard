package store

import (
	"go/ast"
	"go/parser"
	"go/token"
	"maps"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// catalogWrite finds the SQL whose triggers write the history of the catalogue.
var catalogWrite = regexp.MustCompile(`(?i)\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(items|item_relations)\b`)

// Guard: a transaction that writes items or relations is opened by begin, which says who writes; with pool.Begin,
// or a write on the pool itself, their history has no author (audit Q-045).
func TestCatalogWritesHaveAnAuthor(t *testing.T) {
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	fset := token.NewFileSet()
	var parsed []*ast.File
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		f, err := parser.ParseFile(fset, name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		parsed = append(parsed, f)
	}
	writers, bad := unsignedWriters(parsed)
	for _, name := range []string{"InstallDomain", "MergeItems", "ImportCatalog", "UpdateItem", "DeleteRelation"} {
		if !slices.Contains(writers, name) {
			t.Errorf("%s writes the catalogue and is not seen: the guard no longer reads the code", name)
		}
	}
	for _, name := range bad {
		t.Errorf("%s writes items or relations without s.begin: their history has no author", name)
	}
}

// unsignedWriters lists the functions of a package that write the catalogue,
// themselves or through those they name, and among them those that use the
// pool. A name is enough to follow a call: a method is named after a dot, a
// function or a variable of the package is not.
func unsignedWriters(files []*ast.File) (writers, unsigned []string) {
	uses := map[string][]string{} // declaration → what it names, methods with their dot
	writes := map[string]bool{}   // declarations that write the catalogue
	pool := map[string]bool{}     // declarations that open a transaction, or write, on the pool itself
	read := func(name string, body ast.Node) {
		ast.Inspect(body, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.BasicLit:
				writes[name] = writes[name] || catalogWrite.MatchString(n.Value)
			case *ast.Ident:
				uses[name] = append(uses[name], n.Name)
			case *ast.SelectorExpr:
				uses[name] = append(uses[name], "."+n.Sel.Name)
			case *ast.CallExpr:
				if method, ok := onPool(n); ok {
					pool[name] = pool[name] || strings.HasPrefix(method, "Begin") || slices.ContainsFunc(n.Args, func(a ast.Expr) bool {
						sql, ok := a.(*ast.BasicLit)
						return ok && catalogWrite.MatchString(sql.Value)
					})
				}
			}
			return true
		})
	}
	for _, f := range files {
		for _, d := range f.Decls {
			switch d := d.(type) {
			case *ast.FuncDecl:
				name := d.Name.Name
				if d.Recv != nil {
					name = "." + name
				}
				if name != ".begin" && d.Body != nil {
					read(name, d.Body)
				}
			case *ast.GenDecl:
				for _, s := range d.Specs {
					if v, ok := s.(*ast.ValueSpec); ok {
						for _, x := range v.Values {
							read(v.Names[0].Name, x)
						}
					}
				}
			}
		}
	}
	for grew := true; grew; {
		grew = false
		for name, used := range uses {
			if !writes[name] && slices.ContainsFunc(used, func(u string) bool { return writes[u] }) {
				writes[name], grew = true, true
			}
		}
	}
	for _, name := range slices.Sorted(maps.Keys(writes)) {
		if !writes[name] {
			continue
		}
		writers = append(writers, strings.TrimPrefix(name, "."))
		if pool[name] {
			unsigned = append(unsigned, strings.TrimPrefix(name, "."))
		}
	}
	return writers, unsigned
}

// onPool returns the method a call s.pool.Method(…) names.
func onPool(call *ast.CallExpr) (string, bool) {
	method, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return "", false
	}
	on, ok := method.X.(*ast.SelectorExpr)
	return method.Sel.Name, ok && on.Sel.Name == "pool"
}

func TestUnsignedWritersFindsMisuses(t *testing.T) {
	f, err := parser.ParseFile(token.NewFileSet(), "x.go", `package store
var sqls = map[string]string{"a": "UPDATE items SET attributes = $1"}
func apply(tx pgx.Tx) { tx.Exec(ctx, sqls["a"]) }
func (s *PgStore) begin() { s.pool.Begin(ctx) }
func (s *PgStore) Install() { tx, _ := s.pool.Begin(ctx); apply(tx) }
func (s *PgStore) Signed() { tx, _ := s.begin(ctx); apply(tx) }
func (s *PgStore) Straight() { s.pool.Exec(ctx, "DELETE FROM item_relations WHERE id = $1") }
func (s *PgStore) apply() {}
func (s *PgStore) Tags() { tx, _ := s.pool.Begin(ctx); tx.Exec(ctx, "DELETE FROM item_tags"); s.pool.Query(ctx, "SELECT 1 FROM items"); s.unknown() }
func (im *importer) sqls2() { im.Exec("UPDATE items SET x = 1") }
func (s *PgStore) Local() { sqls2 := 1; s.pool.Begin(ctx); use(sqls2) }
`, 0)
	if err != nil {
		t.Fatal(err)
	}
	writers, bad := unsignedWriters([]*ast.File{f})
	if !slices.Equal(bad, []string{"Install", "Straight"}) || !slices.Contains(writers, "Signed") || slices.Contains(writers, "Tags") {
		t.Errorf("writers %v, unsigned %v", writers, bad)
	}
}
