package identifier

import (
	"encoding/json"
	"reflect"
	"testing"
)

const schema = `{"type":"object","properties":{
  "isbn":{"type":"string","x-identifier":true},
  "title":{"type":"string"},
  "external_ids":{"type":"object","properties":{
    "wikidata":{"type":"string","x-identifier":true},
    "note":{"type":"string"}}}}}`

func TestFields(t *testing.T) {
	got := Fields(json.RawMessage(schema))
	want := []Field{{"external_ids", "wikidata"}, {"isbn"}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %v", got)
	}
	if Fields(json.RawMessage(`not json`)) != nil {
		t.Error("invalid schema: no field")
	}
}

func TestValues(t *testing.T) {
	attrs := json.RawMessage(`{"isbn":" 978-2 ","printings":["978-2","",3," 978-3 "],"external_ids":{"wikidata":"Q1"},"title":"x","blank":"  "}`)
	for _, c := range []struct {
		f    Field
		want []string
	}{
		{Field{"isbn"}, []string{"978-2"}},
		{Field{"printings"}, []string{"978-2", "978-3"}},
		{Field{"external_ids", "wikidata"}, []string{"Q1"}},
		{Field{"missing"}, nil},
		{Field{"title", "deep"}, nil},
		{Field{"external_ids", "bnf_ark"}, nil},
		{Field{"blank"}, nil},
	} {
		if got := Values(attrs, c.f); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%v: %v, want %v", c.f, got, c.want)
		}
	}
	if got := Values(json.RawMessage(`not json`), Field{"isbn"}); got != nil {
		t.Errorf("unreadable attributes: %v", got)
	}
}
