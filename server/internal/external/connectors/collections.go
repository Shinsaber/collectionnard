package connectors

import (
	"regexp"
	"strings"

	"github.com/shinsaber/colec/internal/external/bnf"
	"github.com/shinsaber/colec/internal/model"
)

// Publisher's collections (version 1.0, lot 8e): Folio, Pocket, Label 619…

// placeQualifier is what the BnF adds to tell two collections of the same name
// apart: « Collection Manga (Grenoble) », « Presses pocket (Paris) ».
var placeQualifier = regexp.MustCompile(`\s*\([^()]*\)\s*$`)

// addCollections links a book or a video release to the collections of the
// publisher its record names, with the number it has there.
//
// Only the links to a record (410 $0) count: the series statement (225) of a
// volume often holds the name of the series itself. A book or a release of its
// own (vol nil) joins its collection, numbered or not. A volume of a set joins
// it only with a number: linking the hundred volumes of a manga to an unnumbered
// label tells nothing. So does a manga in one volume, whose collection is a
// category (« Shonen manga »), told by its demographic. A number equal to the one
// of the volume counts the series, not the collection.
func (p *planner) addCollections(rec *bnf.Record, edition, item *node, setNumber string, vol *volume) {
	needsNumber := vol != nil || p.isManga(edition.parent)
	for _, f := range rec.Tagged("410") {
		ark := bnf.ARK(f.Get("0"))
		name := placeQualifier.ReplaceAllString(strings.TrimSpace(f.Get("t")), "")
		if ark == "" || name == "" || f.Get("0") == setNumber || p.isTitleOf(edition, name) {
			continue
		}
		var link map[string]any
		if n, ok := bnf.FirstNumber(f.Get("v")); ok && (vol == nil || !vol.ok || n != vol.number) {
			link = map[string]any{"order": n}
		}
		if link == nil && needsNumber {
			continue
		}
		c := p.add(&node{
			key: bnfKey(ark), role: model.NodeCollection, typeID: p.d.typeID(typePublisherCollection),
			attrs: map[string]any{
				"name":         name,
				"external_ids": map[string]any{"bnf_ark": ark},
				"sources":      p.sources("bnf"),
			},
			keys: bnfKeys(ark), parent: edition.key, sourceURL: bnf.RecordURL(ark),
		})
		if c.role != model.NodeCollection {
			continue // the record is already another item of the plan
		}
		c.selected = c.selected || item.selected
		p.link(relContainsPublication, c.key, item.key, link)
		if pub := p.onlyPublisher(edition); pub != "" {
			p.link(relPublishedBy, c.key, pub, map[string]any{"roles": []any{"publisher"}})
		}
	}
}

// isManga: the node is a work of the Manga type.
func (p *planner) isManga(key string) bool {
	manga, work := p.d.types[typeManga], p.byKey[key]
	return manga != nil && work != nil && work.typeID == manga.ID
}

// isTitleOf: name is the title of the edition, in one of its languages.
func (p *planner) isTitleOf(edition *node, name string) bool {
	titles, _ := edition.attrs["title"].(map[string]any)
	for _, t := range titles {
		if s, _ := t.(string); fold(s) == fold(name) {
			return true
		}
	}
	return false
}

// onlyPublisher returns the publisher of an edition, "" when it has none or
// several: the record does not tell whose collection it is.
func (p *planner) onlyPublisher(edition *node) string {
	typeID, found := p.d.relations[relPublishedBy], ""
	for _, r := range p.rels {
		roles, _ := r.attrs["roles"].([]any)
		if r.typeID != typeID || r.from != edition.key || !slicesContainsAny(roles, "publisher") {
			continue
		}
		if found != "" {
			return ""
		}
		found = r.to
	}
	return found
}
