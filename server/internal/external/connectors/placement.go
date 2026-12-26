package connectors

import (
	"context"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external/bnf"
	"github.com/shinsaber/colec/internal/external/wikidata"
	"github.com/shinsaber/colec/internal/model"
)

// The BnF lists the series of a universe together, without telling which ones are
// stories of their own: each edition of the BD / Manga and novels connectors chooses
// its work (version 1.0, lot 8d). Another story is another work; the same story published
// again is another edition.

// placedWorks: the works an edition can be placed in, the default one first. A
// profile without them places every edition in the selected work.
var placedWorks = map[profile][]string{
	profileBDManga: {typeComic, typeManga, typeNovel},
	profileNovels:  {typeNovel, typeComic, typeManga},
}

// workRoles: UNIMARC relator codes of the creators of a comic work, read when the
// work itself comes from a BnF record.
var workRoles = map[string]string{"070": "author", "440": "artist", "690": "writer"}

// editionWords tell an edition, not a story: « Dragon Ball perfect edition » is Dragon Ball.
var editionWords = wordSet(`edition editions perfect deluxe double originale original integrale integral collector
	ultimate luxe grand grande format poche couleur couleurs color full nouvelle collection coffret prestige
	anniversaire une un le la les l d de du des the aventure aventures`)

func wordSet(s string) map[string]bool {
	out := map[string]bool{}
	for _, w := range strings.Fields(s) {
		out[w] = true
	}
	return out
}

// sameWork tells whether a title of the BnF names the work of these titles, the
// words of an edition aside.
func sameWork(title string, work map[string]any) bool {
	words := storyWords(title)
	for _, v := range work {
		if s, _ := v.(string); s != "" && storyWords(s) == words {
			return true
		}
	}
	return false
}

// storyWords: the words of a title without those of an edition; the whole title when nothing is left.
func storyWords(title string) string {
	all := fold(title)
	var kept []string
	for _, w := range strings.Fields(all) {
		if !editionWords[w] {
			kept = append(kept, w)
		}
	}
	if len(kept) == 0 {
		return all
	}
	return strings.Join(kept, " ")
}

func (p *planner) isPlacedWork(id uuid.UUID) bool {
	for _, name := range placedWorks[p.c.profile] {
		if t := p.d.types[name]; t != nil && t.ID == id {
			return true
		}
	}
	return false
}

// checkPlacements refuses a choice for an edition that is not in the selection, or one without its title.
func (c *Connector) checkPlacements(req model.ExternalImportRequest) error {
	if len(req.Placements) == 0 && req.Universe == nil {
		return nil
	}
	if placedWorks[c.profile] == nil {
		return InputError("this connector does not place editions in works")
	}
	keys := map[string]bool{}
	for _, ark := range req.Editions {
		keys[bnfKey(ark)] = true
	}
	for k, pl := range req.Placements {
		if !keys[k] {
			return InputError("placement of an edition that is not selected: " + k)
		}
		if pl.ItemID == nil && (pl.ItemTypeID == nil) != (strings.TrimSpace(pl.Title) == "") {
			return InputError("a new work needs a title and a type: " + k)
		}
	}
	return nil
}

