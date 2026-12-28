package connectors_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external"
	"github.com/shinsaber/colec/internal/external/connectors"
	"github.com/shinsaber/colec/internal/external/connectors/connectorstest"
	"github.com/shinsaber/colec/internal/model"
)

// Saisons et épisodes d'une série (décisions du 2026-12-27) : ce que Wikidata range en « partie » d'une série, ce que
// TVmaze y ajoute, ce que le catalogue contient déjà. De petites séries fabriquées, une par cas.

const (
	classSeries       = "Q5398426"
	classSeason       = "Q3464665"
	classAnimeSeason  = "Q100269041"
	classEpisode      = "Q21191270"
	classAnimeEpisode = "Q102364578"
	classFilm         = "Q506240"
	show              = "Q1000"
)

// wdPart is a statement P527: an entity and its rank (P1545, "" without).
type wdPart struct{ id, rank string }

// wdThing is an entity of the fake Wikidata.
type wdThing struct {
	class, title, date, imdb string
	total                    int // P1113
	parts                    []wdPart
}

func (e wdThing) json(id string) map[string]any {
	statement := func(kind string, value any) map[string]any {
		return map[string]any{"rank": "normal", "mainsnak": map[string]any{"datavalue": map[string]any{"type": kind, "value": value}}}
	}
	claims := map[string][]any{}
	if e.class != "" {
		claims["P31"] = []any{statement("wikibase-entityid", map[string]any{"id": e.class})}
	}
	if e.date != "" {
		claims["P577"] = []any{statement("time", map[string]any{"time": "+" + e.date + "T00:00:00Z", "precision": 11})}
	}
	if e.imdb != "" {
		claims["P345"] = []any{statement("string", e.imdb)}
	}
	if e.total > 0 {
		claims["P1113"] = []any{statement("quantity", map[string]any{"amount": "+" + strconv.Itoa(e.total), "unit": "1"})}
	}
	for _, p := range e.parts {
		st := statement("wikibase-entityid", map[string]any{"id": p.id})
		if p.rank != "" {
			st["qualifiers"] = map[string]any{"P1545": []any{map[string]any{"datavalue": map[string]any{"type": "string", "value": p.rank}}}}
		}
		claims["P527"] = append(claims["P527"], st)
	}
	return map[string]any{"id": id, "labels": map[string]any{"en": map[string]any{"language": "en", "value": e.title}}, "claims": claims}
}

// tvEpisode is an episode of the fake TVmaze.
type tvEpisode struct {
	season, number int
	title, date    string
}

// seriesConnector reads a fake Wikidata and a fake TVmaze (an empty list: the show is unknown there).
func seriesConnector(t *testing.T, cat connectors.Catalog, wd map[string]wdThing, tv []tvEpisode) *connectors.Connector {
	t.Helper()
	answer := func(w http.ResponseWriter, v any) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(v)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/w/api.php":
			out := map[string]any{}
			for _, id := range strings.Split(r.URL.Query().Get("ids"), "|") {
				if e, ok := wd[id]; ok {
					out[id] = e.json(id)
				}
			}
			answer(w, map[string]any{"entities": out})
		case len(tv) == 0:
			http.NotFound(w, r)
		case r.URL.Path == "/lookup/shows":
			answer(w, map[string]any{"id": 7, "status": "Ended"})
		case r.URL.Path == "/shows/7/seasons":
			var out []any
			for i, e := range tv {
				if i == 0 || tv[i-1].season != e.season {
					out = append(out, map[string]any{"id": 100 + e.season, "number": e.season, "premiereDate": e.date})
				}
			}
			answer(w, out)
		case r.URL.Path == "/shows/7/episodes":
			var out []any
			for _, e := range tv {
				out = append(out, map[string]any{"id": 1000*e.season + e.number, "season": e.season, "number": e.number,
					"name": e.title, "airdate": e.date, "type": "regular"})
			}
			answer(w, out)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	c := connectors.NewSeries(cat, external.NewClient("collectionnard-test"))
	c.WD.BaseURL, c.BnF.BaseURL, c.TV.BaseURL = srv.URL+"/w/api.php", srv.URL+"/bnf", srv.URL
	c.Now = func() time.Time { return connectorstest.Today }
	return c
}

