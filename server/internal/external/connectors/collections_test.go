package connectors_test

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external/bnf"
	"github.com/shinsaber/colec/internal/external/connectors"
	"github.com/shinsaber/colec/internal/external/connectors/connectorstest"
	"github.com/shinsaber/colec/internal/model"
)

const (
	folioCollection  = "bnf:cb34234540g"
	pocketCollection = "bnf:cb34228117m"
)

// Version 1.0, lot 8e: a book of its own joins the collection of its publisher,
// numbered or not; the sheet carries the identifier of the BnF record.
func TestCollections_BookOfItsOwn(t *testing.T) {
	plan, err := connectorstest.NewSources(t).NovelsConnector(connectorstest.NewCatalog(t)).
		Preview(context.Background(), model.ExternalImportRequest{Work: etranger, Editions: []string{folio2013}})
	if err != nil {
		t.Fatal(err)
	}
	folio := nodeByKey(t, plan, folioCollection)
	if folio.Role != model.NodeCollection || folio.ItemTypeID != connectorstest.TypeID(t, "PublisherCollection") ||
		folio.Parent != "bnf:cb436623939" || !folio.Selected || jsonValue(t, folio.Attributes, "name") != "Collection Folio" {
		t.Errorf("Folio: %+v %s", folio, folio.Attributes)
	}
	if r := relation(plan, folioCollection, "bnf:cb436623939#volume"); r == nil || string(r.Attributes) != "{}" ||
		r.RelationTypeID != connectorstest.TypeID(t, "contains_publication") {
		t.Errorf("Folio → volume: %+v", r)
	}
	if r := relation(plan, folioCollection, "publisher:gallimard"); r == nil || string(r.Attributes) != `{"roles":["publisher"]}` {
		t.Errorf("Folio → Gallimard: %+v", r)
	}
}

// The volumes of a set join the collection that numbers them, not the one that does not.
func TestCollections_NumberedVolumes(t *testing.T) {
	plan, err := connectorstest.NewSources(t).NovelsConnector(connectorstest.NewCatalog(t)).
		Preview(context.Background(), model.ExternalImportRequest{Editions: []string{pocketSet}})
	if err != nil {
		t.Fatal(err)
	}
	if got := nodesOf(plan, model.NodeCollection); len(got) != 1 || got[0] != pocketCollection {
		t.Fatalf("collections: %v", got)
	}
	if n := jsonValue(t, nodeByKey(t, plan, pocketCollection).Attributes, "name"); n != "Presses pocket" {
		t.Errorf("name: %v", n)
	}
	for volume, want := range map[string]string{"bnf:cb45718977k": `{"order":6097}`, "bnf:cb47420905r": `{"order":6098}`, "bnf:cb45840019s": `{"order":6099}`} {
		if r := relation(plan, pocketCollection, volume); r == nil || string(r.Attributes) != want {
			t.Errorf("%s: %+v, want %s", volume, r, want)
		}
	}
}

// A collection already in the catalogue is found by its identifier, and keeps its name.
func TestCollections_Existing(t *testing.T) {
	cat := connectorstest.NewCatalog(t)
	id := uuid.New()
	cat.Items = []model.Item{{ID: id, ItemTypeID: connectorstest.TypeID(t, "PublisherCollection"),
		Attributes: json.RawMessage(`{"name":"Folio","external_ids":{"bnf_ark":"ark:/12148/cb34234540g"}}`)}}
	plan, err := connectorstest.NewSources(t).NovelsConnector(cat).
		Preview(context.Background(), model.ExternalImportRequest{Editions: []string{folio2013}})
	if err != nil {
		t.Fatal(err)
	}
	folio := nodeByKey(t, plan, folioCollection)
	if folio.ExistingItemID == nil || *folio.ExistingItemID != id || jsonValue(t, folio.Attributes, "name") != "Folio" {
		t.Errorf("Folio: %+v %s", folio, folio.Attributes)
	}
}

