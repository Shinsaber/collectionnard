package connectors_test

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external"
	"github.com/shinsaber/colec/internal/external/connectors/connectorstest"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/validator"
)

// Réponses réelles enregistrées le 2026-10-17 (testdata/game_*, wikidata_*_games*.json).
const (
	mk8Deluxe   = "Q28321447"
	mk8         = "Q13427106"
	nintendo    = "Q8093"
	switchQID   = "Q19610114"
	mk8Switch   = "ark:/12148/cb453824912" // notice complète : « 1 cartouche (Nintendo Switch) »
	mk8Brief    = "ark:/12148/cb488158895" // notice brève : EAN, « 1 cartouche informatique », sans plateforme
	mk8WiiU     = "ark:/12148/cb43877942t" // « 1 disque optique numérique (Wii U) », EAN sans son zéro initial
	mk8WiiUCode = "045496333133"
)

func TestGamesSearch(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.GamesConnector(connectorstest.NewCatalog(t))
	if conn.ID() != "games" || conn.Domain() != "games" || conn.EditionCode() != "barcode" || !conn.EditionsByWork() {
		t.Errorf("id %s, domain %s", conn.ID(), conn.Domain())
	}
	ctx := context.Background()
	hits, err := conn.SearchWorks(ctx, "Mario Kart 8 Deluxe")
	if err != nil || len(hits) != 2 || hits[0].ID != mk8Deluxe || hits[0].ItemTypeID != connectorstest.TypeID(t, "Game") ||
		hits[0].StartYear == nil || *hits[0].StartYear != 2017 {
		t.Fatalf("works: %v %+v", err, hits)
	}

	// Éditions du jeu : titrées comme lui (pas le Mario Kart 8 de la Wii U), livres écartés.
	eds, err := conn.SearchEditions(ctx, model.ExternalEditionQuery{Work: mk8Deluxe})
	if err != nil {
		t.Fatal(err)
	}
	formats := map[string]string{}
	for _, h := range eds {
		formats[h.ID] = h.Format
	}
	if formats[mk8Switch] != "Cartouche · Nintendo Switch" || formats[mk8Brief] != "Cartouche" || formats[mk8WiiU] != "" {
		t.Errorf("editions: %v", formats)
	}

	byEAN, err := conn.SearchEditions(ctx, model.ExternalEditionQuery{Barcode: mk8WiiUCode})
	if err != nil || len(byEAN) != 1 || byEAN[0].ID != mk8WiiU || byEAN[0].Barcode != mk8WiiUCode || byEAN[0].Format != "Disque · Wii U" {
		t.Errorf("by EAN (zero restored): %v %+v", err, byEAN)
	}
	var input external.InputError
	if _, err := conn.SearchEditions(ctx, model.ExternalEditionQuery{ISBN: "9782723433358"}); !errors.As(err, &input) {
		t.Errorf("ISBN: %v", err)
	}
}

