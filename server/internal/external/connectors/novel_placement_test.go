package connectors_test

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external/bnf"
	"github.com/shinsaber/colec/internal/external/connectors"
	"github.com/shinsaber/colec/internal/external/connectors/connectorstest"
	"github.com/shinsaber/colec/internal/model"
)

const (
	metro         = "Q916423"
	metroKey      = "wikidata:" + metro
	metroUniverse = "wikidata:Q1925693"
	metroBook     = "ark:/12148/cb435531610"
	metroParis    = "ark:/12148/cb46820723p"
	metroParisKey = "bnf:cb46820723p"
	riveGauche    = "ark:/12148/cb465491473" // « Rive gauche », first volume of the trilogy, alone
)

func previewNovels(t *testing.T, cat connectors.Catalog, req model.ExternalImportRequest) *model.ExternalPlan {
	t.Helper()
	plan, err := connectorstest.NewSources(t).NovelsConnector(cat).Preview(context.Background(), req)
	if err != nil {
		t.Fatal(err)
	}
	return plan
}

// The maintainer's report of 2026-12-25: the BnF lists « Métro Paris 2033 » (P. Bordage)
// under « Métro 2033 » (D. Gloukhovski), and the import filed it as an edition of it.
// It is another novel, in the same universe.
func TestNovelPlacement_ParallelSeries(t *testing.T) {
	plan := previewNovels(t, connectorstest.NewCatalog(t), model.ExternalImportRequest{Work: metro, Editions: []string{metroBook, metroParis}})
	paris := newWorkKey(t, "Novel", "metro paris 2033")
	if got := nodesOf(plan, model.NodeWork); !slices.Equal(got, []string{metroKey, paris}) {
		t.Fatalf("works = %v", got)
	}
	for edition, work := range map[string]string{"bnf:cb435531610": metroKey, metroParisKey: paris} {
		if n := nodeByKey(t, plan, edition); n.Parent != work || relation(plan, work, edition) == nil {
			t.Errorf("%s in %s, want %s", edition, n.Parent, work)
		}
	}
	// Wikidata tells the fictional universe (P1434): no new one is proposed.
	if got := nodesOf(plan, model.NodeUniverse); !slices.Equal(got, []string{metroUniverse}) {
		t.Fatalf("universes = %v", got)
	}
	for _, work := range []string{metroKey, paris} {
		if relation(plan, metroUniverse, work) == nil {
			t.Errorf("%s out of the universe", work)
		}
	}
	// The author of the record is the author of the new novel, not of the first one.
	bordage := ""
	for _, n := range plan.Nodes {
		if n.Role == model.NodePerson && jsonValue(t, n.Attributes, "last_name") == "Bordage" {
			bordage = n.Key
		}
	}
	if r := relation(plan, paris, bordage); r == nil || string(r.Attributes) != `{"roles":["author"]}` || relation(plan, metroKey, bordage) != nil {
		t.Errorf("author of the trilogy: %+v", r)
	}
	if plan.Placement == nil || len(plan.Placement.WorkTypeIDs) != 3 || plan.Placement.WorkTypeIDs[0] != connectorstest.TypeID(t, "Novel") {
		t.Errorf("placement: %+v", plan.Placement)
	}
}

// The choice of the reader wins, universe included.
func TestNovelPlacement_Chosen(t *testing.T) {
	plan := previewNovels(t, connectorstest.NewCatalog(t), model.ExternalImportRequest{
		Work: metro, Editions: []string{metroParis}, Universe: &model.ExternalUniverse{},
		Placements: map[string]model.ExternalPlacement{metroParisKey: {}},
	})
	if got := nodesOf(plan, model.NodeWork); !slices.Equal(got, []string{metroKey}) || nodeByKey(t, plan, metroParisKey).Parent != metroKey {
		t.Errorf("works = %v", got)
	}
	if got := nodesOf(plan, model.NodeUniverse); len(got) != 0 {
		t.Errorf("universes = %v", got)
	}
}

