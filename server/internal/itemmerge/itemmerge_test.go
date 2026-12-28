package itemmerge_test

import (
	"encoding/json"
	"reflect"
	"slices"
	"testing"

	"github.com/shinsaber/colec/internal/itemmerge"
)

const schema = `{"type":"object","x-order":["year","title"],"properties":{
	"title":{"type":"object","x-widget":"i18n-text"},"year":{"type":"integer"},"pages":{"type":"integer"},
	"isbn":{"type":"string"},"printings":{"type":"array","items":{"type":"string"}},"roles":{"type":"array","items":{"type":"string","enum":["a","b"]}},"formats":{"type":"array"},"languages":{"type":"array","x-widget":"language","items":{"type":"string"}},"ids":{"type":"object"},
	"images":{"type":"object","x-widget":"image-gallery"},"links":{"type":"array","x-widget":"links"}}}`

func TestAttributes(t *testing.T) {
	cases := []struct {
		name, kept, retired, want string
		conflicts                 []string
	}{
		{"fills the empty fields", `{"year":1984,"isbn":""}`, `{"isbn":"978","pages":200,"year":null}`,
			`{"year":1984,"isbn":"978","pages":200}`, nil},
		{"keeps its values and lists the disagreements in display order", `{"title":{"fr":"Tome 1"},"year":1984,"formats":["cd"]}`,
			`{"formats":["lp"],"title":{"fr":"T1","en":"Volume 1"},"year":1985}`,
			`{"title":{"fr":"Tome 1","en":"Volume 1"},"year":1984,"formats":["cd"]}`, []string{"year", "title", "formats"}},
		{"the same value is no conflict", `{"year":1984,"ids":{"bnf":"1"}}`, `{"year":1984,"ids":{"bnf":"1","wikidata":"Q1","empty":""}}`,
			`{"year":1984,"ids":{"bnf":"1","wikidata":"Q1"}}`, nil},
		{"photos and links add up", `{"images":{"cover":["/a"],"default_image":"/a"},"links":[{"url":"x"}]}`,
			`{"images":{"cover":["/a","/b"],"back":["/c"],"default_image":"/b"},"links":[{"url":"x","label":"X"},{"url":"y"}]}`,
			`{"images":{"cover":["/a","/b"],"back":["/c"],"default_image":"/a"},"links":[{"url":"x"},{"url":"y"}]}`, nil},
		{"a property unknown to the schema follows", `{"other":1}`, `{"other":2,"extra":"e"}`, `{"other":1,"extra":"e"}`, []string{"other"}},
		{"free values add up, a choice among an enum disagrees", `{"printings":["1","2"],"roles":["a"]}`, `{"printings":["3","1"],"roles":["b"]}`,
			`{"printings":["1","2","3"],"roles":["a"]}`, []string{"roles"}},
		{"editions in two languages are not one bilingual book", `{"languages":["fr"]}`, `{"languages":["en"]}`, `{"languages":["fr"]}`, []string{"languages"}},
		{"a list facing a text keeps its values", `{"printings":["1"]}`, `{"printings":"2"}`, `{"printings":["1"]}`, nil},
		{"null attributes", `null`, `{"year":1}`, `{"year":1}`, nil},
		{"links that are not a list are ignored", `{"links":[{"url":"x"}]}`, `{"links":"y"}`, `{"links":[{"url":"x"}]}`, nil},
	}
	for _, c := range cases {
		got, conflicts, err := itemmerge.Attributes(json.RawMessage(schema), json.RawMessage(c.kept), json.RawMessage(c.retired))
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		var g, w any
		_ = json.Unmarshal(got, &g)
		_ = json.Unmarshal([]byte(c.want), &w)
		if !reflect.DeepEqual(g, w) {
			t.Errorf("%s: %s, want %s", c.name, got, c.want)
		}
		if !slices.Equal(conflicts, c.conflicts) {
			t.Errorf("%s: conflicts %v, want %v", c.name, conflicts, c.conflicts)
		}
	}
	for _, bad := range [][2]string{{`[]`, `{}`}, {`{}`, `[]`}} {
		if _, _, err := itemmerge.Attributes(nil, json.RawMessage(bad[0]), json.RawMessage(bad[1])); err == nil {
			t.Errorf("%v: an error is expected", bad)
		}
	}
}