// placeEdition returns the key of the work of an edition: the one chosen in the
// request, else the one it already has in the catalogue, else the selected work
// when the record agrees (belongs), else a work of its own.
func (p *planner) placeEdition(ctx context.Context, set *bnf.Record, ark, selected string) (string, error) {
	title := strings.TrimSpace(set.Get("200", "a"))
	if p.c.profile == profileNovels {
		title = novelTitle(set)
	}
	if pl, ok := p.req.Placements[bnfKey(ark)]; ok {
		switch {
		case pl.ItemID != nil:
			return p.existingWork(ctx, *pl.ItemID)
		case pl.ItemTypeID != nil:
			if !p.isPlacedWork(*pl.ItemTypeID) {
				return "", InputError("not a type of work: " + pl.ItemTypeID.String())
			}
			return p.newWork(set, ark, *pl.ItemTypeID, strings.TrimSpace(pl.Title)), nil
		}
		return selected, nil
	}
	editions, err := p.c.Catalog.FindItemsByAttribute(ctx, p.d.typeID(typeEdition), []string{"external_ids", "bnf_ark"}, []string{ark}, false)
	if err != nil {
		return "", err
	}
	if len(editions) > 0 {
		id, err := p.sourceOf(ctx, editions[0].ID, relPublishedAs, p.isPlacedWork)
		if err != nil {
			return "", err
		}
		if id != uuid.Nil {
			return p.existingWork(ctx, id)
		}
	}
	work := p.byKey[selected]
	if work != nil {
		if title == "" || p.belongs(set, title, work) {
			return selected, nil
		}
		return p.newWork(set, ark, work.typeID, title), nil
	}
	if title == "" {
		return "", nil
	}
	typeName := placedWorks[p.c.profile][0]
	if _, asian := map[string]bool{"jpn": true, "kor": true, "chi": true}[set.Get("101", "c")]; asian && typeName == typeComic {
		typeName = typeManga
	}
	return p.newWork(set, ark, p.d.typeID(typeName), title), nil
}

// belongs tells whether the record of an edition is one of the selected work: by its
// title for a comic, by what the BnF knows of a book for a novel.
func (p *planner) belongs(rec *bnf.Record, title string, work *node) bool {
	titles := map[string]any{"original": work.attrs["original_title"]}
	if m, ok := work.attrs["title"].(map[string]any); ok {
		for k, v := range m {
			titles[k] = v
		}
	}
	if p.c.profile != profileNovels {
		return sameWork(title, titles)
	}
	ark := []string{"external_ids", "bnf_ark"}
	var authors []string
	for _, r := range p.rels {
		if person := p.byKey[r.to]; r.from == work.key && person != nil && person.role == model.NodePerson {
			if a := stringAt(person.attrs, ark); a != "" {
				authors = append(authors, a)
			}
		}
	}
	return sameNovel(rec, stringAt(work.attrs, ark), authors, titles)
}

// sameNovel tells whether a book is an edition of the novel of this BnF work record,
// these authors and these titles. The title comes last: a translation has another
// one, and the BnF finds « Métro Paris 2033 » (P. Bordage) under « Métro 2033 »
// (D. Gloukhovski). In doubt, the choice of the reader stands.
func sameNovel(rec *bnf.Record, workARK string, authors []string, titles map[string]any) bool {
	works := authorities(rec, []string{"500"}, "")
	if workARK != "" && len(works) > 0 {
		return slices.Contains(works, workARK)
	}
	names := authorities(rec, []string{"700", "701"}, "070")
	if len(authors) > 0 && len(names) > 0 && !slices.ContainsFunc(names, func(a string) bool { return slices.Contains(authors, a) }) {
		return false
	}
	own := novelTitle(rec)
	for _, t := range append(rec.All("454", "t"), own, rec.Get("500", "a")) {
		if t != "" && sameWork(t, titles) {
			return true
		}
	}
	known, _ := titles[recordLanguage(rec)].(string)
	if known == "" || own == "" {
		return true // a language the source does not title
	}
	a, b := " "+fold(known)+" ", " "+fold(own)+" "
	return strings.Contains(a, b) || strings.Contains(b, a)
}

// authorities lists the ARK the fields of a record link to ($3), those of a relator code only when given.
func authorities(rec *bnf.Record, tags []string, code string) []string {
	var out []string
	for _, tag := range tags {
		for _, f := range rec.Tagged(tag) {
			if a := bnf.ARK(f.Get("3")); a != "" && (code == "" || f.Get("4") == code) {
				out = append(out, a)
			}
		}
	}
	return out
}

