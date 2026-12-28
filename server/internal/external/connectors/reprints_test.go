package connectors_test

import (
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external/bnf"
	"github.com/shinsaber/colec/internal/external/connectors"
	"github.com/shinsaber/colec/internal/external/connectors/connectorstest"
	"github.com/shinsaber/colec/internal/model"
)

// volumeRecord is a volume of the set 343: number, title, ISBN, year, edition statement.
func volumeRecord(ark, number, title, isbn, year, statement string) bnf.Record {
	f := func(tag, code, value string) bnf.Field {
		return bnf.Field{Tag: tag, Subfields: []bnf.Subfield{{Code: code, Value: value}}}
	}
	r := bnf.Record{ARK: "ark:/12148/cb" + ark, Fields: []bnf.Field{
		f("100", "a", "20000101d"+year+"    "), f("010", "a", isbn), f("200", "a", title), f("225", "v", number),
	}}
	if statement != "" {
		r.Fields = append(r.Fields, f("205", "a", statement))
	}
	return r
}

// Version 1.0, lot 8b: a reprint is the same volume under another ISBN; a
// collector is a version of its own, left to the reader. An existing volume found
// by one of its ISBN gains the others.
func TestReprintsJoinTheirVolume(t *testing.T) {
	// The second volume is already in the catalogue, under the ISBN of a printing of its own.
	cat := connectorstest.NewCatalog(t)
	cat.Items = []model.Item{{ID: uuid.New(), ItemTypeID: connectorstest.TypeID(t, "Volume"),
		Attributes: json.RawMessage(`{"number":2,"isbn":["9782723499999","9782723433365"]}`)}}
	plan, err := connectors.PlanVolumes(context.Background(), connectorstest.NewSources(t).Connector(cat), []bnf.Record{
		volumeRecord("3", "1", "Romance  dawn", "9782723488525", "2013", "Nouvelle édition"),
		volumeRecord("1", "1", "Romance Dawn", "9782723433358", "2000", ""),
		volumeRecord("2", "1", "Romance Dawn", "9782344001240", "2014", "Éd. collector"),
		volumeRecord("4", "2", "Luffy versus Baggy", "9782723433365", "2000", ""),
		volumeRecord("7", "2", "Luffy versus Baggy", "9782723433396", "2010", ""),
		volumeRecord("5", "2", "Coffret", "9782723433372", "2005", "Édition limitée"),
		volumeRecord("6", "3", "Morgane", "9782723433389", "2000", "Variant cover"),
	}, "343")
	if err != nil {
		t.Fatal(err)
	}

	type volume struct {
		isbn     any
		variant  any
		selected bool
		note     string
	}
	got := map[string]volume{}
	for _, n := range plan.Nodes[1:] {
		a := attrs(t, n.Attributes)
		got[n.Key] = volume{a["isbn"], a["variant"], n.Selected, n.Note}
	}
	want := map[string]volume{
		"bnf:cb1": {[]any{"9782723433358", "9782723488525"}, nil, true, ""},
		"bnf:cb2": {[]any{"9782344001240"}, "collector", false, model.NoteVariant},
		"bnf:cb4": {[]any{"9782723499999", "9782723433365", "9782723433396"}, nil, true, ""},
		"bnf:cb5": {[]any{"9782723433372"}, "limited_edition", false, model.NoteVariant},
		"bnf:cb6": {[]any{"9782723433389"}, "alternate_cover", false, model.NoteVariant},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("volumes:\n%+v\nwant\n%+v", got, want)
	}
	if n := len(plan.Relations); n != 5 {
		t.Errorf("%d relations to the edition, want one per volume", n)
	}
}

// Version 1.0, lot 8c: a bilingual book keeps every language of its text.
func TestTextLanguages(t *testing.T) {
	for want, codes := range map[string][]string{
		"[fr en]": {"fre", "eng", "fre"},
		"[ru]":    {"rus"},
		"[fro]":   {"fro"},
		"[fr]":    nil,
		"[de]":    {"mul", "ger"},
	} {
		field := bnf.Field{Tag: "101"}
		for _, c := range codes {
			field.Subfields = append(field.Subfields, bnf.Subfield{Code: "a", Value: c})
		}
		if got := fmt.Sprint(connectors.TextLanguages(&bnf.Record{Fields: []bnf.Field{field}})); got != want {
			t.Errorf("languages of %v = %s, want %s", codes, got, want)
		}
	}
}
