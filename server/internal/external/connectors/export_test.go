package connectors

import (
	"context"

	"github.com/shinsaber/colec/internal/external/bnf"
	"github.com/shinsaber/colec/internal/external/musicbrainz"
	"github.com/shinsaber/colec/internal/model"
)

// Functions tested on inputs the recorded answers do not have.
var (
	MediumFormat = mediumFormat
	VinylSize    = vinylSize
	Packaging    = packaging
)

// ReleaseAttrs exposes the attributes read from a MusicBrainz release.
func ReleaseAttrs(r *musicbrainz.Release) map[string]any {
	return (&planner{today: "2026-12-23"}).releaseAttrs(r)
}

// VideoMedia exposes what parseVideo reads of the media of a record.
func VideoMedia(r *bnf.Record) (formats []any, discs int, label string) {
	v := parseVideo(r)
	return v.formats(), v.discs, v.label()
}

// VideoAspectRatio exposes the aspect ratio parseVideo reads of a record.
func VideoAspectRatio(r *bnf.Record) string { return parseVideo(r).aspectRatio }

// TextLanguages exposes the languages of the text of a record.
func TextLanguages(r *bnf.Record) []any { return textLanguages(r) }

// PlanVolumes plans the volumes these records give to an edition, the set of that number.
func PlanVolumes(ctx context.Context, c *Connector, records []bnf.Record, set string) (*model.ExternalPlan, error) {
	p, err := c.newPlanner(ctx)
	if err != nil {
		return nil, err
	}
	edition := p.add(&node{key: "set", role: model.NodeEdition, typeID: p.d.typeID(typeEdition), attrs: map[string]any{}, selected: true})
	p.addVolumes(records, set, "fr", edition)
	if err := p.matchItems(ctx); err != nil {
		return nil, err
	}
	return p.public(), nil
}

// SameWork exposes sameWork to the tests.
func SameWork(title string, work map[string]any) bool { return sameWork(title, work) }

// PlanCollections plans the publisher's collections a record gives to a book of its
// own (volume 0) or to a volume of the set of that number, whose edition is
// titled title and is one of a work of that type.
func PlanCollections(ctx context.Context, c *Connector, rec *bnf.Record, workType, title, set string, volumeNumber int, publishers ...string) (*model.ExternalPlan, error) {
	p, err := c.newPlanner(ctx)
	if err != nil {
		return nil, err
	}
	p.add(&node{key: "work", role: model.NodeWork, typeID: p.d.typeID(workType), attrs: map[string]any{}})
	edition := p.add(&node{key: "edition", role: model.NodeEdition, typeID: p.d.typeID(typeEdition), parent: "work",
		attrs: map[string]any{"title": map[string]any{"fr": title}}, selected: true})
	for _, name := range publishers {
		p.link(relPublishedBy, edition.key, publisherKey(name), map[string]any{"roles": []any{"publisher"}})
	}
	item := p.add(&node{key: "item", role: model.NodeVolume, typeID: p.d.typeID(typeVolume), parent: edition.key, attrs: map[string]any{}, selected: true})
	var vol *volume
	if volumeNumber > 0 {
		vol = &volume{rec: *rec, number: volumeNumber, ok: true}
	}
	p.addCollections(rec, edition, item, set, vol)
	return p.public(), nil
}

// PlanVideoRelease plans the release a video record describes.
func PlanVideoRelease(ctx context.Context, c *Connector, rec *bnf.Record) (*model.ExternalPlan, error) {
	p, err := c.newPlanner(ctx)
	if err != nil {
		return nil, err
	}
	p.addVideoReleaseNode(rec, rec.ARK, rec.Get("200", "a"), "")
	return p.public(), nil
}

// SameNovel exposes sameNovel to the tests, for a novel of one author.
func SameNovel(rec *bnf.Record, workARK, author string, titles map[string]any) bool {
	return sameNovel(rec, workARK, []string{author}, titles)
}
