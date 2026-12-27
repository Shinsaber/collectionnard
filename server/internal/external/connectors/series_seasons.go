package connectors

import (
	"context"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/external/tvmaze"
	"github.com/shinsaber/colec/internal/external/wikidata"
	"github.com/shinsaber/colec/internal/model"
)

// Seasons and episodes of a series (docs/domaines/series.md, « Import »): the parts
// Wikidata gives it, completed by TVmaze, then found in the catalogue by their number.

// Classes of the parts (P527) of a series, labels checked on Wikidata on 2026-12-27.
// Films, people or related series are parts too: they are left out.
var (
	seasonClasses = map[string]bool{
		"Q3464665":   true, // season of a television series
		"Q100269041": true, // of an anime
		"Q61704031":  true, // of a web series
	}
	episodeClasses = map[string]bool{
		"Q21191270":  true, // episode of a television series
		"Q102364578": true, // of an anime
		"Q106845592": true, // of an anime, based on a manga
		"Q116048824": true, // of an animated series
	}
)

const (
	maxSeriesSeasons = 60
	maxSeriesParts   = 600
)

// ── Reading Wikidata ────────────────────────────────────────────────

// part is an entity a series or a season is made of, with its rank (P1545), -1 without.
type part struct {
	id   string
	rank int
}

// number is the rank of a part, else its place in the list.
func (s part) number(place int) int {
	if s.rank >= 0 {
		return s.rank
	}
	return place + 1
}

func partsOf(e *wikidata.Entity) []part {
	var out []part
	for _, st := range e.Claims[pHasParts] {
		if st.Value.ID == "" || slices.ContainsFunc(out, func(s part) bool { return s.id == st.Value.ID }) {
			continue
		}
		s := part{st.Value.ID, -1}
		if q := st.Qualifiers[pSeriesOrdinal]; len(q) > 0 {
			if n, err := strconv.Atoi(q[0].Text); err == nil && n >= 0 {
				s.rank = n
			}
		}
		out = append(out, s)
	}
	return out
}

func partIDs(parts []part) []string {
	ids := make([]string, len(parts))
	for i, s := range parts {
		ids[i] = s.id
	}
	return ids
}

// seriesParts are the seasons of a series and the episodes it lists without a season.
type seriesParts struct {
	seasons, episodes []part
	entities          map[string]*wikidata.Entity
}

// readParts sorts the parts of a series: only what Wikidata calls a season is one.
func (p *planner) readParts(ctx context.Context, e *wikidata.Entity) (*seriesParts, error) {
	parts := partsOf(e)
	parts = parts[:min(len(parts), maxSeriesParts)]
	entities, err := p.c.WD.Entities(ctx, partIDs(parts), fetchLangs, true)
	if err != nil {
		return nil, err
	}
	out := &seriesParts{entities: entities}
	inSeason := map[string]bool{}
	for _, s := range parts {
		if se := entities[s.id]; se != nil && se.HasID(pInstanceOf, seasonClasses) && len(out.seasons) < maxSeriesSeasons {
			out.seasons = append(out.seasons, s)
			for _, ep := range partsOf(se) {
				inSeason[ep.id] = true
			}
		}
	}
	for _, s := range parts {
		if ep := entities[s.id]; ep != nil && ep.HasID(pInstanceOf, episodeClasses) && !inSeason[s.id] {
			out.episodes = append(out.episodes, s)
		}
	}
	return out, nil
}

// ── Placing the episodes ────────────────────────────────────────────

// seasonGrid is what is known of the seasons of a series while its episodes are placed.
type seasonGrid struct {
	p       *planner
	series  *node
	seasons map[int]*gridSeason
	tv      *tvShow // nil: TVmaze was not needed, or does not answer
}

type gridSeason struct {
	key      string
	episodes map[int]map[string]any // by number: the attributes of what Wikidata lists
	complete bool                   // Wikidata lists as many episodes as it announces (P1113)
}

