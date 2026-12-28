package itemquery

import (
	"encoding/json"
	"net/url"
	"testing"
)

// Audit Q-044: a property whose type is a list made the whole schema unreadable, so every filter and sort of the item
// type failed. A nullable property has the kind of its other type; one that cannot be read is not filtered, alone.
func TestProperties_TypeList(t *testing.T) {
	p, err := Properties(json.RawMessage(`{"properties": {
		"title":  {"type": "string"},
		"year":   {"type": ["integer", "null"]},
		"aired":  {"type": ["null", "string"], "format": "date"},
		"genres": {"type": ["array", "null"], "items": {"type": ["string", "null"]}},
		"code":   {"type": ["string", "integer"]},
		"free":   true,
		"odd":    {"type": "string", "format": 3}
	}}`))
	if err != nil {
		t.Fatal(err)
	}
	for key, want := range map[string]Kind{"title": KindString, "year": KindInteger, "aired": KindDate, "genres": KindArray, "code": ""} {
		if got := p[key].Kind(); got != want {
			t.Errorf("%s: kind %q, want %q", key, got, want)
		}
	}
	for _, key := range []string{"free", "odd"} {
		if _, ok := p[key]; ok {
			t.Errorf("%s cannot be read and is a property", key)
		}
	}
	f, err := ParseFilters(url.Values{"attr.year.gte": {"1990"}}, p)
	if err != nil || len(f) != 1 || f[0].Values[0] != int64(1990) {
		t.Errorf("filter on a nullable integer: %+v %v", f, err)
	}
	if s, _, err := ParseSort("-attr.year", p); err != nil || !s.Numeric {
		t.Errorf("sort by a nullable integer: %+v %v", s, err)
	}
	if _, err := Properties(json.RawMessage(`{"properties": []}`)); err == nil {
		t.Error("properties that are not an object")
	}
}
