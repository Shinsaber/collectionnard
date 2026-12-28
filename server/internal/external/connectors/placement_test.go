package connectors_test

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external/connectors"
	"github.com/shinsaber/colec/internal/external/connectors/connectorstest"
	"github.com/shinsaber/colec/internal/model"
)

const (
	freaks         = "Q3086751"
	freaksSet      = "ark:/12148/cb41332250b"
	funeraillesSet = "ark:/12148/cb43663225s"
	rougeSet       = "ark:/12148/cb43537633p"
	masiko         = "ark:/12148/cb44289007m"

	freaksKey    = "wikidata:" + freaks
	universeKey  = "universe:freaks squeele"
	freaksSetKey = "bnf:cb41332250b"
	rougeKey     = "bnf:cb43537633p"
)

func newWorkKey(t *testing.T, typeName, title string) string {
	return "work:" + connectorstest.TypeID(t, typeName).String() + ":" + title
}

func nodesOf(p *model.ExternalPlan, role string) []string {
	var keys []string
	for _, n := range p.Nodes {
		if n.Role == role {
			keys = append(keys, n.Key)
		}
	}
	return keys
}

func preview(t *testing.T, cat connectors.Catalog, req model.ExternalImportRequest) *model.ExternalPlan {
	t.Helper()
	plan, err := connectorstest.NewSources(t).Connector(cat).Preview(context.Background(), req)
	if err != nil {
		t.Fatal(err)
	}
	return plan
}

