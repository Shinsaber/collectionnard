package connectors_test

import (
	"bytes"
	"context"
	"encoding/json"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/shinsaber/colec/internal/external/connectors/connectorstest"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/validator"
)

// Réponses réelles enregistrées le 2026-10-17 (testdata/novel_*, wikidata_*_novels.json).
const (
	etranger    = "Q163297"
	miserables  = "Q180736"
	folio2013   = "ark:/12148/cb436623939"
	outsider    = "ark:/12148/cb35215528k" // traduction anglaise : traducteur et préfacier
	pocketSet   = "ark:/12148/cb45767941c" // Les Misérables, Pocket 2019, 3 volumes
	ocVolume    = "ark:/12148/cb330461815" // volume des « Œuvres complètes » de Victor Hugo
	cycleAbsurd = "Q3008298"
)

func TestNovelsSearchWorks(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.NovelsConnector(connectorstest.NewCatalog(t))
	if conn.ID() != "novels" || conn.Domain() != "books" {
		t.Errorf("id %s, domain %s", conn.ID(), conn.Domain())
	}
	hits, err := conn.SearchWorks(context.Background(), "L'Étranger Camus")
	if err != nil {
		t.Fatal(err)
	}
	if len(hits) != 1 || hits[0].WikidataID != etranger || hits[0].ItemTypeID != connectorstest.TypeID(t, "Novel") {
		t.Fatalf("hits: %+v", hits)
	}
	if hits[0].StartYear == nil || *hits[0].StartYear != 1942 {
		t.Errorf("start year (publication): %v", hits[0].StartYear)
	}
}

func TestNovelsSearchEditionsByWork(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.NovelsConnector(connectorstest.NewCatalog(t))
	hits, err := conn.SearchEditions(context.Background(), model.ExternalEditionQuery{Work: etranger})
	if err != nil {
		t.Fatal(err)
	}
	// 5 notices : 3 éditions, la compilation allemande (titre en 423$t), une notice quasi vide écartée.
	if len(hits) != 4 {
		t.Fatalf("hits: %+v", hits)
	}
	// Éditions françaises d'abord ; les traductions gardent leur langue (pas de « fr » par défaut).
	first := hits[0]
	if first.BnfArk != folio2013 || !slices.Equal(first.Languages, []any{"fr"}) || first.ISBN != "9782070453177" ||
		first.Collection != "Collection Folio" || !slices.Equal(first.Publishers, []string{"Gallimard"}) {
		t.Errorf("Folio: %+v", first)
	}
	langs := []string{}
	titles := map[string]string{}
	for _, h := range hits[1:] {
		lang := h.Languages[0].(string)
		langs = append(langs, lang)
		titles[lang] = h.Title
	}
	// Yon nèg apa : la traduction en créole haïtien, publiée avec le texte français (lot 8c).
	if i := slices.Index(langs, "ht"); i < 0 || !slices.Equal(hits[1+i].Languages, []any{"ht", "fr"}) {
		t.Errorf("bilingual edition: %+v", hits)
	}
	slices.Sort(langs)
	if !slices.Equal(langs, []string{"de", "en", "ht"}) || titles["de"] != "Der Fremde" {
		t.Errorf("translations: %v %v", langs, titles)
	}
}

func TestNovelsSearchEditionsSets(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.NovelsConnector(connectorstest.NewCatalog(t))
	hits, err := conn.SearchEditions(context.Background(), model.ExternalEditionQuery{Work: miserables})
	if err != nil {
		t.Fatal(err)
	}
	arks := map[string]model.ExternalEditionHit{}
	for _, h := range hits {
		arks[h.BnfArk] = h
	}
	// Le volume Pocket représente son ensemble (titre identique) ; celui des Œuvres complètes reste une édition.
	if _, ok := arks[pocketSet]; !ok {
		t.Errorf("Pocket set missing: %+v", hits)
	}
	if _, ok := arks[ocVolume]; !ok || len(hits) != 2 {
		t.Errorf("collected works volume must stay a single edition: %+v", hits)
	}
}