// sourceOf returns the source of the first relation of a type towards an item, uuid.Nil when none.
func (p *planner) sourceOf(ctx context.Context, item uuid.UUID, relation string, accepts func(uuid.UUID) bool) (uuid.UUID, error) {
	typeID := p.d.relations[relation]
	rels, err := p.c.Catalog.ListItemRelations(ctx, item, &typeID)
	if err != nil {
		return uuid.Nil, err
	}
	for _, r := range rels {
		if r.TargetItemID == item && r.SourceItem != nil && accepts(r.SourceItem.ItemTypeID) {
			return r.SourceItemID, nil
		}
	}
	return uuid.Nil, nil
}

// existingNode adds an item of the catalogue as it is.
func (p *planner) existingNode(ctx context.Context, id uuid.UUID, role string, accepts func(uuid.UUID) bool) (string, error) {
	item, err := p.c.Catalog.GetItem(ctx, id)
	if err != nil {
		return "", err
	}
	if !accepts(item.ItemTypeID) {
		return "", InputError("not the type expected here: " + id.String())
	}
	n := p.add(&node{key: "item:" + id.String(), role: role, typeID: item.ItemTypeID, attrs: map[string]any{}, selected: true})
	n.existing = item
	return n.key, nil
}

func (p *planner) existingWork(ctx context.Context, id uuid.UUID) (string, error) {
	return p.existingNode(ctx, id, model.NodeWork, p.isPlacedWork)
}

// newWork adds a work described by the record of its edition, with its creators.
// Two editions of the same title share it.
func (p *planner) newWork(set *bnf.Record, ark string, typeID uuid.UUID, title string) string {
	lang := recordLanguage(set)
	attrs := map[string]any{"title": map[string]any{lang: title}, "sources": p.sources("bnf")}
	if len(set.All("101", "c")) == 0 && set.Get("101", "a") != "" {
		attrs["original_language"] = lang // not a translation
	}
	keys := []matchKey{{path: []string{"title", lang}, value: title, fold: true}}
	roles := workRoles
	if t := p.d.types[typeNovel]; t != nil && typeID == t.ID {
		roles = map[string]string{"070": "author"}
		// The BnF names the work: the same novel, whatever the title of the translation.
		if works := authorities(set, []string{"500"}, ""); len(works) == 1 {
			attrs["external_ids"] = map[string]any{"bnf_ark": works[0]}
			keys = append(bnfKeys(works[0]), keys...)
		}
	} else if y, _ := bnf.Years(set.Get("100", "a")); y > 0 {
		// Not for a novel: its year is the first publication, the record only dates the edition.
		attrs["start_year"] = y
	}
	work := p.add(&node{
		key: "work:" + typeID.String() + ":" + fold(title), role: model.NodeWork, typeID: typeID, attrs: attrs,
		keys: keys, selected: true, sourceURL: bnf.RecordURL(ark),
	})
	p.addContributors(set, work, roles)
	return work.key
}

