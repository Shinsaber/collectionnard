// Package connectors holds the connectors to the external sources, one profile
// per kind of collection: BD / manga and novels (Wikidata + BnF, domain
// « books », docs/domaines/livres.md), music (MusicBrainz, domain « music »,
// docs/domaines/musique.md), films, series and games. They share the planner: the proposed items are matched against
// the catalogue (existing items keep their values, the source only fills the
// empty fields), then written through the catalogue import.
//
// A profile is the only place that knows its domain: it finds its item types
// and relation types by package id, then by technical name, and reports the
// missing ones instead of guessing.
package connectors

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external"
	"github.com/shinsaber/colec/internal/external/bnf"
	"github.com/shinsaber/colec/internal/external/musicbrainz"
	"github.com/shinsaber/colec/internal/external/tvmaze"
	"github.com/shinsaber/colec/internal/external/wikidata"
	"github.com/shinsaber/colec/internal/model"
)

// Catalog is the part of the store the connector reads.
type Catalog interface {
	ListItemTypes(ctx context.Context, pg model.Pagination) ([]model.ItemType, int, error)
	ListRelationTypes(ctx context.Context, pg model.Pagination, sourceTypeID, targetTypeID *uuid.UUID) ([]model.RelationType, int, error)
	FindItemsByAttribute(ctx context.Context, itemTypeID uuid.UUID, path, values []string, fold bool) ([]model.Item, error)
	ListRelationsBetween(ctx context.Context, ids []uuid.UUID) ([]model.ItemRelation, error)
	GetItem(ctx context.Context, id uuid.UUID) (*model.Item, error)
	ListItemRelations(ctx context.Context, itemID uuid.UUID, relationTypeID *uuid.UUID) ([]model.ItemRelation, error)
}

// profile: the kind of collection a connector imports. All share the planner
// (nodes, matching, import format).
type profile int

const (
	profileBDManga profile = iota // manga and comics: work → multi-volume edition → volumes
	profileNovels                 // novels: work → edition (the book, or a set of volumes)
	profileMusic                  // music (domain « music »): album → releases → tracks
	profileFilms                  // films (domain « video »): film → video releases (DVD, Blu-ray…)
	profileSeries                 // TV series (domain « tv »): series → seasons → episodes, broadcasters, box sets
	profileGames                  // video games (domain « games »): game → French releases, platforms and companies
)

type Connector struct {
	Catalog Catalog
	WD      *wikidata.Client
	BnF     *bnf.Client
	MB      *musicbrainz.Client
	TV      *tvmaze.Client
	Now     func() time.Time
	profile profile
}

// New returns the BD / Manga connector.
func New(cat Catalog, fetch *external.Client) *Connector {
	return &Connector{Catalog: cat, WD: wikidata.New(fetch), BnF: bnf.New(fetch), Now: time.Now}
}

// NewNovels returns the novels connector (same sources: Wikidata and the BnF).
func NewNovels(cat Catalog, fetch *external.Client) *Connector {
	c := New(cat, fetch)
	c.profile = profileNovels
	return c
}

// NewFilms returns the films connector (Wikidata for the film, BnF for its video releases).
func NewFilms(cat Catalog, fetch *external.Client) *Connector {
	c := New(cat, fetch)
	c.profile = profileFilms
	return c
}

// NewSeries returns the series connector (Wikidata, TVmaze for missing episodes, BnF for box sets).
func NewSeries(cat Catalog, fetch *external.Client) *Connector {
	c := New(cat, fetch)
	c.TV = tvmaze.New(fetch)
	c.profile = profileSeries
	return c
}

// NewGames returns the video games connector (Wikidata for the game, BnF for its French releases).
func NewGames(cat Catalog, fetch *external.Client) *Connector {
	c := New(cat, fetch)
	c.profile = profileGames
	return c
}

// NewMusic returns the music connector (source: MusicBrainz).
func NewMusic(cat Catalog, fetch *external.Client) *Connector {
	return &Connector{Catalog: cat, MB: musicbrainz.New(fetch), Now: time.Now, profile: profileMusic}
}

