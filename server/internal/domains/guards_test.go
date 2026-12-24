package domains

// Guards on the domain packages (docs/tests.md § 4).
//
// G3, "nothing hard-coded": the core never names a type of a package, by name or
// by UUID, in its Go code or in a migration; only the connectors may. G4: every
// type of a package follows the data conventions (labels in fr and en, image categories included, complete
// x-order, snake_case ASCII keys, UUID prefix of its kind, unique names, an
// x-sort that names numeric properties of a relation type, x-third-party only
// on a text field of an item type).
//
// Known deviations are listed in testdata/*.txt; those lists may only shrink.

import (
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/guard"
	"github.com/shinsaber/colec/internal/model"
)

// packagedType is a type of a package, whatever its kind.
type packagedType struct {
	pkg, kind, name string
	id              uuid.UUID
	schema          json.RawMessage
}

func packagedTypes(t *testing.T) []packagedType {
	t.Helper()
	all, err := All()
	if err != nil {
		t.Fatal(err)
	}
	var out []packagedType
	for _, p := range all {
		for _, it := range p.ItemTypes {
			out = append(out, packagedType{p.ID, "item_type", it.Name, it.ID, it.AttributesSchema})
		}
		for _, ct := range p.CollectionTypes {
			out = append(out, packagedType{p.ID, "collection_type", ct.Name, ct.ID, ct.AttributesSchema})
		}
		for _, rt := range p.RelationTypes {
			out = append(out, packagedType{p.ID, "relation_type", rt.Name, rt.ID, rt.AttributesSchema})
		}
		for _, rt := range p.ReviewTypes {
			out = append(out, packagedType{p.ID, "review_type", rt.Name, rt.ID, rt.AttributesSchema})
		}
	}
	if len(out) < 40 {
		t.Fatalf("only %d types read from the packages", len(out))
	}
	return out
}

// --- G3 ---------------------------------------------------------------------

// The Go code allowed to name the types of a package: the connectors, which map
// an external source to a domain, and the test supports.
var mayNameTypes = []string{
	"internal/external/connectors/",
	"internal/testutil/",
}

// lastNamingMigration is the last migration allowed to name the types of a
// package: 013 renamed them before the packages existed (audit C-018).
const lastNamingMigration = 13

var migrationNumber = regexp.MustCompile(`^(\d+)_`)

