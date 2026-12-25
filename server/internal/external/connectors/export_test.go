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