// Technical names of the types (server/internal/domains/packages).
const (
	// Package « common »: shared by every domain.
	typeUniverse  = "Universe"
	typeSaga      = "Saga"
	typePerson    = "Person"
	typePublisher = "Publisher"
	// typePublisherCollection: Folio, la Pléiade… (collections.go).
	typePublisherCollection = "PublisherCollection"

	relContainsWork        = "contains_work"
	relCredited            = "credited"
	relPublishedBy         = "published_by"
	relContainsPublication = "contains_publication"

	// Package « books » (docs/domaines/livres.md).
	typeManga   = "Manga"
	typeNovel   = "Novel"
	typeComic   = "Comic"
	typeEdition = "Edition"
	typeVolume  = "Volume"

	relPublishedAs    = "published_as"
	relContainsVolume = "contains_volume"

	// Package « music » (docs/domaines/musique.md).
	typeArtist  = "Artist"
	typeAlbum   = "Album"
	typeRelease = "Release"
	typeTrack   = "Track"
	typeLabel   = "Label"

	relPerformedBy   = "performed_by"
	relIssuedAs      = "issued_as"
	relContainsTrack = "contains_track"
	relReleasedBy    = "released_by"

	// Package « video » (docs/domaines/video.md).
	typeFilm         = "Film"
	typeVideoRelease = "VideoRelease"

	relReleasedAs = "released_as"

	// Package « tv ».
	typeSeries      = "Series"
	typeBroadcaster = "Broadcaster"
	typeSeason      = "Season"
	typeEpisode     = "Episode"

	relBroadcastOn     = "broadcast_on"
	relContainsSeason  = "contains_season"
	relContainsEpisode = "contains_episode"
	relIncludesEpisode = "includes_episode"

	// Package « games » (docs/domaines/jeux-video.md).
	typeGame        = "Game"
	typeGameRelease = "GameRelease"
	typePlatform    = "Platform"

	relGameReleasedAs = "game_released_as"
	relOnPlatform     = "on_platform"
	relExtendedBy     = "extended_by"
	relReworkedAs     = "reworked_as"
)