func TestGamesPreview(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.GamesConnector(connectorstest.NewCatalog(t))
	plan, err := conn.Preview(context.Background(), model.ExternalImportRequest{Work: mk8Deluxe, Editions: []string{mk8Switch, mk8Brief}})
	if err != nil {
		t.Fatal(err)
	}
	game := nodeByKey(t, plan, "wikidata:"+mk8Deluxe)
	a := attrs(t, game.Attributes)
	if jsonPath(a, "title", "fr") != "Mario Kart 8 Deluxe" || a["release_year"] != 2017.0 || a["pegi"] != "3" {
		t.Errorf("game: %v", a)
	}
	if m, _ := a["game_modes"].([]any); !slices.Contains(m, any("single_player")) || !slices.Contains(m, any("multiplayer")) {
		t.Errorf("modes: %v", a["game_modes"])
	}

	// La plateforme est rattachée à son constructeur ; le jeu y est.
	sw := nodeByKey(t, plan, "wikidata:"+switchQID)
	if attrs(t, sw.Attributes)["name"] != "Nintendo Switch" || relation(plan, game.Key, sw.Key) == nil {
		t.Errorf("platform: %+v", sw)
	}
	if r := relation(plan, sw.Key, "wikidata:"+nintendo); r == nil || !slices.Equal(jsonValue(t, r.Attributes, "roles").([]any), []any{"manufacturer"}) {
		t.Errorf("manufacturer: %+v", r)
	}
	if r := relation(plan, game.Key, "wikidata:"+nintendo); r == nil || !slices.Contains(jsonValue(t, r.Attributes, "roles").([]any), any("publisher")) {
		t.Errorf("publisher of the game: %+v", r)
	}

	// Origine : relecture de la documentation de la 1.0 (la notice BnF d'une société, P268, était perdue).
	if ark := jsonPath(attrs(t, nodeByKey(t, plan, "wikidata:"+nintendo).Attributes), "external_ids", "bnf_ark"); ark != "ark:/12148/cb13980292t" {
		t.Errorf("BnF record of the company: %v", ark)
	}

	// Cartouche Switch : plateforme lue dans la notice ; « Nintendo co. » = le Nintendo de Wikidata.
	cart := nodeByKey(t, plan, "bnf:cb453824912")
	ca := attrs(t, cart.Attributes)
	if ca["format"] != "cartridge" || ca["release_year"] != 2017.0 || relation(plan, cart.Key, sw.Key) == nil {
		t.Errorf("cartridge: %v", ca)
	}
	if relation(plan, cart.Key, "wikidata:"+nintendo) == nil {
		t.Error("BnF company not merged with the Wikidata one")
	}
	for _, n := range plan.Nodes {
		if n.Key == "publisher:nintendo co." {
			t.Error("duplicate company « Nintendo co. »")
		}
	}
	// Notice brève sans plateforme : celle, unique, du jeu ; son EAN.
	brief := nodeByKey(t, plan, "bnf:cb488158895")
	if ba := attrs(t, brief.Attributes); !sameList(ba["barcode"], "045496420246") || relation(plan, brief.Key, sw.Key) == nil {
		t.Errorf("brief record: %v", ba)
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

// A release chosen alone finds its game (Wikidata, same title) and its platform.
func TestGamesReleaseAlone(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.GamesConnector(connectorstest.NewCatalog(t))
	plan, err := conn.Preview(context.Background(), model.ExternalImportRequest{Editions: []string{mk8WiiU}})
	if err != nil {
		t.Fatal(err)
	}
	disc := nodeByKey(t, plan, "bnf:cb43877942t")
	if disc.Parent != "wikidata:"+mk8 || !sameList(attrs(t, disc.Attributes)["barcode"], mk8WiiUCode) || attrs(t, disc.Attributes)["format"] != "optical_disc" {
		t.Errorf("disc: %+v", disc)
	}
	if relation(plan, disc.Key, "wikidata:Q56942") == nil {
		t.Error("Wii U platform of the disc missing")
	}
}

// Réponses réelles de Wikidata enregistrées le 2026-12-23 (testdata/wikidata_entities_games_relatives.json).
const (
	phantomLiberty = "Q113826614"
	cyberpunk      = "Q3182559"
	tlouRemastered = "Q19057897"
	tlou           = "Q1986744"
	tlouSeries     = "Q28062624"
	santaolalla    = "Q312434"
	santaolallaMB  = "3abc3eb1-7318-41d2-a52b-cbe14a14d8a0"
)

// Une extension est un jeu, relié à celui qu'elle complète ; un remaster, à l'original et à la série.
func TestGamesRelatives(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.GamesConnector(connectorstest.NewCatalog(t))
	ctx := context.Background()

	plan, err := conn.Preview(ctx, model.ExternalImportRequest{Work: phantomLiberty})
	if err != nil {
		t.Fatal(err)
	}
	dlc := nodeByKey(t, plan, "wikidata:"+phantomLiberty)
	if attrs(t, dlc.Attributes)["kind"] != "expansion" {
		t.Errorf("expansion: %s", dlc.Attributes)
	}
	r := relation(plan, "wikidata:"+cyberpunk, dlc.Key)
	if r == nil || r.RelationTypeID != connectorstest.TypeID(t, "extended_by") {
		t.Errorf("game it extends: %+v", r)
	}

	plan, err = conn.Preview(ctx, model.ExternalImportRequest{Work: tlouRemastered})
	if err != nil {
		t.Fatal(err)
	}
	game := "wikidata:" + tlouRemastered
	if r = relation(plan, "wikidata:"+tlou, game); r == nil || r.RelationTypeID != connectorstest.TypeID(t, "reworked_as") {
		t.Errorf("original game: %+v", r)
	}
	if n := nodeByKey(t, plan, "wikidata:"+tlouSeries); n.ItemTypeID != connectorstest.TypeID(t, "Saga") || relation(plan, n.Key, game) == nil {
		t.Errorf("series: %+v", n)
	}
	if r = relation(plan, game, "wikidata:"+santaolalla); r == nil || !slices.Equal(jsonValue(t, r.Attributes, "roles").([]any), []any{"composer"}) {
		t.Errorf("composer: %+v", r)
	}
}

// Un compositeur déjà présent comme artiste d'un album est le même item : ni doublon, ni changement
// de type, et ses champs propres à une personne ne débordent pas sur l'artiste.
func TestPersonFoundAsArtist(t *testing.T) {
	src := connectorstest.NewSources(t)
	artist := connectorstest.TypeID(t, "Artist")
	for name, ids := range map[string]string{
		"par QID":  `{"wikidata":"` + santaolalla + `"}`,
		"par MBID": `{"musicbrainz":"` + santaolallaMB + `"}`,
	} {
		t.Run(name, func(t *testing.T) {
			cat := connectorstest.NewCatalog(t)
			cat.Items = []model.Item{{ID: uuid.New(), ItemTypeID: artist, Attributes: []byte(`{"name":"Gustavo Santaolalla","external_ids":` + ids + `}`)}}
			plan, err := src.GamesConnector(cat).Preview(context.Background(), model.ExternalImportRequest{Work: tlouRemastered})
			if err != nil {
				t.Fatal(err)
			}
			n := nodeByKey(t, plan, "wikidata:"+santaolalla)
			a := attrs(t, n.Attributes)
			if n.ExistingItemID == nil || *n.ExistingItemID != cat.Items[0].ID || n.ItemTypeID != artist ||
				a["name"] != "Gustavo Santaolalla" || a["last_name"] != nil || a["birth_date"] != nil {
				t.Errorf("composer: %+v %v", n, a)
			}
			if jsonPath(a, "external_ids", "wikidata") != santaolalla || jsonPath(a, "external_ids", "musicbrainz") != santaolallaMB {
				t.Errorf("identifiers completed: %v", a["external_ids"])
			}
			its, _ := connectorstest.Domain(t)
			i := slices.IndexFunc(its, func(it model.ItemType) bool { return it.ID == artist })
			if err := validator.ValidateAttributes(its[i].AttributesSchema, n.Attributes); err != nil {
				t.Errorf("invalid artist: %v", err)
			}
		})
	}
}