// What a record says of a collection, and what is not one.
func TestCollections_Rules(t *testing.T) {
	link := func(number, name, rank string) bnf.Field {
		f := bnf.Field{Tag: "410", Subfields: []bnf.Subfield{{Code: "0", Value: number}, {Code: "t", Value: name}}}
		if rank != "" {
			f.Subfields = append(f.Subfields, bnf.Subfield{Code: "v", Value: rank})
		}
		return f
	}
	cases := map[string]struct {
		field      bnf.Field
		workType   string
		volume     int
		publishers []string
		want       string // attributes of the link, "" when there is none
		publisher  bool   // the collection is linked to its publisher
	}{
		"numbered book":              {link("34240238", "Rororo", "432"), "Comic", 0, []string{"Rowohlt"}, `{"order":432}`, true},
		"unnumbered book":            {link("41476708", "Label 619", ""), "Comic", 0, []string{"Ankama"}, `{}`, true},
		"two publishers":             {link("41476708", "Label 619", ""), "Comic", 0, []string{"Ankama", "Rue de Sèvres"}, `{}`, false},
		"no publisher":               {link("41476708", "Label 619", ""), "Comic", 0, nil, `{}`, false},
		"numbered volume":            {link("34240238", "Rororo", "n° 432"), "Comic", 2, nil, `{"order":432}`, false},
		"unnumbered volume":          {link("41476708", "Label 619", ""), "Comic", 2, nil, "", false},
		"number of the volume":       {link("34292888", "Collection Manga (Grenoble)", "8"), "Manga", 8, nil, "", false},
		"manga category":             {link("38992207", "Shonen manga", ""), "Manga", 0, nil, "", false},
		"numbered collection, manga": {link("38992207", "Shonen manga", "12"), "Manga", 0, nil, `{"order":12}`, false},
		"the set itself":             {link("34338439", "Une aventure d'Astérix", "31"), "Comic", 2, nil, "", false},
		"title of the series":        {link("41476708", "ROUGE", "3"), "Comic", 2, nil, "", false},
		"no record of its own":       {link("", "Label 619", "3"), "Comic", 0, nil, "", false},
		"no name":                    {link("41476708", "", "3"), "Comic", 0, nil, "", false},
	}
	conn := connectorstest.NewSources(t).Connector(connectorstest.NewCatalog(t))
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			rec := &bnf.Record{Fields: []bnf.Field{c.field}}
			plan, err := connectors.PlanCollections(context.Background(), conn, rec, c.workType, "Rouge", "34338439", c.volume, c.publishers...)
			if err != nil {
				t.Fatal(err)
			}
			keys := nodesOf(plan, model.NodeCollection)
			if c.want == "" {
				if len(keys) > 0 {
					t.Errorf("collection proposed: %v", keys)
				}
				return
			}
			if len(keys) != 1 {
				t.Fatalf("collections: %v", keys)
			}
			if r := relation(plan, keys[0], "item"); r == nil || string(r.Attributes) != c.want {
				t.Errorf("link: %+v, want %s", r, c.want)
			}
			linked := false
			for _, r := range plan.Relations {
				linked = linked || r.From == keys[0] && r.RelationTypeID == connectorstest.TypeID(t, "published_by")
			}
			if linked != c.publisher {
				t.Errorf("linked to a publisher: %v", linked)
			}
		})
	}
}

// A video release joins its collection the same way, linked to the publisher and not to the distributor.
func TestCollections_VideoRelease(t *testing.T) {
	sub := func(tag string, codes ...string) bnf.Field {
		f := bnf.Field{Tag: tag}
		for i := 0; i < len(codes); i += 2 {
			f.Subfields = append(f.Subfields, bnf.Subfield{Code: codes[i], Value: codes[i+1]})
		}
		return f
	}
	plan, err := connectors.PlanVideoRelease(context.Background(), connectorstest.NewSources(t).FilmsConnector(connectorstest.NewCatalog(t)),
		&bnf.Record{ARK: "ark:/12148/cb42284376s", Fields: []bnf.Field{
			sub("200", "a", "Le voyage de Chihiro"), sub("215", "a", "1 DVD vidéo zone 2 (2 h)"),
			sub("410", "0", "41476708", "t", "Collection Studio Ghibli", "v", "7"),
			sub("712", "a", "Buena vista home entertainment", "4", "310"), sub("712", "a", "Studio Ghibli", "4", "650"),
		}})
	if err != nil {
		t.Fatal(err)
	}
	keys := nodesOf(plan, model.NodeCollection)
	if len(keys) != 1 {
		t.Fatalf("collections: %v", keys)
	}
	if r := relation(plan, keys[0], "bnf:cb42284376s"); r == nil || string(r.Attributes) != `{"order":7}` {
		t.Errorf("collection → release: %+v", r)
	}
	if r := relation(plan, keys[0], "publisher:studio ghibli"); r == nil {
		t.Errorf("collection → publisher missing: %+v", plan.Relations)
	}
}