func previewSeries(t *testing.T, c *connectors.Connector) *model.ExternalPlan {
	t.Helper()
	plan, err := c.Preview(context.Background(), model.ExternalImportRequest{Work: show})
	if err != nil {
		t.Fatal(err)
	}
	return plan
}

// grid lists the episodes of a plan as « season × number title », « ? » when it is not selected, sorted.
func grid(t *testing.T, plan *model.ExternalPlan) []string {
	t.Helper()
	seasons := map[string]string{}
	var out []string
	for _, r := range plan.Relations {
		if r.RelationTypeID == connectorstest.TypeID(t, "contains_season") {
			seasons[r.To] = fmt.Sprint(jsonValue(t, r.Attributes, "order"))
		}
	}
	for _, r := range plan.Relations {
		if r.RelationTypeID != connectorstest.TypeID(t, "contains_episode") {
			continue
		}
		n := nodeByKey(t, plan, r.To)
		line := fmt.Sprintf("%sx%v %v", seasons[r.From], jsonValue(t, r.Attributes, "number"), jsonPath(attrs(t, n.Attributes), "title", "en"))
		if !n.Selected {
			line += " ? " + n.Note
		}
		out = append(out, line)
	}
	slices.Sort(out)
	return out
}

func checkGrid(t *testing.T, plan *model.ExternalPlan, want ...string) {
	t.Helper()
	if got := grid(t, plan); !slices.Equal(got, want) {
		t.Errorf("episodes:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

// Une « partie » n'est une saison que si Wikidata le dit : un épisode devenait une saison, un film aussi.
func TestSeriesParts(t *testing.T) {
	episodes := map[string]wdThing{
		"Q11": {class: classEpisode, title: "One", date: "2020-01-01"},
		"Q12": {class: classAnimeEpisode, title: "Two", date: "2020-01-08"},
		"Q13": {class: classEpisode, title: "Three", date: "2020-01-15"},
		"Q14": {class: classFilm, title: "The film"},
		"Q15": {title: "Something"},
	}
	for name, c := range map[string]struct {
		parts  []wdPart
		season *wdThing
		tv     []tvEpisode
		want   []string
	}{
		"no season: all in season 1": {
			parts: []wdPart{{"Q11", "1"}, {"Q14", ""}, {"Q12", "2"}, {"Q15", ""}, {"Q13", "3"}},
			want:  []string{"1x1 One", "1x2 Two", "1x3 Three"},
		},
		"a season: the others in season 0": {
			parts:  []wdPart{{"Q20", "1"}, {"Q11", "1"}, {"Q12", ""}, {"Q13", "9"}},
			season: &wdThing{class: classAnimeSeason, title: "S", total: 1, parts: []wdPart{{"Q11", "1"}}},
			want:   []string{"0x1 Two", "0x2 Three", "1x1 One"},
		},
		"the seasons of TVmaze count": {
			parts: []wdPart{{"Q11", "1"}, {"Q12", "2"}, {"Q13", "3"}},
			tv:    []tvEpisode{{1, 1, "One", "2020-01-01"}, {2, 1, "Zwei", "2020-01-08"}, {2, 2, "Other", "2021-01-01"}},
			want:  []string{"0x1 Three", "1x1 One", "2x1 Two", "2x2 Other"},
		},
		"not the episode of the only season of TVmaze": {
			parts: []wdPart{{"Q13", ""}},
			tv:    []tvEpisode{{1, 1, "Pilot", "2019-01-01"}, {1, 2, "Next", "2019-01-08"}},
			want:  []string{"0x1 Three", "1x1 Pilot", "1x2 Next"},
		},
	} {
		t.Run(name, func(t *testing.T) {
			wd := map[string]wdThing{show: {class: classSeries, title: "Show", imdb: "tt1", parts: c.parts}}
			for id, e := range episodes {
				wd[id] = e
			}
			if c.season != nil {
				wd["Q20"] = *c.season
			}
			plan := previewSeries(t, seriesConnector(t, connectorstest.NewCatalog(t), wd, c.tv))
			checkGrid(t, plan, c.want...)
			for _, n := range plan.Nodes {
				if a := attrs(t, n.Attributes); n.Role == model.NodeSeason && a["number"] == 0.0 && jsonPath(a, "title", "fr") != "Saison 0" {
					t.Errorf("season 0: %v", a)
				}
			}
		})
	}
}

// TVmaze ajoute les épisodes qui manquent à une saison, sauf à une saison dont Wikidata a tous les épisodes.
func TestSeriesPartialSeason(t *testing.T) {
	tv := []tvEpisode{{1, 1, "One", "2020-01-01"}, {1, 2, "Two", "2020-01-08"}, {1, 3, "Three", "2020-01-15"}}
	for name, c := range map[string]struct {
		total    int
		episodes []wdThing // numbered from 1
		want     []string
	}{
		"total not reached": {3, []wdThing{{title: "Un", date: "2020-01-02"}}, []string{"1x1 Un", "1x2 Two", "1x3 Three"}},
		"total unknown":     {0, []wdThing{{title: "Un", date: "2020-01-01"}, {title: "Two"}}, []string{"1x1 Un", "1x2 Two", "1x3 Three"}},
		"total reached":     {2, []wdThing{{title: "Un"}, {title: "Deux"}}, []string{"1x1 Un", "1x2 Deux"}},
		"already there under another number": {
			0, []wdThing{{title: "One"}, {title: "Three"}}, []string{"1x1 One", "1x2 Three"}},
		"another numbering": {
			0, []wdThing{{title: "Zero", date: "2019-12-01"}}, []string{"1x1 Zero", "1x2 Two ? numbering", "1x3 Three ? numbering"}},
	} {
		t.Run(name, func(t *testing.T) {
			season := wdThing{class: classSeason, title: "S", total: c.total}
			wd := map[string]wdThing{show: {class: classSeries, title: "Show", imdb: "tt1", parts: []wdPart{{"Q20", "1"}}}}
			for i, e := range c.episodes {
				id := "Q1" + strconv.Itoa(i+1)
				e.class = classEpisode
				wd[id] = e
				season.parts = append(season.parts, wdPart{id, strconv.Itoa(i + 1)})
			}
			wd["Q20"] = season
			checkGrid(t, previewSeries(t, seriesConnector(t, connectorstest.NewCatalog(t), wd, tv)), c.want...)
		})
	}
}

// Une saison et un épisode venus de TVmaze, puis décrits par Wikidata, étaient créés une seconde fois.
func TestSeriesFoundByNumber(t *testing.T) {
	cat := connectorstest.NewCatalog(t)
	add := func(typeName, attributes string) uuid.UUID {
		id := uuid.New()
		cat.Items = append(cat.Items, model.Item{ID: id, ItemTypeID: connectorstest.TypeID(t, typeName), Attributes: json.RawMessage(attributes)})
		return id
	}
	link := func(typeName string, from, to uuid.UUID, attributes string) {
		cat.Relations = append(cat.Relations, model.ItemRelation{ID: uuid.New(), RelationTypeID: connectorstest.TypeID(t, typeName),
			SourceItemID: from, TargetItemID: to, Attributes: json.RawMessage(attributes)})
	}
	series := add("Series", `{"title":{"en":"Show"},"external_ids":{"wikidata":"`+show+`"}}`)
	season := add("Season", `{"title":{"en":"Season 1"},"number":1,"external_ids":{"tvmaze":"101"}}`)
	link("contains_season", series, season, `{"order":1}`)
	items := map[string]uuid.UUID{}
	for number, a := range map[string]string{
		`"number":1`:                `{"title":{"en":"One"},"air_date":"2020-01-01","external_ids":{"tvmaze":"1001"}}`,
		`"number":2`:                `{"title":{"en":"Two"}}`,
		`"number":3`:                `{"title":{"en":"Three"},"air_date":"2020-01-15"}`,
		`"number":4,"number_end":5`: `{"title":{"en":"Finale"},"air_date":"2020-01-22"}`,
	} {
		items[number] = add("Episode", a)
		link("contains_episode", season, items[number], "{"+number+"}")
	}
	wd := map[string]wdThing{
		show:  {class: classSeries, title: "Show", parts: []wdPart{{"Q20", "1"}}},
		"Q20": {class: classSeason, title: "S", parts: []wdPart{{"Q11", "1"}, {"Q12", "2"}, {"Q13", "3"}, {"Q15", "5"}, {"Q16", "6"}}},
		"Q11": {class: classEpisode, title: "Un", date: "2020-01-02"}, // the next day: the same broadcast
		"Q12": {class: classEpisode, title: "TWO"},
		"Q13": {class: classEpisode, title: "Another", date: "2020-03-01"},
		"Q15": {class: classEpisode, title: "Finale, part 2", date: "2020-01-22"},
		"Q16": {class: classEpisode, title: "Six", date: "2020-02-01"},
	}
	plan := previewSeries(t, seriesConnector(t, cat, wd, nil))
	for key, want := range map[string]uuid.UUID{"Q20": season, "Q11": items[`"number":1`], "Q12": items[`"number":2`]} {
		n := nodeByKey(t, plan, "wikidata:"+key)
		if n.ExistingItemID == nil || *n.ExistingItemID != want || n.Status != model.NodeUpdate || !n.Selected {
			t.Errorf("%s: %+v, want the item of the catalogue", key, n)
		}
		if a := attrs(t, n.Attributes); jsonPath(a, "external_ids", "wikidata") != key {
			t.Errorf("%s: its identifier is not added: %v", key, a)
		}
	}
	if a := attrs(t, nodeByKey(t, plan, "wikidata:Q11").Attributes); jsonPath(a, "title", "en") != "One" || jsonPath(a, "external_ids", "tvmaze") != "1001" {
		t.Errorf("the values of the catalogue are kept: %v", a)
	}
	// Le numéro est pris par un autre épisode, ou par un épisode double : à vérifier par le lecteur.
	for _, key := range []string{"Q13", "Q15"} {
		if n := nodeByKey(t, plan, "wikidata:"+key); n.ExistingItemID != nil || n.Selected || n.Note != model.NoteNumbering {
			t.Errorf("%s: %+v, want a new episode left out", key, n)
		}
	}
	if n := nodeByKey(t, plan, "wikidata:Q16"); n.Status != model.NodeNew || !n.Selected || n.Note != "" {
		t.Errorf("a number that is free: %+v", n)
	}
}

// Une « Saison 1 » faite pour des épisodes sans saison n'a pas d'identifiant : réimporter la série la retrouve.
func TestSeriesImportedAgain(t *testing.T) {
	cat := connectorstest.NewCatalog(t)
	wd := map[string]wdThing{
		show:  {class: classSeries, title: "Show", parts: []wdPart{{"Q11", "1"}, {"Q12", "2"}}},
		"Q11": {class: classEpisode, title: "One"},
		"Q12": {class: classEpisode, title: "Two"},
	}
	conn := seriesConnector(t, cat, wd, nil)
	var keys []string
	for _, n := range previewSeries(t, conn).Nodes {
		keys = append(keys, n.Key)
	}
	file, _, err := conn.Build(context.Background(), model.ExternalImportRequest{Work: show, Selected: keys})
	if err != nil {
		t.Fatal(err)
	}
	for _, it := range file.Items {
		cat.Items = append(cat.Items, model.Item{ID: it.ID, ItemTypeID: it.ItemTypeID, Attributes: it.Attributes})
	}
	for _, r := range file.Relations {
		cat.Relations = append(cat.Relations, model.ItemRelation{ID: r.ID, RelationTypeID: r.RelationTypeID,
			SourceItemID: r.SourceItemID, TargetItemID: r.TargetItemID, Attributes: r.Attributes})
	}
	again := previewSeries(t, conn)
	if len(again.Nodes) != 4 {
		t.Errorf("nodes: %+v", again.Nodes)
	}
	for _, n := range again.Nodes {
		if n.Status != model.NodeUnchanged {
			t.Errorf("%s: %s, want unchanged", n.Key, n.Status)
		}
	}
	for _, r := range again.Relations {
		if r.ExistingID == nil {
			t.Errorf("relation %s → %s is created again", r.From, r.To)
		}
	}
}