// addWikidataSeasons adds the seasons Wikidata describes, with their episodes.
func (g *seasonGrid) addWikidataSeasons(parts *seriesParts, linked map[string]*wikidata.Entity) {
	p := g.p
	for i, s := range parts.seasons {
		se, number := parts.entities[s.id], s.number(i)
		attrs := map[string]any{
			"title":        seasonTitle(number),
			"number":       number,
			"external_ids": map[string]any{"wikidata": se.ID},
			"sources":      p.sources("wikidata"),
		}
		if y, ok := se.Year(pStart, pPublication); ok {
			attrs["release_year"] = y
		}
		total, _ := se.Quantity(pEpisodeCount, "1")
		if total > 0 {
			attrs["episode_count"] = total
		}
		season := g.add(number, wikidataKey(se.ID), wikidata.EntityURL(se.ID), wikidataKeys(se), attrs)
		episodes := partsOf(se)
		season.complete = total > 0 && len(episodes) >= total
		for j, s := range episodes {
			if ep := linked[s.id]; ep != nil {
				g.addWikidataEpisode(season, s.number(j), ep)
			}
		}
	}
}

// addLooseEpisodes places the episodes Wikidata gives to the series without a season
// (decision of the maintainer of 2026-12-27): in the season TVmaze has them in, else in
// season 1 when the series has no real season, else in season 0.
func (g *seasonGrid) addLooseEpisodes(parts *seriesParts) {
	hasSeasons := len(g.seasons) > 0 || g.tv.seasonCount() > 1
	specials := 0
	for i, s := range parts.episodes {
		ep := parts.entities[s.id]
		attrs, number := g.p.wikidataEpisode(ep), s.number(i)
		if known := g.tv.find(attrs, number); known != nil && g.free(known.Season, known.Number) {
			g.addWikidataEpisode(g.season(known.Season), known.Number, ep)
			continue
		}
		if !hasSeasons && g.free(1, number) && !differentEpisode(attrs, g.tv.at(1, number)) {
			g.addWikidataEpisode(g.season(1), number, ep)
			continue
		}
		specials++
		for !g.free(0, specials) {
			specials++
		}
		g.addWikidataEpisode(g.season(0), specials, ep)
	}
}

// addTVmazeEpisodes completes the seasons from TVmaze: the numbers Wikidata does not have,
// in the seasons it does not know to be complete. When the two sources number a season
// differently, these episodes are left for the reader to check.
func (g *seasonGrid) addTVmazeEpisodes() {
	if g.tv == nil {
		return
	}
	for _, s := range g.tv.seasons {
		if s.Number <= 0 || (g.seasons[s.Number] != nil && g.seasons[s.Number].complete) {
			continue
		}
		season := g.season(s.Number)
		var missing []tvmaze.Episode
		same, different := 0, 0
		for _, ep := range g.tv.episodes {
			if ep.Season != s.Number {
				continue
			}
			attrs := g.p.tvmazeEpisode(ep)
			switch listed := season.episodes[ep.Number]; {
			case listed == nil:
				if !slices.ContainsFunc(mapValues(season.episodes), func(a map[string]any) bool { return shareTitle(a, attrs) }) {
					missing = append(missing, ep)
				}
			case sameEpisode(listed, attrs):
				same++
			case differentEpisode(listed, attrs):
				different++
			}
		}
		for _, ep := range missing {
			id := strconv.Itoa(ep.ID)
			n := g.p.addEpisode(season.key, ep.Number, "tvmaze:"+id, g.tv.source,
				[]matchKey{{path: []string{"external_ids", "tvmaze"}, value: id}}, g.p.tvmazeEpisode(ep))
			if different > same {
				n.selected, n.note = false, model.NoteNumbering
			}
		}
	}
}

