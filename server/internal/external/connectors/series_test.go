package connectors_test

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external"
	"github.com/shinsaber/colec/internal/external/connectors/connectorstest"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/validator"
)

// Réponses réelles enregistrées le 2026-10-17 (testdata/series_*, tvmaze_*, wikidata_*_series.json) :
// Breaking Bad. Dans l'enregistrement, la saison 5 (Q2585769) a perdu sa liste d'épisodes (P527)
// pour que ses épisodes viennent de TVmaze.
const (
	breakingBad   = "Q1079"
	bbSeason1     = "Q1582890"
	bbSeason5     = "Q2585769"
	bbPilot       = "Q14625947"
	bbS1DVD       = "ark:/12148/cb435115984" // « Intégrale de la saison 1 », 3 DVD
	bbFinalDVD    = "ark:/12148/cb43745269n" // « Saison finale [Saison 5] », EAN 3333297204842
	amc           = "Q294660"
	vinceGilligan = "Q4500"
)

func TestSeriesSearch(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.SeriesConnector(connectorstest.NewCatalog(t))
	if conn.ID() != "series" || conn.Domain() != "tv" || conn.EditionCode() != "barcode" || !conn.EditionsByWork() {
		t.Errorf("id %s, domain %s", conn.ID(), conn.Domain())
	}
	ctx := context.Background()
	hits, err := conn.SearchWorks(ctx, "Breaking Bad")
	// The other two hits of the search are not recorded entities: left out.
	if err != nil || len(hits) != 1 || hits[0].ID != breakingBad || hits[0].ItemTypeID != connectorstest.TypeID(t, "Series") ||
		hits[0].StartYear == nil || *hits[0].StartYear != 2008 {
		t.Fatalf("works: %v %+v", err, hits)
	}

	eds, err := conn.SearchEditions(ctx, model.ExternalEditionQuery{Work: breakingBad})
	if err != nil {
		t.Fatal(err)
	}
	// 21 notices au titre « Breaking bad » : 17 coffrets (dont une notice sans type, reconnue à son support), sans le film El Camino ni « SOS.com ».
	titles := map[string]bool{}
	for _, h := range eds {
		titles[h.Title] = true
	}
	if len(eds) != 17 || !titles["Breaking bad — Intégrale de la saison 1"] || !titles["Breaking bad — Intégrale des saisons 1, 2 et 3"] {
		t.Errorf("box sets: %d %v", len(eds), titles)
	}
	byEAN, err := conn.SearchEditions(ctx, model.ExternalEditionQuery{Barcode: "3333297204842"})
	if err != nil || len(byEAN) != 1 || byEAN[0].ID != bbFinalDVD {
		t.Errorf("by EAN: %v %+v", err, byEAN)
	}
	var input external.InputError
	if _, err := conn.SearchEditions(ctx, model.ExternalEditionQuery{ISBN: "9782723433358"}); !errors.As(err, &input) {
		t.Errorf("ISBN: %v", err)
	}
}