var (
	// Types required by each profile.
	itemTypeNames = map[profile][]string{
		profileBDManga: {typeManga, typeComic, typeUniverse, typeEdition, typeVolume, typePerson, typePublisher, typePublisherCollection},
		profileNovels:  {typeNovel, typeSaga, typeUniverse, typeEdition, typeVolume, typePerson, typePublisher, typePublisherCollection},
		profileMusic:   {typeAlbum, typeRelease, typeTrack, typeArtist, typeLabel},
		profileFilms:   {typeFilm, typeVideoRelease, typePerson, typePublisher, typePublisherCollection},
		profileSeries:  {typeSeries, typeBroadcaster, typeSeason, typeEpisode, typeVideoRelease, typePerson, typePublisher, typePublisherCollection},
		profileGames:   {typeGame, typeGameRelease, typePlatform, typePublisher, typePerson, typeSaga},
	}
	// optionalTypeNames: types read when the instance has them. A credited person may
	// already be an artist of the « music » package, and the other way round (matchPeople) ;
	// an edition found among comics may be the one of a novel, and the other way round (placement.go).
	optionalTypeNames = []string{typePerson, typeArtist, typeNovel, typeComic, typeManga}
	relationTypeNames = map[profile][]string{
		profileBDManga: {relContainsWork, relCredited, relPublishedAs, relPublishedBy, relContainsVolume, relContainsPublication},
		profileNovels:  {relContainsWork, relCredited, relPublishedAs, relPublishedBy, relContainsVolume, relContainsPublication},
		profileMusic:   {relPerformedBy, relIssuedAs, relContainsTrack, relReleasedBy},
		profileFilms:   {relReleasedAs, relCredited, relPublishedBy, relContainsPublication},
		profileSeries:  {relBroadcastOn, relContainsSeason, relContainsEpisode, relReleasedAs, relIncludesEpisode, relCredited, relPublishedBy, relContainsPublication},
		profileGames:   {relGameReleasedAs, relOnPlatform, relPublishedBy, relCredited, relContainsWork, relExtendedBy, relReworkedAs},
	}

	// packageIDs: fixed ids of the types in the domain packages. A type is found by this id
	// first (it may have been renamed on the instance), then by its technical name (type
	// created by hand, outside the package).
	packageIDs = map[string]uuid.UUID{
		typeUniverse:            uuid.MustParse("b0000000-0000-0000-0000-000000000010"),
		typeSaga:                uuid.MustParse("b0000000-0000-0000-0000-000000000011"),
		typeManga:               uuid.MustParse("b0000000-0000-0000-0000-000000000012"),
		typeComic:               uuid.MustParse("b0000000-0000-0000-0000-000000000013"),
		typeEdition:             uuid.MustParse("b0000000-0000-0000-0000-000000000014"),
		typeVolume:              uuid.MustParse("b0000000-0000-0000-0000-000000000015"),
		typePerson:              uuid.MustParse("b0000000-0000-0000-0000-000000000016"),
		typePublisher:           uuid.MustParse("b0000000-0000-0000-0000-000000000017"),
		typeNovel:               uuid.MustParse("b0000000-0000-0000-0000-000000000018"),
		typePublisherCollection: uuid.MustParse("b0000000-0000-0000-0000-000000000019"),
		relContainsPublication:  uuid.MustParse("c0000000-0000-0000-0000-000000000018"),
		relContainsWork:         uuid.MustParse("c0000000-0000-0000-0000-000000000011"),
		relPublishedAs:          uuid.MustParse("c0000000-0000-0000-0000-000000000013"),
		relContainsVolume:       uuid.MustParse("c0000000-0000-0000-0000-000000000015"),
		typeArtist:              uuid.MustParse("b0000000-0000-0000-0000-000000000020"),
		typeAlbum:               uuid.MustParse("b0000000-0000-0000-0000-000000000021"),
		typeRelease:             uuid.MustParse("b0000000-0000-0000-0000-000000000022"),
		typeTrack:               uuid.MustParse("b0000000-0000-0000-0000-000000000023"),
		typeLabel:               uuid.MustParse("b0000000-0000-0000-0000-000000000024"),
		relPerformedBy:          uuid.MustParse("c0000000-0000-0000-0000-000000000020"),
		relIssuedAs:             uuid.MustParse("c0000000-0000-0000-0000-000000000021"),
		relContainsTrack:        uuid.MustParse("c0000000-0000-0000-0000-000000000022"),
		relReleasedBy:           uuid.MustParse("c0000000-0000-0000-0000-000000000023"),
		typeFilm:                uuid.MustParse("b0000000-0000-0000-0000-000000000030"),
		typeVideoRelease:        uuid.MustParse("b0000000-0000-0000-0000-000000000005"),
		relReleasedAs:           uuid.MustParse("c0000000-0000-0000-0000-000000000004"),
		relCredited:             uuid.MustParse("c0000000-0000-0000-0000-000000000030"),
		relPublishedBy:          uuid.MustParse("c0000000-0000-0000-0000-000000000031"),
		typeSeries:              uuid.MustParse("b0000000-0000-0000-0000-000000000001"),
		typeBroadcaster:         uuid.MustParse("b0000000-0000-0000-0000-000000000002"),
		typeSeason:              uuid.MustParse("b0000000-0000-0000-0000-000000000003"),
		typeEpisode:             uuid.MustParse("b0000000-0000-0000-0000-000000000004"),
		relBroadcastOn:          uuid.MustParse("c0000000-0000-0000-0000-000000000001"),
		relContainsSeason:       uuid.MustParse("c0000000-0000-0000-0000-000000000002"),
		relContainsEpisode:      uuid.MustParse("c0000000-0000-0000-0000-000000000003"),
		relIncludesEpisode:      uuid.MustParse("c0000000-0000-0000-0000-000000000005"),
		typeGame:                uuid.MustParse("b0000000-0000-0000-0000-000000000040"),
		typeGameRelease:         uuid.MustParse("b0000000-0000-0000-0000-000000000041"),
		typePlatform:            uuid.MustParse("b0000000-0000-0000-0000-000000000042"),
		relGameReleasedAs:       uuid.MustParse("c0000000-0000-0000-0000-000000000040"),
		relOnPlatform:           uuid.MustParse("c0000000-0000-0000-0000-000000000041"),
		relExtendedBy:           uuid.MustParse("c0000000-0000-0000-0000-000000000042"),
		relReworkedAs:           uuid.MustParse("c0000000-0000-0000-0000-000000000043"),
	}
)