func TestNovelsPreview(t *testing.T) {
	src := connectorstest.NewSources(t)
	cat := connectorstest.NewCatalog(t)
	conn := src.NovelsConnector(cat)
	plan, err := conn.Preview(context.Background(), model.ExternalImportRequest{
		Work: etranger, Editions: []string{folio2013, outsider},
	})
	if err != nil {
		t.Fatal(err)
	}
	nodes := map[string]model.ExternalNode{}
	for _, n := range plan.Nodes {
		nodes[n.Key] = n
	}
	work := nodes["wikidata:"+etranger]
	if work.ItemTypeID != connectorstest.TypeID(t, "Novel") {
		t.Fatalf("work: %+v", work)
	}
	for k, want := range map[string]any{"form": "novel", "original_language": "fr", "release_year": float64(1942)} {
		if got := jsonValue(t, work.Attributes, k); got != want {
			t.Errorf("work %s = %v, want %v", k, got, want)
		}
	}
	if s := nodes["wikidata:"+cycleAbsurd]; s.ItemTypeID != connectorstest.TypeID(t, "Saga") {
		t.Errorf("cycle → Saga: %+v", s)
	}
	folio := nodes["bnf:cb436623939"]
	for k, want := range map[string]any{"volume_count": float64(1), "isbn": nil, "retail_price": nil} {
		if got := jsonValue(t, folio.Attributes, k); got != want {
			t.Errorf("Folio %s = %v, want %v", k, got, want)
		}
	}
	// Le livre lui-même est le seul tome de son édition, sans numéro.
	book := nodes["bnf:cb436623939#volume"]
	if book.Role != model.NodeVolume || book.Parent != "bnf:cb436623939" || !book.Selected {
		t.Errorf("only volume: %+v", book)
	}
	if got := jsonValue(t, book.Attributes, "isbn"); !sameList(got, "9782070453177") {
		t.Errorf("volume isbn = %v", got)
	}
	for k, want := range map[string]any{"retail_price": 8.7, "release_year": float64(2013), "number": nil} {
		if got := jsonValue(t, book.Attributes, k); got != want {
			t.Errorf("volume %s = %v, want %v", k, got, want)
		}
	}
	its, _ := connectorstest.Domain(t)
	for _, n := range plan.Nodes {
		i := slices.IndexFunc(its, func(it model.ItemType) bool { return it.ID == n.ItemTypeID })
		if err := validator.ValidateAttributes(its[i].AttributesSchema, n.Attributes); err != nil {
			t.Errorf("node %s invalid: %v", n.Key, err)
		}
	}
	if got := jsonValue(t, folio.Attributes, "languages"); !sameList(got, "fr") {
		t.Errorf("Folio languages = %v", got)
	}
	if !sameList(jsonValue(t, nodes["bnf:cb35215528k"].Attributes, "languages"), "en") {
		t.Errorf("translation language: %s", nodes["bnf:cb35215528k"].Attributes)
	}

	// Relations : cycle (ordre 1), auteur, traducteur et préfacier de la traduction.
	credited := connectorstest.TypeID(t, "credited")
	containsWork := connectorstest.TypeID(t, "contains_work")
	roles := map[string]string{}
	order := ""
	for _, r := range plan.Relations {
		switch r.RelationTypeID {
		case credited:
			roles[r.From+" → "+r.To] = string(r.Attributes)
		case containsWork:
			if r.From == "wikidata:"+cycleAbsurd {
				order = string(r.Attributes)
			}
		}
	}
	if order != `{"order":1}` {
		t.Errorf("cycle order: %s", order)
	}
	for link, want := range map[string]string{
		"wikidata:" + etranger + " → wikidata:Q34670": `{"roles":["author"]}`,
		"bnf:cb35215528k → bnf:cb14505573c":           `{"roles":["translator"]}`,
		"bnf:cb35215528k → bnf:cb11897525z":           `{"roles":["preface"]}`,
	} {
		if roles[link] != want {
			t.Errorf("%s: %q, want %q (all: %v)", link, roles[link], want, roles)
		}
	}

	// Import : chaque nœud a son type, le roman est un Novel.
	sel := make([]string, 0, len(plan.Nodes))
	for _, n := range plan.Nodes {
		sel = append(sel, n.Key)
	}
	exp, ids, err := conn.Build(context.Background(), model.ExternalImportRequest{
		Work: etranger, Editions: []string{folio2013, outsider}, Selected: sel,
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(exp.Items) != len(plan.Nodes) || len(ids) != len(plan.Nodes) {
		t.Errorf("build: %d items, %d ids for %d nodes", len(exp.Items), len(ids), len(plan.Nodes))
	}
}

func TestNovelsPreviewMultiVolume(t *testing.T) {
	src := connectorstest.NewSources(t)
	conn := src.NovelsConnector(connectorstest.NewCatalog(t))
	plan, err := conn.Preview(context.Background(), model.ExternalImportRequest{Editions: []string{pocketSet}})
	if err != nil {
		t.Fatal(err)
	}
	var edition model.ExternalNode
	var numbers []float64
	for _, n := range plan.Nodes {
		switch n.Role {
		case model.NodeEdition:
			edition = n
		case model.NodeVolume:
			numbers = append(numbers, jsonValue(t, n.Attributes, "number").(float64))
			if jsonValue(t, n.Attributes, "isbn") == nil {
				t.Errorf("volume without ISBN: %s", n.Attributes)
			}
		}
	}
	slices.Sort(numbers)
	if !slices.Equal(numbers, []float64{1, 2, 3}) || jsonValue(t, edition.Attributes, "volume_count") != float64(3) {
		t.Errorf("edition %s, volumes %v", edition.Attributes, numbers)
	}
	// L'ISBN est porté par les tomes, pas par l'ensemble.
	if jsonValue(t, edition.Attributes, "isbn") != nil {
		t.Errorf("set with an ISBN: %s", edition.Attributes)
	}
}

// Audit Q-046: a boxed or collector version, added unchecked, is not one more volume of the edition.
func TestNovelsVolumeCountIgnoresVariants(t *testing.T) {
	recorded := string(connectorstest.Recorded(t, "novel_mis_volumes.xml"))
	last := recorded[strings.LastIndex(recorded, "<srw:record>") : strings.LastIndex(recorded, "</srw:record>")+len("</srw:record>")]
	collector := strings.NewReplacer("cb45840019s", "cb45840020x", `<mxc:datafield tag="200"`,
		`<mxc:datafield tag="205" ind1=" " ind2=" "><mxc:subfield code="a">Éd. collector</mxc:subfield></mxc:datafield><mxc:datafield tag="200"`).Replace(last)
	src := connectorstest.NewSources(t)
	src.BnF = func(query string) []byte {
		if query != `bib.ens2bib all "45767941"` {
			return nil
		}
		return []byte(strings.Replace(recorded, last, last+collector, 1))
	}
	plan, err := src.NovelsConnector(connectorstest.NewCatalog(t)).Preview(context.Background(), model.ExternalImportRequest{Editions: []string{pocketSet}})
	if err != nil {
		t.Fatal(err)
	}
	if n := nodeByKey(t, plan, "bnf:cb45840020x"); n.Selected || n.Note != model.NoteVariant {
		t.Errorf("collector: %+v", n)
	}
	if got := jsonValue(t, nodeByKey(t, plan, "bnf:cb45767941c").Attributes, "volume_count"); got != float64(3) {
		t.Errorf("volume_count = %v, want 3", got)
	}
}

// Audit Q-053: the ISBN of a volume finds the set it belongs to, with its number in it.
func TestNovelsSearchEditionsByISBNOfASet(t *testing.T) {
	src := connectorstest.NewSources(t)
	src.BnF = func(query string) []byte {
		switch {
		case strings.HasPrefix(query, "bib.fuzzyIsbn"):
			return connectorstest.Recorded(t, "novel_mis_volumes.xml")
		case query == `bib.recordid any "45767941"`:
			return connectorstest.Recorded(t, "novel_mis_set.xml")
		}
		return nil
	}
	hits, err := src.NovelsConnector(connectorstest.NewCatalog(t)).SearchEditions(context.Background(), model.ExternalEditionQuery{ISBN: "9782266296007"})
	if err != nil {
		t.Fatal(err)
	}
	if len(hits) != 1 || hits[0].BnfArk != pocketSet || hits[0].MatchedVolume == nil || hits[0].MatchedVolume.Number == nil || *hits[0].MatchedVolume.Number != 2 {
		t.Errorf("hits: %+v", hits)
	}
}

// jsonValue reads one top-level attribute of a node.
func jsonValue(t *testing.T, raw json.RawMessage, key string) any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	return m[key]
}

// The maintainer's report of 2026-12-30: Wikidata ranks a prequel 0 in its cycle, contains_work counts from 1, and the
// refused relation blocked the whole import of the novel. Without a rank it accepts, the novel stays in its cycle.
func TestNovelsPrequelOrder(t *testing.T) {
	_, rts := connectorstest.Domain(t)
	for rank, want := range map[string]string{"0": "{}", "0.5": "{}", "2": `{"order":2}`} {
		src := connectorstest.NewSources(t)
		src.Entity = func(id string, entity []byte) []byte {
			if id != etranger {
				return entity
			}
			changed := regexp.MustCompile(`("property":\s*"P1545"[^}]*"value":\s*)"1"`).ReplaceAll(entity, []byte(`${1}"`+rank+`"`))
			if bytes.Equal(changed, entity) {
				t.Fatal("no rank (P1545) in the recorded entity")
			}
			return changed
		}
		plan, err := src.NovelsConnector(connectorstest.NewCatalog(t)).Preview(context.Background(), model.ExternalImportRequest{Work: etranger})
		if err != nil {
			t.Fatal(err)
		}
		r := relation(plan, "wikidata:"+cycleAbsurd, "wikidata:"+etranger)
		if r == nil || string(r.Attributes) != want {
			t.Errorf("rank %s: %+v, want %s", rank, r, want)
		}
		for _, r := range plan.Relations {
			i := slices.IndexFunc(rts, func(rt model.RelationType) bool { return rt.ID == r.RelationTypeID })
			if err := validator.ValidateAttributes(rts[i].AttributesSchema, r.Attributes); err != nil {
				t.Errorf("rank %s: relation %s → %s refused: %v", rank, r.From, r.To, err)
			}
		}
	}
}
