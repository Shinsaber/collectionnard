package connectors

import (
	"github.com/shinsaber/colec/internal/external/bnf"
	"github.com/shinsaber/colec/internal/external/musicbrainz"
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