// placeUniverse gathers the works in a universe: the one chosen in the request,
// else the one a source or the catalogue tells, else a new one as soon as the
// import holds several works.
func (p *planner) placeUniverse(ctx context.Context) error {
	var works []*node
	key := ""
	isUniverse := func(id uuid.UUID) bool { return id == p.d.typeID(typeUniverse) }
	for _, n := range p.nodes {
		if n.role == model.NodeWork {
			works = append(works, n)
		}
		// The cycle of a novel has the same role, but only holds that novel.
		if key == "" && n.role == model.NodeUniverse && isUniverse(n.typeID) {
			key = n.key
		}
	}
	if len(works) == 0 {
		return nil
	}
	if u := p.req.Universe; u != nil {
		p.drop(key)
		title := strings.TrimSpace(u.Title)
		switch {
		case u.ItemID != nil:
			var err error
			if key, err = p.existingNode(ctx, *u.ItemID, model.NodeUniverse, isUniverse); err != nil {
				return err
			}
		case title != "":
			key = p.newUniverse(map[string]any{textLangs[0]: title})
		default:
			return nil
		}
	} else if key == "" {
		// Two nodes may be the same item: the selected work, and the one an edition already has.
		var items []uuid.UUID
		distinct := 0
		for _, w := range works {
			item, err := p.inCatalog(ctx, w)
			if err != nil {
				return err
			}
			if item == nil {
				distinct++
			} else if !slices.Contains(items, item.ID) {
				items = append(items, item.ID)
			}
		}
		if distinct+len(items) < 2 {
			return nil
		}
		for _, itemID := range items {
			id, err := p.sourceOf(ctx, itemID, relContainsWork, isUniverse)
			if err != nil {
				return err
			}
			if id != uuid.Nil {
				if key, err = p.existingNode(ctx, id, model.NodeUniverse, isUniverse); err != nil {
					return err
				}
				break
			}
		}
		if key == "" {
			titles, _ := works[0].attrs["title"].(map[string]any)
			if works[0].existing != nil {
				titles, _ = parseObject(works[0].existing.Attributes)["title"].(map[string]any)
			}
			if len(titles) == 0 {
				return nil
			}
			key = p.newUniverse(titles)
		}
	}
	p.byKey[key].parent = works[0].key
	for _, w := range works {
		p.link(relContainsWork, key, w.key, nil)
	}
	return nil
}

func (p *planner) newUniverse(titles map[string]any) string {
	var keys []matchKey
	name := ""
	for _, lang := range textLangs {
		if s, _ := titles[lang].(string); s != "" {
			keys = append(keys, matchKey{path: []string{"title", lang}, value: s, fold: true})
			if name == "" {
				name = s
			}
		}
	}
	return p.add(&node{
		key: "universe:" + fold(name), role: model.NodeUniverse, typeID: p.d.typeID(typeUniverse),
		attrs: map[string]any{"title": titles}, keys: keys, selected: true,
	}).key
}

// inCatalog returns the item a node will be matched with, nil when it is new.
func (p *planner) inCatalog(ctx context.Context, n *node) (*model.Item, error) {
	if n.existing != nil {
		return n.existing, nil
	}
	for _, k := range n.keys {
		items, err := p.c.Catalog.FindItemsByAttribute(ctx, n.typeID, k.path, []string{k.value}, k.fold)
		if err != nil {
			return nil, err
		}
		if len(items) > 0 {
			return &items[0], nil
		}
	}
	return nil, nil
}

// drop removes a node and its relations.
func (p *planner) drop(key string) {
	if p.byKey[key] == nil {
		return
	}
	delete(p.byKey, key)
	nodes, rels := p.nodes[:0], p.rels[:0]
	for _, n := range p.nodes {
		if n.key != key {
			nodes = append(nodes, n)
		}
	}
	for _, r := range p.rels {
		if r.from != key && r.to != key {
			rels = append(rels, r)
		}
	}
	p.nodes, p.rels = nodes, rels
}

// describedAsComic: Wikidata files some comics (« Freaks' Squeele Funérailles ») as a
// mere series of books; only their description tells what they are.
func describedAsComic(e *wikidata.Entity) (typeName string, ok bool) {
	if !e.HasID(pInstanceOf, map[string]bool{qBookSeries: true}) {
		return "", false
	}
	for _, lang := range textLangs {
		words := " " + fold(strings.NewReplacer(".", " ", ",", " ", "(", " ", ")", " ").Replace(e.Descriptions[lang])) + " "
		for _, w := range []string{" manga ", " mangas "} {
			if strings.Contains(words, w) {
				return typeManga, true
			}
		}
		for _, w := range []string{" bd ", " bande dessinee ", " bandes dessinees ", " comic ", " comics "} {
			if strings.Contains(words, w) {
				return typeComic, true
			}
		}
	}
	return "", false
}
