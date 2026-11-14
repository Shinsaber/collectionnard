package privacy

import (
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
)

const ownership = `{
  "type": "object",
  "x-order": ["condition", "purchase_price", "acquisition_date"],
  "required": ["condition", "purchase_price"],
  "x-labels": {"fr": {"condition": "État", "purchase_price": "Prix d'achat"}, "en": {"purchase_price": "Price"}},
  "properties": {
    "condition": {"type": "string"},
    "purchase_price": {"type": "number", "x-private": true},
    "acquisition_date": {"type": "string", "format": "date"}
  }
}`

func TestCanView(t *testing.T) {
	owner, other, friend := uuid.New(), uuid.New(), uuid.New()
	ownerV, otherV := NewViewer(owner, nil), NewViewer(other, []uuid.UUID{uuid.New()})
	friendV, anon := NewViewer(friend, []uuid.UUID{owner}), NewViewer(uuid.Nil, []uuid.UUID{owner})
	cases := []struct {
		vis    string
		viewer Viewer
		want   bool
	}{
		{Private, ownerV, true},
		{Private, otherV, false},
		{Private, friendV, false},
		{Private, anon, false},
		{Friends, ownerV, true},
		{Friends, friendV, true},
		{Friends, otherV, false},
		{Friends, anon, false},
		{Members, otherV, true},
		{Members, anon, false},
		{Public, anon, true},
		{"bogus", friendV, false},
	}
	for _, c := range cases {
		if got := CanView(c.vis, owner, c.viewer); got != c.want {
			t.Errorf("CanView(%s, viewer=%v) = %v", c.vis, c.viewer.ID, got)
		}
	}
	if CanView(Private, uuid.Nil, Viewer{}) {
		t.Error("an anonymous viewer is never the owner")
	}
}

// Valid knows the levels of Visibilities and nothing else: anonymous is a
// visibility of reviews only.
func TestValid(t *testing.T) {
	for _, v := range []string{"private", "friends", "members", "public"} {
		if !Valid(v) {
			t.Errorf("%s refused", v)
		}
	}
	for _, v := range []string{"", "anonymous", "rating_only", "Public"} {
		if Valid(v) {
			t.Errorf("%q accepted", v)
		}
	}
}

func TestLevelsOf(t *testing.T) {
	owner, me := uuid.New(), uuid.New()
	if got := LevelsOf(NewViewer(me, []uuid.UUID{owner}), owner); !reflect.DeepEqual(got, []string{Friends, Members, Public}) {
		t.Errorf("friend: %v", got)
	}
	if got := LevelsOf(NewViewer(me, nil), owner); !reflect.DeepEqual(got, []string{Members, Public}) {
		t.Errorf("member: %v", got)
	}
	if got := LevelsOf(Viewer{}, owner); !reflect.DeepEqual(got, []string{Public}) {
		t.Errorf("anonymous: %v", got)
	}
}

func TestHiddenFields(t *testing.T) {
	schema := json.RawMessage(ownership)
	if got := HiddenFields(schema, nil); !reflect.DeepEqual(got, []string{"purchase_price"}) {
		t.Errorf("default = %v", got)
	}
	if got := HiddenFields(schema, []string{}); len(got) != 0 {
		t.Errorf("empty override shows everything, got %v", got)
	}
	if got := HiddenFields(schema, []string{"acquisition_date"}); !reflect.DeepEqual(got, []string{"acquisition_date"}) {
		t.Errorf("override = %v", got)
	}
	if got := UnknownFields(schema, []string{"condition", "nope"}); !reflect.DeepEqual(got, []string{"nope"}) {
		t.Errorf("unknown = %v", got)
	}
}

func TestStripAttributes(t *testing.T) {
	got := string(StripAttributes(json.RawMessage(`{"condition":"new","purchase_price":12.50,"n":12345678901234567890}`), []string{"purchase_price"}))
	if strings.Contains(got, "purchase_price") || !strings.Contains(got, `"condition":"new"`) || !strings.Contains(got, "12345678901234567890") {
		t.Errorf("got %s", got)
	}
	if got := string(StripAttributes(json.RawMessage(`not json`), nil)); got != `{}` {
		t.Errorf("invalid attributes: %s", got)
	}
	if got := string(StripAttributes(json.RawMessage(`[1]`), []string{"x"})); got != `{}` {
		t.Errorf("non-object attributes: %s", got)
	}
}

func TestStripSchema(t *testing.T) {
	got := string(StripSchema(json.RawMessage(ownership), []string{"purchase_price"}))
	if strings.Contains(got, "purchase_price") || strings.Contains(got, "Prix") || strings.Contains(got, "Price") {
		t.Errorf("hidden property still mentioned: %s", got)
	}
	var m map[string]any
	_ = json.Unmarshal([]byte(got), &m)
	if !reflect.DeepEqual(m["x-order"], []any{"condition", "acquisition_date"}) || !reflect.DeepEqual(m["required"], []any{"condition"}) {
		t.Errorf("order / required: %v %v", m["x-order"], m["required"])
	}
	if same := StripSchema(json.RawMessage(ownership), nil); string(same) != ownership {
		t.Error("nothing hidden: schema returned as is")
	}
}

// Audit C-022: the Go and the TypeScript (orderedKeys, web/src/lib/schema.ts)
// order the keys of a schema the same way, on the cases both read.
func TestProperties_SharedCases(t *testing.T) {
	raw, err := os.ReadFile("../../../web/tests/fixtures/label-cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases struct {
		Order []struct {
			Name   string          `json:"name"`
			Schema json.RawMessage `json:"schema"`
			Want   []string        `json:"want"`
		} `json:"order"`
	}
	if err := json.Unmarshal(raw, &cases); err != nil || len(cases.Order) < 5 {
		t.Fatalf("label-cases.json: %d cases, %v", len(cases.Order), err)
	}
	for _, tc := range cases.Order {
		got := Properties(tc.Schema)
		if len(got) == 0 && len(tc.Want) == 0 {
			continue
		}
		if !reflect.DeepEqual(got, tc.Want) {
			t.Errorf("%s: %v, want %v", tc.Name, got, tc.Want)
		}
	}
}