func TestSeriesPreview(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.SeriesConnector(connectorstest.NewCatalog(t))
	plan, err := conn.Preview(context.Background(), model.ExternalImportRequest{Work: breakingBad, Editions: []string{bbS1DVD}})
	if err != nil {
		t.Fatal(err)
	}
	series := nodeByKey(t, plan, "wikidata:"+breakingBad)
	a := attrs(t, series.Attributes)
	if jsonPath(a, "title", "fr") != "Breaking Bad" || a["status"] != "completed" || a["start_year"] != 2008.0 || a["end_year"] != 2013.0 || a["season_count"] != 5.0 ||
		a["episode_count"] != 62.0 || jsonPath(a, "external_ids", "imdb") != "tt0903747" || jsonPath(a, "external_ids", "tvmaze") != "169" {
		t.Errorf("series: %v", a)
	}
	if c, _ := a["countries"].([]any); !slices.Equal(c, []any{"US"}) {
		t.Errorf("countries: %v", a["countries"])
	}

	if g, _ := a["genres"].([]any); !slices.Equal(g, []any{"crime", "drama", "thriller", "comedy", "western"}) {
		t.Errorf("genres: %v", a["genres"])
	}

	// AMC (chaîne câblée) : le diffuseur n'appartient pas à la série, ses années sont sur le lien.
	b := nodeByKey(t, plan, "wikidata:"+amc)
	if ba := attrs(t, b.Attributes); ba["name"] != "AMC" || ba["kind"] != "cable" || jsonPath(ba, "external_ids", "wikidata") != amc {
		t.Errorf("broadcaster: %v", ba)
	}
	if r := relation(plan, series.Key, b.Key); r == nil || jsonValue(t, r.Attributes, "start_year") != 2008.0 || jsonValue(t, r.Attributes, "end_year") != 2013.0 {
		t.Errorf("broadcast_on: %+v", r)
	}
	count := map[string]int{}
	sources := map[string]int{}
	for _, n := range plan.Nodes {
		count[n.Role]++
		if n.Role == model.NodeVolume {
			src, _ := jsonPath(attrs(t, n.Attributes), "sources").([]any)
			sources[src[0].(map[string]any)["source"].(string)]++
		}
	}
	if count[model.NodeSeason] != 5 || count[model.NodeVolume] != 62 || count[model.NodeEdition] != 1 {
		t.Errorf("nodes by role: %v", count)
	}
	// Saisons 1 à 4 de Wikidata (46 épisodes), saison 5 de TVmaze (16).
	if sources["wikidata"] != 46 || sources["tvmaze"] != 16 {
		t.Errorf("episode sources: %v", sources)
	}
	s1 := nodeByKey(t, plan, "wikidata:"+bbSeason1)
	if sa := attrs(t, s1.Attributes); s1.Role != model.NodeSeason || sa["number"] != 1.0 || jsonPath(sa, "title", "en") != "Season 1" || sa["release_year"] != 2008.0 {
		t.Errorf("season 1: %v", sa)
	}
	if r := relation(plan, series.Key, s1.Key); r == nil || jsonValue(t, r.Attributes, "order") != 1.0 {
		t.Errorf("contains_season: %+v", r)
	}
	pilot := nodeByKey(t, plan, "wikidata:"+bbPilot)
	pa := attrs(t, pilot.Attributes)
	if pilot.Parent != s1.Key || jsonPath(pa, "title", "fr") != "Chute libre" || jsonPath(pa, "title", "en") != "Pilot" || pa["number"] != nil ||
		pa["air_date"] != "2008-01-20" || pa["duration"] != 58.0 || pa["description"] != nil {
		t.Errorf("pilot: %v", pa)
	}
	if r := relation(plan, s1.Key, pilot.Key); r == nil || jsonValue(t, r.Attributes, "number") != 1.0 {
		t.Errorf("contains_episode: %+v", r)
	}
	s5 := nodeByKey(t, plan, "wikidata:"+bbSeason5)
	if eps := 0; true {
		for _, n := range plan.Nodes {
			if n.Parent == s5.Key && n.Role == model.NodeVolume {
				eps++
			}
		}
		if eps != 16 {
			t.Errorf("season 5 episodes (TVmaze): %d", eps)
		}
	}

	// Coffret de la saison 1 : ses 7 épisodes, par includes_episode.
	box := nodeByKey(t, plan, "bnf:cb435115984")
	included := 0
	for _, r := range plan.Relations {
		if r.From == box.Key && r.RelationTypeID == connectorstest.TypeID(t, "includes_episode") {
			included++
		}
	}
	if ba := attrs(t, box.Attributes); included != 7 || !slices.Equal(ba["formats"].([]any), []any{"dvd"}) || ba["disc_count"] != 3.0 ||
		jsonPath(ba, "title", "fr") != "Breaking bad — Intégrale de la saison 1" || relation(plan, series.Key, box.Key) == nil {
		t.Errorf("box set: %d episodes, %v", included, ba)
	}
	if r := relation(plan, series.Key, "wikidata:"+vinceGilligan); r == nil || !slices.Contains(jsonValue(t, r.Attributes, "roles").([]any), any("creator")) {
		t.Errorf("creator: %+v", r)
	}

	its, rts := connectorstest.Domain(t)
	for _, n := range plan.Nodes {
		i := slices.IndexFunc(its, func(it model.ItemType) bool { return it.ID == n.ItemTypeID })
		if err := validator.ValidateAttributes(its[i].AttributesSchema, n.Attributes); err != nil {
			t.Errorf("node %s invalid: %v", n.Key, err)
		}
	}
	for _, r := range plan.Relations {
		i := slices.IndexFunc(rts, func(rt model.RelationType) bool { return rt.ID == r.RelationTypeID })
		if err := validator.ValidateAttributes(rts[i].AttributesSchema, r.Attributes); err != nil {
			t.Errorf("relation %s → %s invalid: %v", r.From, r.To, err)
		}
	}
}

// A box set alone (barcode) finds its series by title; « Saison finale » is the last season.
func TestSeriesBoxSetAlone(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.SeriesConnector(connectorstest.NewCatalog(t))
	plan, err := conn.Preview(context.Background(), model.ExternalImportRequest{Editions: []string{bbFinalDVD}})
	if err != nil {
		t.Fatal(err)
	}
	box := nodeByKey(t, plan, "bnf:cb43745269n")
	if box.Parent != "wikidata:"+breakingBad {
		t.Fatalf("box set parent: %q", box.Parent)
	}
	included := 0
	for _, r := range plan.Relations {
		if r.From == box.Key && r.RelationTypeID == connectorstest.TypeID(t, "includes_episode") {
			included++
		}
	}
	if included != 16 {
		t.Errorf("final season episodes: %d", included)
	}
}