func TestNothingHardCoded(t *testing.T) {
	names, ids := map[string]bool{}, map[string]string{}
	for _, pt := range packagedTypes(t) {
		names[pt.name] = true
		ids[pt.id.String()] = pt.pkg + "/" + pt.name
	}
	// A name counts when it is the whole literal, or quoted inside it (SQL, JSON).
	named := func(text string, whole bool) (string, bool) {
		if whole && names[text] {
			return text, true
		}
		for name := range names {
			if strings.Contains(text, "'"+name+"'") || strings.Contains(text, `"`+name+`"`) {
				return name, true
			}
		}
		return "", false
	}
	identified := func(text string) (string, bool) {
		lower := strings.ToLower(text)
		for id, owner := range ids {
			if strings.Contains(lower, id) {
				return owner, true
			}
		}
		return "", false
	}

	var found []string
	scanned := 0
	root := filepath.Join("..", "..") // server/
	fset := token.NewFileSet()
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		for _, allowed := range mayNameTypes {
			if strings.HasPrefix(rel, allowed) {
				return nil
			}
		}
		file, err := parser.ParseFile(fset, path, nil, parser.SkipObjectResolution)
		if err != nil {
			return err
		}
		scanned++
		ast.Inspect(file, func(n ast.Node) bool {
			lit, ok := n.(*ast.BasicLit)
			if !ok || lit.Kind != token.STRING {
				return true
			}
			value, err := strconv.Unquote(lit.Value)
			if err != nil {
				return true
			}
			line := fset.Position(lit.Pos()).Line
			if name, ok := named(value, true); ok {
				found = append(found, fmt.Sprintf("server/%s:%d nomme le type %s", rel, line, name))
			}
			if owner, ok := identified(value); ok {
				found = append(found, fmt.Sprintf("server/%s:%d porte l'UUID de %s", rel, line, owner))
			}
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if scanned < 50 {
		t.Fatalf("only %d Go files read: the guard no longer sees the server", scanned)
	}

	migrations, err := filepath.Glob("../../../db/migrations/*.sql")
	if err != nil || len(migrations) < lastNamingMigration {
		t.Fatalf("migrations: %d files, %v", len(migrations), err)
	}
	for _, path := range migrations {
		base := filepath.Base(path)
		m := migrationNumber.FindStringSubmatch(base)
		if m == nil {
			t.Fatalf("%s: migration without a number", base)
		}
		if n, _ := strconv.Atoi(m[1]); n <= lastNamingMigration {
			continue
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		for i, line := range strings.Split(string(raw), "\n") {
			code, _, _ := strings.Cut(line, "--") // a SQL comment may explain
			if name, ok := named(code, false); ok {
				found = append(found, fmt.Sprintf("db/migrations/%s:%d nomme le type %s", base, i+1, name))
			}
			if owner, ok := identified(code); ok {
				found = append(found, fmt.Sprintf("db/migrations/%s:%d porte l'UUID de %s", base, i+1, owner))
			}
		}
	}
	guard.Check(t, "testdata/hard_coded.txt", found)
}

// --- G4 ---------------------------------------------------------------------

var (
	snakeCase  = regexp.MustCompile(`^[a-z][a-z0-9]*(_[a-z0-9]+)*$`)
	pascalCase = regexp.MustCompile(`^[A-Z][A-Za-z0-9]*$`)
	// An enum value may start with a digit ("3d", an age rating).
	enumValue = regexp.MustCompile(`^[a-z0-9]+(_[a-z0-9]+)*$`)
	// UUID prefix of each kind (CLAUDE.md, règle 3).
	idPrefix = map[string]string{"item_type": "b", "relation_type": "c", "collection_type": "d", "review_type": "f1"}
	langs    = []string{"fr", "en"}
)

// schemaView is what G4 reads of an attributes_schema.
type schemaView struct {
	Order       []string                     `json:"x-order"`
	Title       map[string]string            `json:"x-title"`
	Description map[string]string            `json:"x-description"`
	Labels      map[string]map[string]string `json:"x-labels"`
	Properties  map[string]json.RawMessage   `json:"properties"`
	Sort        json.RawMessage              `json:"x-sort"`
}

// propertyView is what G4 reads of a property, at any depth.
type propertyView struct {
	Enum       []any                        `json:"enum"`
	EnumLabels map[string]map[string]string `json:"x-enum-labels"`
	// Catégories d'une galerie, chacune avec son libellé par langue (audit C-021).
	ImageCategories map[string]struct {
		Label map[string]string `json:"label"`
	} `json:"x-image-categories"`
	Items      *propertyView            `json:"items"`
	Properties map[string]*propertyView `json:"properties"`
	// Texte d'un tiers, hors de la licence du catalogue (lot M6).
	ThirdParty json.RawMessage `json:"x-third-party"`
	// Aide de saisie par langue (version 1.0, lot 8) ; `description`, sans langue, ne s'affiche nulle part.
	Help        map[string]string `json:"x-help"`
	Description string            `json:"description"`
	Type        any               `json:"type"`
	Widget      string            `json:"x-widget"`
}

func TestPackageConventions(t *testing.T) {
	var found []string
	names := map[string]string{} // kind and name → package
	for _, pt := range packagedTypes(t) {
		where := fmt.Sprintf("%s/%s", pt.pkg, pt.name)
		gap := func(format string, args ...any) {
			found = append(found, where+" : "+fmt.Sprintf(format, args...))
		}

		if other, dup := names[pt.kind+" "+pt.name]; dup {
			gap("nom déjà pris par le paquet %s", other)
		}
		names[pt.kind+" "+pt.name] = pt.pkg
		convention := pascalCase
		if pt.kind == "relation_type" {
			convention = snakeCase
		}
		if !convention.MatchString(pt.name) {
			gap("nom hors convention (%s)", convention)
		}
		if !strings.HasPrefix(pt.id.String(), idPrefix[pt.kind]) {
			gap("UUID %s sans le préfixe %q de sa sorte", pt.id, idPrefix[pt.kind])
		}

		var schema schemaView
		if err := json.Unmarshal(pt.schema, &schema); err != nil {
			t.Fatalf("%s: %v", where, err)
		}
		for _, lang := range langs {
			if strings.TrimSpace(schema.Title[lang]) == "" {
				gap("x-title sans %s", lang)
			}
			if strings.TrimSpace(schema.Description[lang]) == "" {
				gap("x-description sans %s", lang)
			}
		}
		// Audit C-008 : le rang des relations nomme des propriétés numériques du schéma.
		if schema.Sort != nil && pt.kind != "relation_type" {
			gap("x-sort hors d'un type de relation")
		}
		if err := model.CheckSortKeys(pt.schema); err != nil {
			gap("%v", err)
		}

		ordered := map[string]bool{}
		for _, key := range schema.Order {
			if _, ok := schema.Properties[key]; !ok {
				gap("x-order cite %s, absent des propriétés", key)
			}
			if ordered[key] {
				gap("x-order cite %s deux fois", key)
			}
			ordered[key] = true
		}
		for _, key := range sortedKeys(schema.Properties) {
			if !ordered[key] {
				gap("%s absent de x-order", key)
			}
			for _, lang := range langs {
				if strings.TrimSpace(schema.Labels[lang][key]) == "" {
					gap("%s sans x-labels %s", key, lang)
				}
			}
			var prop propertyView
			if err := json.Unmarshal(schema.Properties[key], &prop); err != nil {
				t.Fatalf("%s.%s: %v", where, key, err)
			}
			checkProperty(key, &prop, gap)
			if prop.Description != "" {
				gap("%s : description, que rien n'affiche : x-help, en fr et en", key)
			}
			for _, lang := range langs {
				if prop.Help != nil && strings.TrimSpace(prop.Help[lang]) == "" {
					gap("%s : x-help sans %s", key, lang)
				}
			}
			if prop.ThirdParty != nil {
				checkThirdParty(key, pt.kind, &prop, gap)
			}
		}
	}
	guard.Check(t, "testdata/package_conventions.txt", found)
}

// checkThirdParty checks an x-third-party marker on a property of the type
// itself: it marks a text of a publisher (lot M6), so it is `true`, on an item
// type, and on a text field (a string or an i18n-text).
func checkThirdParty(key, kind string, p *propertyView, gap func(string, ...any)) {
	if string(p.ThirdParty) != "true" {
		gap("%s : x-third-party vaut %s au lieu de true", key, p.ThirdParty)
	}
	if kind != "item_type" {
		gap("%s : x-third-party hors d'un type d'item", key)
	}
	if p.Type != "string" && p.Widget != "i18n-text" {
		gap("%s : x-third-party sur un champ qui n'est pas un texte", key)
	}
}

// The x-third-party check finds each misuse, so that G4 can be trusted on it.
func TestCheckThirdPartyFindsMisuses(t *testing.T) {
	cases := []struct {
		name, kind, prop string
		gaps             int
	}{
		{"texte multilingue", "item_type", `{"type":"object","x-widget":"i18n-text","x-third-party":true}`, 0},
		{"chaîne", "item_type", `{"type":"string","x-third-party":true}`, 0},
		{"valeur autre que true", "item_type", `{"type":"string","x-third-party":"yes"}`, 1},
		{"type de collection", "collection_type", `{"type":"string","x-third-party":true}`, 1},
		{"nombre", "item_type", `{"type":"integer","x-third-party":true}`, 1},
	}
	for _, c := range cases {
		var p propertyView
		if err := json.Unmarshal([]byte(c.prop), &p); err != nil {
			t.Fatal(err)
		}
		var found []string
		checkThirdParty("back_cover", c.kind, &p, func(f string, a ...any) { found = append(found, fmt.Sprintf(f, a...)) })
		if len(found) != c.gaps {
			t.Errorf("%s : %d écarts au lieu de %d (%v)", c.name, len(found), c.gaps, found)
		}
	}

	var nested propertyView
	if err := json.Unmarshal([]byte(`{"type":"object","properties":{"text":{"type":"string","x-third-party":true}}}`), &nested); err != nil {
		t.Fatal(err)
	}
	var found []string
	checkProperty("cover", &nested, func(f string, a ...any) { found = append(found, fmt.Sprintf(f, a...)) })
	if len(found) != 1 || !strings.Contains(found[0], "imbriquée") {
		t.Errorf("propriété imbriquée : %v", found)
	}
}

// checkProperty checks the keys and the enum values of a property and of what
// it holds: snake_case ASCII. The enum values of a property of the type itself
// (the ones a form lists) also need a label in each language.
func checkProperty(path string, p *propertyView, gap func(string, ...any)) {
	topLevel := !strings.Contains(path, ".")
	if !snakeCase.MatchString(path[strings.LastIndex(path, ".")+1:]) {
		gap("clé %s hors snake_case ASCII", path)
	}
	enum, labels := p.Enum, p.EnumLabels
	if len(enum) == 0 && p.Items != nil { // liste de valeurs d'enum
		enum = p.Items.Enum
		if labels == nil {
			labels = p.Items.EnumLabels
		}
	}
	for _, v := range enum {
		value, isString := v.(string)
		if !isString {
			continue // enum numérique : ni clé ni libellé
		}
		if !enumValue.MatchString(value) {
			gap("%s : valeur d'enum %q hors snake_case ASCII", path, value)
		}
		for _, lang := range langs {
			if topLevel && strings.TrimSpace(labels[lang][value]) == "" {
				gap("%s : valeur %q sans x-enum-labels %s", path, value, lang)
			}
		}
	}
	for _, name := range sortedKeys(p.ImageCategories) {
		for _, lang := range langs {
			if strings.TrimSpace(p.ImageCategories[name].Label[lang]) == "" {
				gap("%s : catégorie d'images %q sans libellé %s", path, name, lang)
			}
		}
	}
	if !topLevel && p.ThirdParty != nil {
		gap("%s : x-third-party sur une propriété imbriquée", path)
	}
	for _, key := range sortedKeys(p.Properties) {
		checkProperty(path+"."+key, p.Properties[key], gap)
	}
	if p.Items != nil {
		for _, key := range sortedKeys(p.Items.Properties) {
			checkProperty(path+"."+key, p.Items.Properties[key], gap)
		}
	}
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for key := range m {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}