// season returns a season by its number; one Wikidata does not know is described by
// TVmaze, else only has its number.
func (g *seasonGrid) season(number int) *gridSeason {
	if s := g.seasons[number]; s != nil {
		return s
	}
	attrs := map[string]any{"title": seasonTitle(number), "number": number}
	if s := g.tv.season(number); s != nil {
		id := strconv.Itoa(s.ID)
		attrs["external_ids"] = map[string]any{"tvmaze": id}
		attrs["sources"] = g.p.sources("tvmaze")
		if y, _ := strconv.Atoi(firstN(s.PremiereDate, 4)); y > 0 {
			attrs["release_year"] = y
		}
		if s.EpisodeOrder > 0 {
			attrs["episode_count"] = s.EpisodeOrder
		}
		return g.add(number, "tvmaze-season:"+id, g.tv.source, []matchKey{{path: []string{"external_ids", "tvmaze"}, value: id}}, attrs)
	}
	attrs["sources"] = g.p.sources("wikidata")
	return g.add(number, g.series.key+":season:"+strconv.Itoa(number), g.series.sourceURL, nil, attrs)
}

func (g *seasonGrid) add(number int, key, url string, keys []matchKey, attrs map[string]any) *gridSeason {
	n := g.p.add(&node{
		key: key, role: model.NodeSeason, typeID: g.p.d.typeID(typeSeason),
		attrs: attrs, keys: keys, selected: true, parent: g.series.key, sourceURL: url,
	})
	g.p.link(relContainsSeason, g.series.key, n.key, map[string]any{"order": number}).orderOfTarget = true
	s := &gridSeason{key: n.key, episodes: map[int]map[string]any{}}
	if g.seasons[number] == nil {
		g.seasons[number] = s
	}
	return s
}

func (g *seasonGrid) addWikidataEpisode(s *gridSeason, number int, ep *wikidata.Entity) {
	attrs := g.p.wikidataEpisode(ep)
	g.p.addEpisode(s.key, number, wikidataKey(ep.ID), wikidata.EntityURL(ep.ID), wikidataKeys(ep), attrs)
	if s.episodes[number] == nil {
		s.episodes[number] = attrs
	}
}

// free tells whether no episode has this number yet.
func (g *seasonGrid) free(season, number int) bool {
	s := g.seasons[season]
	return s == nil || s.episodes[number] == nil
}

// complete tells whether Wikidata has every episode of the seasons it knows.
func (g *seasonGrid) complete() bool {
	for _, s := range g.seasons {
		if !s.complete {
			return false
		}
	}
	return len(g.seasons) > 0
}

func seasonTitle(n int) map[string]any {
	return map[string]any{"fr": "Saison " + strconv.Itoa(n), "en": "Season " + strconv.Itoa(n)}
}

// wikidataEpisode: attributes of an episode entity; its number is on the link from its season.
func (p *planner) wikidataEpisode(e *wikidata.Entity) map[string]any {
	ids := map[string]any{"wikidata": e.ID}
	if v, _ := e.Text(pIMDb); strings.HasPrefix(v, "tt") {
		ids["imdb"] = v
	}
	a := map[string]any{
		"title":        title(e),
		"external_ids": ids,
		"sources":      p.sources("wikidata"),
	}
	if t := originalTitle(e); t != "" {
		a["original_title"] = t
	}
	if m, ok := e.Quantity(pDuration, unitMinute); ok && m > 0 {
		a["duration"] = m
	}
	if d, ok := e.EarliestDate(pPublication); ok {
		a["air_date"] = d
	}
	return a
}

func (p *planner) tvmazeEpisode(ep tvmaze.Episode) map[string]any {
	a := map[string]any{
		"title":        map[string]any{"en": ep.Name}, // TVmaze: English titles
		"external_ids": map[string]any{"tvmaze": strconv.Itoa(ep.ID)},
		"sources":      p.sources("tvmaze"),
	}
	if ep.Runtime > 0 {
		a["duration"] = ep.Runtime
	}
	if len(ep.Airdate) == len(time.DateOnly) {
		a["air_date"] = ep.Airdate
	}
	return a
}