// Limits of one request.
const (
	maxEditions       = 10
	maxVolumes        = 1000
	maxWorkHits       = 20
	maxEditionHits    = 50
	maxISBNVolumeHits = 20
)

// UnavailableError and InputError are the errors shared by every connector.
type (
	UnavailableError = external.UnavailableError
	InputError       = external.InputError
)

// ID and Domain identify the connector (external.Connector).
func (c *Connector) ID() string {
	switch c.profile {
	case profileNovels:
		return "novels"
	case profileMusic:
		return "music"
	case profileFilms:
		return "films"
	case profileSeries:
		return "series"
	case profileGames:
		return "games"
	}
	return "bd-manga"
}

func (c *Connector) Domain() string {
	switch c.profile {
	case profileMusic:
		return "music"
	case profileFilms:
		return "video"
	case profileSeries:
		return "tv"
	case profileGames:
		return "games"
	}
	return "books"
}

// EditionsByWork: the novels connector lists the editions of a Wikidata work
// (BnF work record, bib.work2bib), the music connector the releases of an album, the films connector the
// video releases of a film (BnF work record).
func (c *Connector) EditionsByWork() bool { return c.profile != profileBDManga }

// EditionCode is the code editions are searched by: the ISBN of a book, the barcode of a release.
func (c *Connector) EditionCode() string {
	if c.profile == profileMusic || c.profile == profileFilms || c.profile == profileSeries || c.profile == profileGames {
		return "barcode"
	}
	return "isbn"
}

// domain holds the resolved types.
type domain struct {
	types     map[string]*model.ItemType // by technical name
	schemas   map[uuid.UUID]map[string]any
	relations map[string]uuid.UUID
}

func (c *Connector) domain(ctx context.Context) (*domain, error) {
	all := model.Pagination{Page: 1, PerPage: 1000}
	its, _, err := c.Catalog.ListItemTypes(ctx, all)
	if err != nil {
		return nil, err
	}
	rts, _, err := c.Catalog.ListRelationTypes(ctx, all, nil, nil)
	if err != nil {
		return nil, err
	}
	d := &domain{types: map[string]*model.ItemType{}, schemas: map[uuid.UUID]map[string]any{}, relations: map[string]uuid.UUID{}}
	typeByName, typeByID := map[string]*model.ItemType{}, map[uuid.UUID]*model.ItemType{}
	for i := range its {
		typeByName[its[i].Name] = &its[i]
		typeByID[its[i].ID] = &its[i]
		d.schemas[its[i].ID] = parseObject(its[i].AttributesSchema)
	}
	relByName, relByID := map[string]uuid.UUID{}, map[uuid.UUID]bool{}
	for _, rt := range rts {
		relByName[rt.Name] = rt.ID
		relByID[rt.ID] = true
	}
	var missing []string
	find := func(n string) *model.ItemType {
		if t := typeByID[packageIDs[n]]; t != nil {
			return t
		}
		return typeByName[n]
	}
	for _, n := range optionalTypeNames {
		if t := find(n); t != nil {
			d.types[n] = t
		}
	}
	for _, n := range itemTypeNames[c.profile] {
		t := find(n)
		if t == nil {
			missing = append(missing, n)
			continue
		}
		d.types[n] = t
	}
	for _, n := range relationTypeNames[c.profile] {
		if relByID[packageIDs[n]] {
			d.relations[n] = packageIDs[n]
		} else if id, ok := relByName[n]; ok {
			d.relations[n] = id
		} else {
			missing = append(missing, n)
		}
	}
	if len(missing) > 0 {
		return nil, &UnavailableError{Domain: c.Domain(), Missing: missing}
	}
	return d, nil
}

func (d *domain) typeID(name string) uuid.UUID { return d.types[name].ID }

// today is the retrieval date written in `sources` (attribution of the sources).
func (c *Connector) today() string {
	now := time.Now
	if c.Now != nil {
		now = c.Now
	}
	return now().Format(time.DateOnly)
}

// IsNotFound reports whether err means an unknown external entity.
func IsNotFound(err error) bool { return errors.Is(err, external.ErrNotFound) }

func notFound(format string, args ...any) error {
	return fmt.Errorf("%w: "+format, append([]any{external.ErrNotFound}, args...)...)
}