// A saga is not a universe: refusing the universe keeps the cycle of the novel, and
// a second novel does not enter the cycle of the first.
func TestNovelPlacement_SagaIsNotUniverse(t *testing.T) {
	cat := connectorstest.NewCatalog(t)
	plan := previewNovels(t, cat, model.ExternalImportRequest{Work: etranger, Editions: []string{folio2013}, Universe: &model.ExternalUniverse{}})
	if got := nodesOf(plan, model.NodeUniverse); !slices.Equal(got, []string{"wikidata:" + cycleAbsurd}) {
		t.Errorf("without universe = %v", got)
	}
	plan = previewNovels(t, cat, model.ExternalImportRequest{Work: etranger, Editions: []string{metroBook}})
	other := newWorkKey(t, "Novel", "metro 2033")
	if relation(plan, "wikidata:"+cycleAbsurd, other) != nil {
		t.Error("another novel in the cycle of the first")
	}
	// The record dates the edition (2011), not the first publication (2005): the year of the novel stays empty.
	if a := attrs(t, nodeByKey(t, plan, other).Attributes); a["release_year"] != nil || a["start_year"] != nil {
		t.Errorf("year of a novel read from its edition: %v", a)
	}
	universe := "universe:l etranger"
	if relation(plan, universe, other) == nil || relation(plan, universe, "wikidata:"+etranger) == nil {
		t.Errorf("universes = %v", nodesOf(plan, model.NodeUniverse))
	}
}

// An edition imported alone has its novel: the one of the catalogue the BnF names, else a new one.
func TestNovelPlacement_EditionOnly(t *testing.T) {
	cat := connectorstest.NewCatalog(t)
	plan := previewNovels(t, cat, model.ExternalImportRequest{Editions: []string{riveGauche}})
	if got := nodesOf(plan, model.NodeWork); !slices.Equal(got, []string{newWorkKey(t, "Novel", "rive gauche")}) {
		t.Errorf("works = %v", got)
	}
	id := uuid.New()
	cat.Items = []model.Item{{ID: id, ItemTypeID: connectorstest.TypeID(t, "Novel"),
		Attributes: json.RawMessage(`{"title":{"fr":"L'Étranger (Camus)"},"external_ids":{"bnf_ark":"ark:/12148/cb11958514w"}}`)}}
	plan = previewNovels(t, cat, model.ExternalImportRequest{Editions: []string{outsider}})
	works := nodesOf(plan, model.NodeWork)
	if len(works) != 1 || nodeByKey(t, plan, works[0]).ExistingItemID == nil || *nodeByKey(t, plan, works[0]).ExistingItemID != id {
		t.Errorf("translation alone: %v", works)
	}
}

func TestNovelPlacement_Refused(t *testing.T) {
	_, err := connectorstest.NewSources(t).NovelsConnector(connectorstest.NewCatalog(t)).Preview(context.Background(),
		model.ExternalImportRequest{Work: metro, Placements: map[string]model.ExternalPlacement{metroParisKey: {}}})
	if !errors.As(err, new(connectors.InputError)) {
		t.Errorf("err = %v, want InputError", err)
	}
}

// What tells that a record is an edition of the chosen novel.
func TestSameNovel(t *testing.T) {
	const camus, bordage, stranger = "11894985", "12935018", "11958514"
	field := func(tag string, codes ...string) bnf.Field {
		f := bnf.Field{Tag: tag}
		for i := 0; i < len(codes); i += 2 {
			f.Subfields = append(f.Subfields, bnf.Subfield{Code: codes[i], Value: codes[i+1]})
		}
		return f
	}
	author := func(id string) bnf.Field { return field("700", "3", id, "4", "070") }
	fr, title := field("101", "a", "fre"), func(s string) bnf.Field { return field("200", "a", s) }
	for name, c := range map[string]struct {
		fields []bnf.Field
		want   bool
	}{
		"work record":                    {[]bnf.Field{field("101", "a", "eng"), title("The Outsider"), field("500", "3", stranger)}, true},
		"record of another work":         {[]bnf.Field{fr, title("L'étranger"), field("500", "3", "13516296")}, false},
		"same title":                     {[]bnf.Field{fr, title("L'étranger")}, true},
		"another author":                 {[]bnf.Field{fr, title("Univers de l'étranger"), author(bordage)}, false},
		"same title, another author":     {[]bnf.Field{fr, title("L'étranger"), author(bordage)}, false},
		"same author, another title":     {[]bnf.Field{fr, title("La peste"), author(camus)}, false},
		"same author, compilation":       {[]bnf.Field{fr, title("L'étranger. La peste"), author(camus)}, true},
		"a title inside a word":          {[]bnf.Field{fr, title("L'étrangère"), author(camus)}, false},
		"original title of the record":   {[]bnf.Field{fr, title("Autre titre"), field("454", "t", "L'étranger")}, true},
		"language without a known title": {[]bnf.Field{field("101", "a", "pol"), title("Obcy"), author(camus)}, true},
		"no title":                       {[]bnf.Field{fr}, true},
	} {
		if got := connectors.SameNovel(&bnf.Record{Fields: c.fields}, "ark:/12148/cb11958514w", bnf.ARK(camus), map[string]any{"fr": "L'Étranger"}); got != c.want {
			t.Errorf("%s: %v, want %v", name, got, c.want)
		}
	}
}