// addEpisode adds an episode under its season (contains_episode).
func (p *planner) addEpisode(seasonKey string, number int, key, url string, match []matchKey, attrs map[string]any) *node {
	ep := p.add(&node{
		key: key, role: model.NodeVolume, typeID: p.d.typeID(typeEpisode),
		attrs: dropEmpty(attrs), keys: match, selected: true, parent: seasonKey, sourceURL: url,
	})
	p.link(relContainsEpisode, seasonKey, ep.key, map[string]any{"number": number})
	return ep
}

// ── TVmaze ──────────────────────────────────────────────────────────

// tvShow is a series on TVmaze, its regular episodes only. A nil show knows nothing.
type tvShow struct {
	source   string
	seasons  []tvmaze.Season
	episodes []tvmaze.Episode
}

// readTVmaze finds a series by its IMDb id; it also completes its identifiers and its status.
func (p *planner) readTVmaze(ctx context.Context, series *node, imdb string) (*tvShow, error) {
	show, err := p.c.TV.LookupIMDb(ctx, imdb)
	if err != nil {
		return nil, err
	}
	ids, _ := series.attrs["external_ids"].(map[string]any)
	if ids != nil && ids["tvmaze"] == nil {
		ids["tvmaze"] = strconv.Itoa(show.ID)
	}
	if status := tvmazeStatuses[show.Status]; status != "" && series.attrs["status"] == nil {
		series.attrs["status"] = status
	}
	seasons, err := p.c.TV.Seasons(ctx, show.ID)
	if err != nil {
		return nil, err
	}
	episodes, err := p.c.TV.Episodes(ctx, show.ID)
	if err != nil {
		return nil, err
	}
	regular := slices.DeleteFunc(slices.Clone(episodes), func(ep tvmaze.Episode) bool {
		return ep.Season <= 0 || ep.Number <= 0 || ep.Type != "regular"
	})
	return &tvShow{source: tvmaze.ShowURL(show.ID), seasons: seasons, episodes: regular}, nil
}

func (s *tvShow) season(number int) *tvmaze.Season {
	if s != nil {
		for i := range s.seasons {
			if s.seasons[i].Number == number && number > 0 {
				return &s.seasons[i]
			}
		}
	}
	return nil
}

// seasonCount counts the seasons that have regular episodes.
func (s *tvShow) seasonCount() int {
	seen := map[int]bool{}
	if s != nil {
		for _, ep := range s.episodes {
			seen[ep.Season] = true
		}
	}
	return len(seen)
}

// at returns the attributes of the episode with this number, nil when there is none.
func (s *tvShow) at(season, number int) map[string]any {
	if s != nil {
		for _, ep := range s.episodes {
			if ep.Season == season && ep.Number == number {
				return map[string]any{"title": map[string]any{"en": ep.Name}, "air_date": ep.Airdate}
			}
		}
	}
	return nil
}

// find returns the one episode with the date or the title of attrs; among several (a season
// released in one day), the one that has both, else the one that has this number.
func (s *tvShow) find(attrs map[string]any, number int) *tvmaze.Episode {
	if s == nil {
		return nil
	}
	var either, both, numbered []*tvmaze.Episode
	for i := range s.episodes {
		ep := &s.episodes[i]
		date := ep.Airdate != "" && attrs["air_date"] == any(ep.Airdate)
		titled := shareTitle(attrs, map[string]any{"title": map[string]any{"en": ep.Name}})
		if !date && !titled {
			continue
		}
		either = append(either, ep)
		if date && titled {
			both = append(both, ep)
		}
		if ep.Number == number {
			numbered = append(numbered, ep)
		}
	}
	for _, hits := range [][]*tvmaze.Episode{either, both, numbered} {
		if len(hits) == 1 {
			return hits[0]
		}
	}
	return nil
}

func firstN(s string, n int) string {
	if len(s) < n {
		return s
	}
	return s[:n]
}

func mapValues(m map[int]map[string]any) []map[string]any {
	out := make([]map[string]any, 0, len(m))
	for _, v := range m {
		out = append(out, v)
	}
	return out
}

// ── The same episode ────────────────────────────────────────────────