func raw(t *testing.T, v any) json.RawMessage {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// Another story is another work: « Funérailles » and « Rouge » are not editions of
// Freaks' Squeele, a universe gathers the three.
func TestPlacement_SpinOffsAreWorks(t *testing.T) {
	plan := preview(t, connectorstest.NewCatalog(t),
		model.ExternalImportRequest{Work: freaks, Editions: []string{freaksSet, funeraillesSet, rougeSet}})

	funerailles, rouge := newWorkKey(t, "Comic", "freaks squeele funerailles"), newWorkKey(t, "Comic", "rouge")
	if got := nodesOf(plan, model.NodeWork); !slices.Equal(got, []string{freaksKey, funerailles, rouge}) {
		t.Fatalf("works = %v", got)
	}
	for edition, work := range map[string]string{freaksSetKey: freaksKey, "bnf:cb43663225s": funerailles, rougeKey: rouge} {
		if relation(plan, work, edition) == nil || nodeByKey(t, plan, edition).Parent != work {
			t.Errorf("edition %s is not published as %s", edition, work)
		}
	}
	if relation(plan, freaksKey, rougeKey) != nil {
		t.Error("« Rouge » is still an edition of the selected work")
	}
	if a := attrs(t, nodeByKey(t, plan, rouge).Attributes); a["start_year"] != nil || a["original_language"] != "fr" {
		t.Errorf("new work = %v: the record dates the edition, not the work", a)
	}
	if e := attrs(t, nodeByKey(t, plan, rougeKey).Attributes); e["start_year"] != 2013.0 {
		t.Errorf("the edition keeps its year: %v", e)
	}

	universe := nodeByKey(t, plan, universeKey)
	if universe.Role != model.NodeUniverse || !universe.Selected || universe.Status != model.NodeNew {
		t.Errorf("universe = %+v", universe)
	}
	for _, w := range []string{freaksKey, funerailles, rouge} {
		if relation(plan, universeKey, w) == nil {
			t.Errorf("%s is not in the universe", w)
		}
	}

	// The creators come from the record, and Florent Maudoux stays one person.
	people := nodesOf(plan, model.NodePerson)
	if len(people) != 2 || people[0] != "wikidata:Q3074103" {
		t.Fatalf("people = %v", people)
	}
	if r := relation(plan, rouge, "wikidata:Q3074103"); r == nil || !sameList(attrs(t, r.Attributes)["roles"], "author") {
		t.Errorf("author of Rouge = %+v", r)
	}
	if r := relation(plan, rouge, people[1]); r == nil || !sameList(attrs(t, r.Attributes)["roles"], "artist") {
		t.Errorf("artist of Rouge = %+v", r)
	}
	if plan.Placement == nil || len(plan.Placement.WorkTypeIDs) != 3 ||
		plan.Placement.UniverseTypeID != connectorstest.TypeID(t, "Universe") {
		t.Errorf("placement = %+v", plan.Placement)
	}
}

func TestPlacement_Chosen(t *testing.T) {
	novel, comic := connectorstest.TypeID(t, "Novel"), connectorstest.TypeID(t, "Comic")
	cat := connectorstest.NewCatalog(t)
	known := model.Item{ID: uuid.New(), ItemTypeID: comic, Attributes: raw(t, map[string]any{"title": map[string]any{"fr": "Rouge (Maudoux)"}})}
	world := model.Item{ID: uuid.New(), ItemTypeID: connectorstest.TypeID(t, "Universe"), Attributes: raw(t, map[string]any{"title": map[string]any{"fr": "Label 619"}})}
	cat.Items = []model.Item{known, world}
	req := model.ExternalImportRequest{Work: freaks, Editions: []string{rougeSet}}

	// The selected work after all: a single work, no universe.
	req.Placements = map[string]model.ExternalPlacement{rougeKey: {}}
	plan := preview(t, cat, req)
	if relation(plan, freaksKey, rougeKey) == nil || len(nodesOf(plan, model.NodeWork)) != 1 || len(nodesOf(plan, model.NodeUniverse)) != 0 {
		t.Errorf("selected work: works %v, universes %v", nodesOf(plan, model.NodeWork), nodesOf(plan, model.NodeUniverse))
	}

	// A new work of another type: its illustrator is not an author.
	req.Placements = map[string]model.ExternalPlacement{rougeKey: {ItemTypeID: &novel, Title: " L’Étoile du soir "}}
	req.Universe = &model.ExternalUniverse{Title: "Le monde de Maudoux"}
	plan = preview(t, cat, req)
	work := newWorkKey(t, "Novel", "l etoile du soir")
	if n := nodeByKey(t, plan, work); n.ItemTypeID != novel || relation(plan, work, rougeKey) == nil {
		t.Errorf("novel = %+v", n)
	}
	if got := nodesOf(plan, model.NodePerson); len(got) != 1 {
		t.Errorf("people = %v", got)
	}
	if relation(plan, "universe:le monde de maudoux", work) == nil {
		t.Error("the new work is not in the chosen universe")
	}

	// Items of the catalogue.
	req.Placements = map[string]model.ExternalPlacement{rougeKey: {ItemID: &known.ID}}
	req.Universe = &model.ExternalUniverse{ItemID: &world.ID}
	plan = preview(t, cat, req)
	work = "item:" + known.ID.String()
	if n := nodeByKey(t, plan, work); n.Status != model.NodeUnchanged || relation(plan, work, rougeKey) == nil ||
		relation(plan, "item:"+world.ID.String(), work) == nil {
		t.Errorf("known work = %+v", n)
	}

	// No universe at all.
	req.Universe = &model.ExternalUniverse{}
	if got := nodesOf(preview(t, cat, req), model.NodeUniverse); len(got) != 0 {
		t.Errorf("universes = %v, want none", got)
	}
}

// An edition of the catalogue keeps its work, and a work its universe: importing
// again creates neither twice.
func TestPlacement_KeepsTheCatalogue(t *testing.T) {
	cat := connectorstest.NewCatalog(t)
	item := func(typeName string, a map[string]any) *model.Item {
		return &model.Item{ID: uuid.New(), ItemTypeID: connectorstest.TypeID(t, typeName), Attributes: raw(t, a)}
	}
	title := func(s string) map[string]any { return map[string]any{"fr": s} }
	work := item("Comic", map[string]any{"title": title("Maudoux : Rouge")})
	world := item("Universe", map[string]any{"title": title("Univers Maudoux")})
	edition := item("Edition", map[string]any{"title": title("Rouge"), "external_ids": map[string]any{"bnf_ark": rougeSet}})
	main := item("Comic", map[string]any{"title": title("Freaks' Squeele"), "external_ids": map[string]any{"wikidata": freaks}})
	cat.Items = []model.Item{*work, *world, *edition, *main}
	link := func(rel string, from, to *model.Item) model.ItemRelation {
		return model.ItemRelation{ID: uuid.New(), RelationTypeID: connectorstest.TypeID(t, rel), SourceItemID: from.ID, TargetItemID: to.ID, Attributes: raw(t, map[string]any{})}
	}
	cat.Relations = []model.ItemRelation{link("published_as", work, edition), link("contains_work", world, work)}

	plan := preview(t, cat, model.ExternalImportRequest{Work: freaks, Editions: []string{rougeSet}})
	workKey, worldKey := "item:"+work.ID.String(), "item:"+world.ID.String()
	if r := relation(plan, workKey, rougeKey); r == nil || r.ExistingID == nil {
		t.Errorf("published_as = %+v, want the existing one", r)
	}
	if got := nodesOf(plan, model.NodeUniverse); !slices.Equal(got, []string{worldKey}) || relation(plan, worldKey, freaksKey) == nil {
		t.Errorf("universes = %v", got)
	}

	// The edition of the selected work itself: one work, nothing to gather.
	cat.Relations = []model.ItemRelation{link("published_as", main, edition)}
	plan = preview(t, cat, model.ExternalImportRequest{Work: freaks, Editions: []string{rougeSet}})
	if w, u := nodesOf(plan, model.NodeWork), nodesOf(plan, model.NodeUniverse); len(w) != 1 || len(u) != 0 {
		t.Errorf("works = %v, universes = %v", w, u)
	}
}

// Without a selected work, an edition brings its own: it is never left alone.
func TestPlacement_EditionOnly(t *testing.T) {
	plan := preview(t, connectorstest.NewCatalog(t), model.ExternalImportRequest{Editions: []string{masiko}})
	if got := nodesOf(plan, model.NodeWork); !slices.Equal(got, []string{newWorkKey(t, "Comic", "freaks squeele masiko")}) {
		t.Errorf("works = %v", got)
	}
	if len(nodesOf(plan, model.NodeVolume)) != 1 || len(nodesOf(plan, model.NodeUniverse)) != 0 {
		t.Errorf("volumes = %v, universes = %v", nodesOf(plan, model.NodeVolume), nodesOf(plan, model.NodeUniverse))
	}
}

func TestPlacement_Refused(t *testing.T) {
	src := connectorstest.NewSources(t)
	cat := connectorstest.NewCatalog(t)
	comic, volume := connectorstest.TypeID(t, "Comic"), connectorstest.TypeID(t, "Volume")
	tome := model.Item{ID: uuid.New(), ItemTypeID: volume, Attributes: raw(t, map[string]any{"number": 1})}
	cat.Items = []model.Item{tome}
	place := func(p model.ExternalPlacement) model.ExternalImportRequest {
		return model.ExternalImportRequest{Editions: []string{rougeSet}, Placements: map[string]model.ExternalPlacement{rougeKey: p}}
	}
	for name, req := range map[string]model.ExternalImportRequest{
		"edition not selected": {Work: freaks, Placements: map[string]model.ExternalPlacement{rougeKey: {}}},
		"no title":             place(model.ExternalPlacement{ItemTypeID: &comic}),
		"no type":              place(model.ExternalPlacement{Title: "Rouge"}),
		"not a work type":      place(model.ExternalPlacement{ItemTypeID: &volume, Title: "Rouge"}),
		"not a work":           place(model.ExternalPlacement{ItemID: &tome.ID}),
		"not a universe":       {Work: freaks, Universe: &model.ExternalUniverse{ItemID: &tome.ID}},
	} {
		if _, err := src.Connector(cat).Preview(context.Background(), req); !errors.As(err, new(connectors.InputError)) {
			t.Errorf("%s: err = %v, want InputError", name, err)
		}
	}
	unknown := uuid.New()
	if _, err := src.Connector(cat).Preview(context.Background(), place(model.ExternalPlacement{ItemID: &unknown})); !connectors.IsNotFound(err) {
		t.Errorf("unknown item: err = %v", err)
	}
	if _, err := src.FilmsConnector(cat).Preview(context.Background(),
		model.ExternalImportRequest{Work: "Q42", Universe: &model.ExternalUniverse{}}); !errors.As(err, new(connectors.InputError)) {
		t.Errorf("another connector: err = %v, want InputError", err)
	}
}

func TestSameWork(t *testing.T) {
	for _, c := range []struct {
		title, work string
		want        bool
	}{
		{"Dragon Ball", "Dragon Ball", true},
		{"Dragon Ball perfect edition", "Dragon Ball", true},
		{"Une aventure d'Astérix", "Astérix", true},
		{"L’Attaque des Titans", "L'Attaque des titans", true},
		{"La grande collection", "Édition originale", false},
		{"Dragon Ball Z", "Dragon Ball", false},
		{"Freaks' squeele Funérailles", "Freaks' Squeele", false},
		{"Rouge", "Freaks' Squeele", false},
	} {
		if got := connectors.SameWork(c.title, map[string]any{"fr": c.work}); got != c.want {
			t.Errorf("SameWork(%q, %q) = %v", c.title, c.work, got)
		}
	}
}

// Wikidata files « Funérailles » among the series of books: its description tells a
// comic. A series of novels stays out.
func TestSearchWorks_ComicFiledAsBooks(t *testing.T) {
	hits, err := connectorstest.NewSources(t).Connector(connectorstest.NewCatalog(t)).SearchWorks(context.Background(), "freaks squeele")
	if err != nil {
		t.Fatal(err)
	}
	if len(hits) != 2 || hits[1].ID != "Q100942427" || hits[1].ItemTypeID != connectorstest.TypeID(t, "Comic") {
		t.Errorf("hits = %+v", hits)
	}
}

// A book that belongs to no set is an edition of its own.
func TestSearchEditions_OneShotByISBN(t *testing.T) {
	hits, err := connectorstest.NewSources(t).Connector(connectorstest.NewCatalog(t)).
		SearchEditions(context.Background(), model.ExternalEditionQuery{ISBN: "9782359107449"})
	if err != nil {
		t.Fatal(err)
	}
	if len(hits) != 1 || hits[0].ID != masiko {
		t.Errorf("hits = %+v", hits)
	}
}
