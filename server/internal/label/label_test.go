package label

import (
	"encoding/json"
	"os"
	"testing"
)

// sharedCases is the file of cases the Go and the TypeScript both read
// (audit C-022): label.Render and renderLabel (web/src/lib/schema.ts) must
// give the same label.
type sharedCases struct {
	Render []struct {
		Name   string          `json:"name"`
		Schema json.RawMessage `json:"schema"`
		Attrs  json.RawMessage `json:"attrs"`
		Lang   string          `json:"lang"`
		Want   string          `json:"want"`
	} `json:"render"`
}

func TestRender_SharedCases(t *testing.T) {
	// In web/: the context of the front image is web/ alone, the Go reads the whole repository.
	raw, err := os.ReadFile("../../../web/tests/fixtures/label-cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases sharedCases
	if err := json.Unmarshal(raw, &cases); err != nil || len(cases.Render) < 10 {
		t.Fatalf("label-cases.json: %d cases, %v", len(cases.Render), err)
	}
	for _, tc := range cases.Render {
		t.Run(tc.Name, func(t *testing.T) {
			if got := Render(tc.Schema, tc.Attrs, tc.Lang); got != tc.Want {
				t.Errorf("Render() = %q, want %q", got, tc.Want)
			}
		})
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

func TestTemplate(t *testing.T) {
	if got := Template(json.RawMessage(`{"x-label":"  {title} "}`)); got != "{title}" {
		t.Errorf("Template() = %q", got)
	}
	if got := Template(json.RawMessage(`{"type":"object"}`)); got != "" {
		t.Errorf("Template() = %q, want empty", got)
	}
	if got := Template(nil); got != "" {
		t.Errorf("Template(nil) = %q", got)
	}
}
