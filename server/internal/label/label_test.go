package label

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
)

// sharedCases is the file of cases the Go and the TypeScript both read
// (audit C-022): label.Render and renderLabel (web/src/lib/schema.ts) must
// give the same label, PropertyKeys and orderedKeys the same order.
type sharedCases struct {
	Render []struct {
		Name   string          `json:"name"`
		Schema json.RawMessage `json:"schema"`
		Attrs  json.RawMessage `json:"attrs"`
		Lang   string          `json:"lang"`
		Want   string          `json:"want"`
	} `json:"render"`
	Order []struct {
		Name   string          `json:"name"`
		Schema json.RawMessage `json:"schema"`
		Want   []string        `json:"want"`
	} `json:"order"`
}

func readSharedCases(t *testing.T) sharedCases {
	t.Helper()
	// In web/: the context of the front image is web/ alone, the Go reads the whole repository.
	raw, err := os.ReadFile("../../../web/tests/fixtures/label-cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases sharedCases
	if err := json.Unmarshal(raw, &cases); err != nil || len(cases.Render) < 10 || len(cases.Order) < 5 {
		t.Fatalf("label-cases.json: %d + %d cases, %v", len(cases.Render), len(cases.Order), err)
	}
	return cases
}

func TestRender_SharedCases(t *testing.T) {
	for _, tc := range readSharedCases(t).Render {
		t.Run(tc.Name, func(t *testing.T) {
			if got := Render(tc.Schema, tc.Attrs, tc.Lang); got != tc.Want {
				t.Errorf("Render() = %q, want %q", got, tc.Want)
			}
		})
	}
}

func TestPropertyKeys_SharedCases(t *testing.T) {
	for _, tc := range readSharedCases(t).Order {
		t.Run(tc.Name, func(t *testing.T) {
			if got := PropertyKeys(tc.Schema); (len(got) > 0 || len(tc.Want) > 0) && !reflect.DeepEqual(got, tc.Want) {
				t.Errorf("PropertyKeys() = %v, want %v", got, tc.Want)
			}
		})
	}
	for _, schema := range []string{"", "{", `{"properties": []}`} {
		if got := PropertyKeys(json.RawMessage(schema)); got != nil {
			t.Errorf("PropertyKeys(%q) = %v, want nil", schema, got)
		}
	}
}

// Point of lot F settled on 2026-11-14: privacy, csvexport and collstats each
// read x-order with the same rule without sharing it. PropertyKeys is the only
// reader now; StripSchema only removes hidden keys from the list.
func TestXOrderReadByLabelOnly(t *testing.T) {
	allowed := map[string]bool{
		"label/label.go":     true, // PropertyKeys
		"privacy/privacy.go": true, // StripSchema: hidden keys leave the list, nothing is ordered
	}
	var readers []string
	err := filepath.WalkDir("..", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		src, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		rel := filepath.ToSlash(strings.TrimPrefix(path, "../"))
		if strings.Contains(string(src), `"x-order"`) && !allowed[rel] {
			readers = append(readers, rel)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(readers) > 0 {
		t.Errorf("x-order read outside label.PropertyKeys: %v", readers)
	}
}

// What JSON cannot carry stays here: an empty schema, attributes that are not JSON.
func TestRender(t *testing.T) {
	cases := []struct {
		name, schema, attrs, lang, want string
	}{
		{"fallback nombre", ``, `{"numero":3}`, "fr", "3"},
		{"attributs invalides", `{}`, `not json`, "fr", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := Render(json.RawMessage(tc.schema), json.RawMessage(tc.attrs), tc.lang)
			if got != tc.want {
				t.Errorf("Render() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestTemplates(t *testing.T) {
	cases := []struct {
		name, schema string
		want         []string
		strict       bool
	}{
		{"chaîne", `{"x-label":"  {title} "}`, []string{"{title}"}, false},
		{"liste, gabarits vides écartés", `{"x-label":["{number}. {title}"," ","#{number}"]}`, []string{"{number}. {title}", "#{number}"}, true},
		{"absent", `{"type":"object"}`, nil, false},
		{"ni chaîne ni liste de chaînes", `{"x-label":[1]}`, nil, false},
		{"schéma vide", ``, nil, false},
	}
	for _, c := range cases {
		got, strict := Templates(json.RawMessage(c.schema))
		if !slices.Equal(got, c.want) || strict != c.strict {
			t.Errorf("%s: Templates() = %q, %v ; want %q, %v", c.name, got, strict, c.want, c.strict)
		}
	}
}