// sameEpisode tells whether two episodes with the same number are one: first aired the
// same day (a day apart at most: time zones), or with a title in common.
func sameEpisode(a, b map[string]any) bool {
	days, dated := daysApart(a, b)
	return (dated && days <= 1) || shareTitle(a, b)
}

// differentEpisode tells whether two episodes are known to differ: other dates and no title in
// common. Without dates nothing is known, a title may be a translation.
func differentEpisode(a, b map[string]any) bool {
	_, dated := daysApart(a, b)
	return dated && !sameEpisode(a, b)
}

func daysApart(a, b map[string]any) (int, bool) {
	var dates [2]time.Time
	for i, attrs := range []map[string]any{a, b} {
		s, _ := attrs["air_date"].(string)
		d, err := time.Parse(time.DateOnly, s)
		if err != nil {
			return 0, false
		}
		dates[i] = d
	}
	return int(dates[0].Sub(dates[1]).Abs().Hours() / 24), true
}

func shareTitle(a, b map[string]any) bool {
	titles := func(attrs map[string]any) []string {
		original, _ := attrs["original_title"].(string)
		out := []string{fold(original)}
		m, _ := attrs["title"].(map[string]any)
		for _, v := range m {
			s, _ := v.(string)
			out = append(out, fold(s))
		}
		return compactNonEmpty(out)
	}
	others := titles(b)
	return slices.ContainsFunc(titles(a), func(t string) bool { return slices.Contains(others, t) })
}

// ── Matching by number ──────────────────────────────────────────────

// matchByNumber finds in the catalogue the seasons and the episodes no identifier finds: they
// came from the other source, or by hand. A season is its number in the series; an episode must
// also have the same date or a title in common, else its number is taken and the reader decides.
// taken: the items other nodes are matched with.
func (p *planner) matchByNumber(ctx context.Context, taken map[uuid.UUID]bool) error {
	for _, level := range []struct{ relation, number string }{{relContainsSeason, "order"}, {relContainsEpisode, "number"}} {
		typeID, ok := p.d.relations[level.relation]
		if !ok {
			continue
		}
		contents := map[uuid.UUID][]model.ItemRelation{} // by container
		for _, r := range p.rels {
			from, to := p.byKey[r.from], p.byKey[r.to]
			if r.typeID != typeID || from == nil || to == nil || from.existing == nil || to.existing != nil {
				continue
			}
			container := from.existing.ID
			if _, read := contents[container]; !read {
				rels, err := p.c.Catalog.ListItemRelations(ctx, container, &typeID)
				if err != nil {
					return err
				}
				contents[container] = rels
			}
			number, _ := r.attrs[level.number].(int)
			for _, e := range contents[container] {
				if e.SourceItemID != container || e.TargetItem == nil || !numbered(parseObject(e.Attributes), level.number, number) {
					continue
				}
				if !taken[e.TargetItemID] && e.TargetItem.ItemTypeID == to.typeID &&
					(level.relation == relContainsSeason || sameNumberedEpisode(e, number, to.attrs)) {
					item, err := p.c.Catalog.GetItem(ctx, e.TargetItemID) // with its tags, which the import writes again
					if err != nil {
						return err
					}
					to.existing, taken[item.ID] = item, true
					to.selected, to.note = true, ""
					break
				}
				if level.relation == relContainsEpisode {
					to.selected, to.note = false, model.NoteNumbering
				}
			}
		}
	}
	return nil
}

// numbered tells whether a link has this number, or has it in its range (`number_end`: a double episode).
func numbered(attrs map[string]any, name string, number int) bool {
	first, ok := attrs[name].(float64)
	if !ok {
		return false
	}
	last, ok := attrs["number_end"].(float64)
	if !ok || name != "number" {
		last = first
	}
	return float64(number) >= first && float64(number) <= last
}

// sameNumberedEpisode: the second half of a double episode is not the double episode.
func sameNumberedEpisode(e model.ItemRelation, number int, attrs map[string]any) bool {
	return parseObject(e.Attributes)["number"] == any(float64(number)) && sameEpisode(parseObject(e.TargetItem.Attributes), attrs)
}