// A broadcaster is shared by the series it shows: found by its Wikidata
// identifier, else by its name, whatever the series.
func TestSeriesBroadcasterShared(t *testing.T) {
	for name, attributes := range map[string]string{
		"identifier": `{"name":"AMC (US)","external_ids":{"wikidata":"Q294660"}}`,
		"name":       `{"name":"amc"}`,
	} {
		t.Run(name, func(t *testing.T) {
			src := connectorstest.NewSources(t)
			cat := connectorstest.NewCatalog(t)
			id := uuid.New()
			cat.Items = []model.Item{{ID: id, ItemTypeID: connectorstest.TypeID(t, "Broadcaster"), Attributes: []byte(attributes)}}
			plan, err := src.SeriesConnector(cat).Preview(context.Background(), model.ExternalImportRequest{Work: breakingBad})
			if err != nil {
				t.Fatal(err)
			}
			b := nodeByKey(t, plan, "wikidata:"+amc)
			if b.ExistingItemID == nil || *b.ExistingItemID != id {
				t.Errorf("broadcaster: %+v", b)
			}
		})
	}
}

// The number of a season corrected in the preview is also its rank in the series.
func TestSeriesSeasonNumberCorrected(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.SeriesConnector(connectorstest.NewCatalog(t))
	seriesKey, seasonKey := "wikidata:"+breakingBad, "wikidata:"+bbSeason1
	file, ids, err := conn.Build(context.Background(), model.ExternalImportRequest{
		Work: breakingBad, Selected: []string{seriesKey, seasonKey},
		Overrides: map[string]json.RawMessage{seasonKey: json.RawMessage(`{"number":7}`)},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(file.Relations) != 1 || file.Relations[0].TargetItemID != ids[seasonKey] || jsonValue(t, file.Relations[0].Attributes, "order") != 7.0 {
		t.Errorf("relations: %+v", file.Relations)
	}
}

// Origine : relecture de la documentation de la 1.0. TVmaze ne fait que compléter Wikidata : sa panne faisait échouer
// tout l'aperçu (502). Il reste fait de Wikidata, et dit la source qui manque.
func TestSeriesPreviewWithoutTVmaze(t *testing.T) {
	req := model.ExternalImportRequest{Work: breakingBad, Editions: []string{bbS1DVD}}
	for name, down := range map[string]string{"whole source": "/tvmaze/", "episodes only": "/tvmaze/shows/169/episodes"} {
		t.Run(name, func(t *testing.T) {
			src := connectorstest.NewSources(t)
			src.TVDown.Store(down)
			conn := src.SeriesConnector(connectorstest.NewCatalog(t))
			plan, err := conn.Preview(context.Background(), req)
			if err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(plan.UnavailableSources, []string{"tvmaze"}) {
				t.Errorf("unavailable sources: %v", plan.UnavailableSources)
			}
			count := map[string]int{}
			for _, n := range plan.Nodes {
				count[n.Role]++
			}
			if count[model.NodeSeason] != 5 || count[model.NodeVolume] != 46 || count[model.NodeEdition] != 1 {
				t.Errorf("nodes by role: %v", count)
			}
		})
	}
}

func TestSeriesPreviewStopsWithItsRequest(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.SeriesConnector(connectorstest.NewCatalog(t))
	ctx, cancel := context.WithCancel(context.Background())
	src.OnTV = cancel // the request ends while TVmaze answers
	if _, err := conn.Preview(ctx, model.ExternalImportRequest{Work: breakingBad}); err == nil {
		t.Error("a plan cut short by the end of its request is returned as complete")
	}
}

// Un épisode de TVmaze choisi dans l'aperçu, puis la source en panne à l'import : 502, pas « clé inconnue ».
func TestSeriesImportWithoutTVmaze(t *testing.T) {
	src := connectorstest.NewSources(t)
	cat := connectorstest.NewCatalog(t)
	plan, err := src.SeriesConnector(cat).Preview(context.Background(), model.ExternalImportRequest{Work: breakingBad})
	if err != nil {
		t.Fatal(err)
	}
	if len(plan.UnavailableSources) != 0 {
		t.Errorf("unavailable sources: %v", plan.UnavailableSources)
	}
	i := slices.IndexFunc(plan.Nodes, func(n model.ExternalNode) bool { return strings.HasPrefix(n.Key, "tvmaze:") })
	src.TVDown.Store("/tvmaze/")
	// A new connector: the answers of the first one are cached.
	_, _, err = src.SeriesConnector(cat).Build(context.Background(), model.ExternalImportRequest{
		Work: breakingBad, Selected: []string{"wikidata:" + breakingBad, plan.Nodes[i].Key},
	})
	if !errors.Is(err, external.ErrUnavailable) {
		t.Errorf("import of a TVmaze episode: %v", err)
	}
	if _, _, err = src.SeriesConnector(cat).Build(context.Background(), model.ExternalImportRequest{
		Work: breakingBad, Selected: []string{"wikidata:" + breakingBad},
	}); err != nil {
		t.Errorf("import of the series alone: %v", err)
	}
}
