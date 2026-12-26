package connectors

import (
	"context"
	"errors"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/shinsaber/colec/internal/external"
	"github.com/shinsaber/colec/internal/external/bnf"
	"github.com/shinsaber/colec/internal/external/tvmaze"
	"github.com/shinsaber/colec/internal/external/wikidata"
	"github.com/shinsaber/colec/internal/model"
)

// Series profile (docs/domaines/series.md): a TV series on Wikidata, its
// broadcasters, seasons and episodes (TVmaze for the seasons Wikidata leaves
// without episodes); its box sets at the BnF (video records found by title or
// EAN), linked to the episodes of the seasons they contain (200 $h).

// Wikidata classes and properties of the series profile (labels checked on
// Wikidata on 2026-10-17).
const (
	qTVSeries        = "Q5398426"
	qMiniseries      = "Q1259759"
	qWebSeries       = "Q526877"
	qAnimeSeries     = "Q63952888"
	qAnimatedTV      = "Q117467246"
	qAnimatedSeries  = "Q581714"
	qStreamingVideo  = "Q59152282"
	qCableChannel    = "Q5009242"
	pHasParts        = "P527"
	pBroadcaster     = "P449"
	pCreator         = "P170"
	pSeasonCount     = "P2437"
	pEpisodeCount    = "P1113"
	pTVmazeSeries    = "P8600"
	pSeriesOrdinal   = "P1545"
	maxSeriesSeasons = 60
)

var (
	seriesClasses    = []string{qTVSeries, qMiniseries, qWebSeries, qAnimeSeries, qAnimatedTV, qAnimatedSeries}
	seriesClassesSet = map[string]bool{qTVSeries: true, qMiniseries: true, qWebSeries: true, qAnimeSeries: true, qAnimatedTV: true, qAnimatedSeries: true}
)

// tvmazeStatuses: publication status by TVmaze status.
var tvmazeStatuses = map[string]string{"Running": "ongoing", "Ended": "completed"}

// seriesGenres: genres of television on Wikidata (P136, labels checked on
// 2026-12-23); a series also carries genres of films (filmGenres).
var seriesGenres = map[string]string{
	"Q1366112":   "drama",
	"Q25372":     "drama",
	"Q21010853":  "drama",
	"Q1287716":   "drama",
	"Q9335576":   "comedy",
	"Q40831":     "comedy",
	"Q7696995":   "comedy",
	"Q20652466":  "comedy",
	"Q170238":    "sitcom",
	"Q9335577":   "crime",
	"Q2321734":   "crime",
	"Q11396323":  "crime",
	"Q186424":    "crime",
	"Q56878968":  "crime",
	"Q101898470": "mystery",
	"Q67175872":  "thriller",
	"Q182015":    "thriller",
	"Q343782":    "action",
	"Q56064758":  "adventure",
	"Q140472311": "science_fiction",
	"Q98526245":  "fantasy",
	"Q5434357":   "fantasy",
	"Q20220309":  "horror",
	"Q84270297":  "romance",
	"Q3038946":   "romance",
	"Q7168625":   "historical",
	"Q20267837":  "historical",
	"Q7988576":   "western",
	"Q78528852":  "western",
	"Q1786567":   "medical",
	"Q643873":    "legal",
	"Q1273568":   "children",
	"Q1711400":   "children",
	"Q775344":    "teen",
	"Q17113138":  "teen",
	"Q178840":    "family",
	"Q29621749":  "family",
	"Q23653":     "anthology",
	"Q23739":     "soap_opera",
	"Q23745":     "telenovela",
	"Q7603925":   "documentary",
	"Q4164344":   "documentary",
	"Q137613441": "documentary",
	"Q1760864":   "documentary",
	"Q182415":    "reality",
	"Q3421644":   "reality",
	"Q338632":    "reality",
	"Q846662":    "game_show",
	"Q2123557":   "game_show",
	"Q2049337":   "game_show",
	"Q622812":    "talk_show",
	"Q336181":    "variety",
}

// seriesGenresOf lists the genres of a series; the animated classes give « animation ».
func seriesGenresOf(e *wikidata.Entity) []any {
	var out []any
	add := func(g string) {
		if g != "" && !slicesContainsAny(out, g) {
			out = append(out, g)
		}
	}
	for _, id := range e.IDs(pGenre) {
		if g := seriesGenres[id]; g != "" {
			add(g)
		} else {
			add(filmGenres[id])
		}
	}
	if e.HasID(pInstanceOf, map[string]bool{qAnimeSeries: true, qAnimatedTV: true, qAnimatedSeries: true}) {
		add("animation")
	}
	return out
}

// ── Series ──────────────────────────────────────────────────────────

// addSeries adds a Wikidata series, its credits, broadcasters, seasons and episodes.
func (p *planner) addSeries(ctx context.Context, qid string) (string, error) {
	ents, err := p.c.WD.Entities(ctx, []string{qid}, fetchLangs, true)
	if err != nil {
		return "", err
	}
	e := ents[qid]
	if e == nil {
		return "", notFound("wikidata entity %s", qid)
	}
	if !e.HasID(pInstanceOf, seriesClassesSet) {
		return "", notFound("wikidata entity %s is not a TV series", qid)
	}
	attrs, err := p.seriesAttrs(ctx, e)
	if err != nil {
		return "", err
	}
	series := p.add(&node{
		key: wikidataKey(qid), role: model.NodeWork, typeID: p.d.typeID(typeSeries),
		attrs: attrs, keys: wikidataKeys(e), selected: true, sourceURL: wikidata.EntityURL(qid),
	})

	// Seasons (P527, ordered by P1545), their episodes, the broadcasters of both.
	type part struct {
		id    string
		order int
	}
	var seasonIDs []part
	for _, st := range e.Claims[pHasParts] {
		if st.Value.ID == "" {
			continue
		}
		n := 0
		if q := st.Qualifiers[pSeriesOrdinal]; len(q) > 0 {
			n, _ = strconv.Atoi(q[0].Text)
		}
		seasonIDs = append(seasonIDs, part{st.Value.ID, n})
	}
	if len(seasonIDs) > maxSeriesSeasons {
		seasonIDs = seasonIDs[:maxSeriesSeasons]
	}
	ids := make([]string, len(seasonIDs))
	for i, s := range seasonIDs {
		ids[i] = s.id
	}
	seasons, err := p.c.WD.Entities(ctx, ids, fetchLangs, true)
	if err != nil {
		return "", err
	}
	var episodeIDs []string
	for _, s := range seasonIDs {
		if se := seasons[s.id]; se != nil {
			for _, st := range se.Claims[pHasParts] {
				if st.Value.ID != "" {
					episodeIDs = append(episodeIDs, st.Value.ID)
				}
			}
		}
	}
	people := p.seriesPeople(e)
	broadcasters := e.IDs(pBroadcaster)
	for _, s := range seasonIDs {
		if se := seasons[s.id]; se != nil {
			broadcasters = append(broadcasters, se.IDs(pBroadcaster)...)
		}
	}
	broadcasters = compactNonEmpty(broadcasters)
	linked, err := p.c.WD.Entities(ctx, compactNonEmpty(append(append(slicesClone(episodeIDs), broadcasters...), people.ids...)), fetchLangs, true)
	if err != nil {
		return "", err
	}

	if err := p.addBroadcasters(ctx, series, e, broadcasters, linked); err != nil {
		return "", err
	}
	withEpisodes := map[int]string{} // season number → season key, when Wikidata lists its episodes
	seasonKeys := map[int]string{}
	for i, s := range seasonIDs {
		se := seasons[s.id]
		if se == nil {
			continue
		}
		number := s.order
		if number == 0 {
			number = i + 1
		}
		sa := map[string]any{
			"title":        seasonTitle(number),
			"number":       number,
			"external_ids": map[string]any{"wikidata": se.ID},
			"sources":      p.sources("wikidata"),
		}
		if y, ok := se.Year(pStart, pPublication); ok {
			sa["release_year"] = y
		}
		if n, ok := se.Quantity(pEpisodeCount, "1"); ok && n > 0 {
			sa["episode_count"] = n
		}
		season := p.add(&node{
			key: wikidataKey(se.ID), role: model.NodeSeason, typeID: p.d.typeID(typeSeason),
			attrs: sa, keys: wikidataKeys(se), selected: true, parent: series.key, sourceURL: wikidata.EntityURL(se.ID),
		})
		seasonKeys[number] = season.key
		p.addSeason(series.key, season.key, number)
		for j, st := range se.Claims[pHasParts] {
			ep := linked[st.Value.ID]
			if ep == nil {
				continue
			}
			n := j + 1
			if q := st.Qualifiers[pSeriesOrdinal]; len(q) > 0 {
				if v, err := strconv.Atoi(q[0].Text); err == nil {
					n = v
				}
			}
			p.addEpisode(season.key, n, wikidataKey(ep.ID), wikidata.EntityURL(ep.ID), wikidataKeys(ep), p.wikidataEpisode(ep))
			withEpisodes[number] = season.key
		}
	}

	// Seasons without episodes on Wikidata: TVmaze, found by the IMDb id of the series.
	if imdb, _ := e.Text(pIMDb); imdb != "" && (len(seasonIDs) == 0 || len(withEpisodes) < len(seasonIDs)) {
		switch err := p.tvmazeEpisodes(ctx, series, imdb, seasonKeys, withEpisodes); {
		case err == nil, IsNotFound(err):
		case ctx.Err() == nil && errors.Is(err, external.ErrUnavailable):
			// TVmaze only completes Wikidata: the plan goes on without it, and says so.
			p.unavailable = append(p.unavailable, "tvmaze")
		default:
			return "", err
		}
	}

	names, err := p.personNames(ctx, people.ids, linked)
	if err != nil {
		return "", err
	}
	for _, id := range people.ids {
		person := linked[id]
		if person == nil {
			continue
		}
		pa, err := p.personAttrs(ctx, person, names)
		if err != nil {
			return "", err
		}
		c := people.credits[id]
		p.add(&node{
			key: wikidataKey(id), role: model.NodePerson, typeID: p.d.typeID(typePerson),
			attrs: pa, keys: wikidataKeys(person), selected: c.selected, parent: series.key,
			sourceURL: wikidata.EntityURL(id),
		})
		rel := map[string]any{"roles": c.roles}
		if c.order > 0 {
			rel["order"] = c.order
		}
		p.link(relCredited, series.key, wikidataKey(id), rel)
	}
	return series.key, nil
}

func (p *planner) seriesAttrs(ctx context.Context, e *wikidata.Entity) (map[string]any, error) {
	ids := externalIDs(e)
	if v, _ := e.Text(pIMDb); strings.HasPrefix(v, "tt") {
		ids["imdb"] = v
	}
	if v, _ := e.Text(pTVmazeSeries); v != "" {
		ids["tvmaze"] = v
	}
	a := map[string]any{
		"title":        title(e),
		"description":  i18n(e.Descriptions),
		"external_ids": ids,
		"sources":      p.sources("wikidata"),
	}
	if t := originalTitle(e); t != "" {
		a["original_title"] = t
	}
	if y, ok := e.Year(pStart, pPublication); ok {
		a["start_year"] = y
	}
	if y, ok := e.Year(pEnd); ok {
		a["end_year"] = y
		a["status"] = "completed"
	}
	if genres := seriesGenresOf(e); len(genres) > 0 {
		a["genres"] = genres
	}
	if n, ok := e.Quantity(pSeasonCount, "1"); ok && n > 0 {
		a["season_count"] = n
	}
	if n, ok := e.Quantity(pEpisodeCount, "1"); ok && n > 0 {
		a["episode_count"] = n
	}
	var countries []any
	for _, c := range compactNonEmpty(e.IDs(pCountryOrigin)) {
		codes, err := p.c.WD.StringClaims(ctx, c, pISOAlpha2)
		if err != nil {
			return nil, err
		}
		if len(codes) > 0 && len(codes[0]) == 2 {
			countries = append(countries, strings.ToUpper(codes[0]))
		}
	}
	if len(countries) > 0 {
		a["countries"] = countries
	}
	if lang := firstID(e, pOrigLanguage); lang != "" {
		codes, err := p.c.WD.StringClaims(ctx, lang, pISO6391)
		if err != nil {
			return nil, err
		}
		if len(codes) > 0 && len(codes[0]) == 2 {
			a["original_language"] = strings.ToLower(codes[0])
		}
	}
	return dropEmpty(a), nil
}

type seriesCredit struct {
	roles    []any
	order    int
	selected bool
}

type seriesCredits struct {
	ids     []string
	credits map[string]*seriesCredit
}

// seriesPeople: creators (selected), then the first actors (the first ones selected).
func (p *planner) seriesPeople(e *wikidata.Entity) seriesCredits {
	out := seriesCredits{credits: map[string]*seriesCredit{}}
	add := func(id, role string, order int, selected bool) {
		c := out.credits[id]
		if c == nil {
			c = &seriesCredit{}
			out.credits[id] = c
			out.ids = append(out.ids, id)
		}
		if !slicesContainsAny(c.roles, role) {
			c.roles = append(c.roles, role)
		}
		if order > 0 && c.order == 0 {
			c.order = order
		}
		c.selected = c.selected || selected
	}
	for _, id := range compactNonEmpty(e.IDs(pCreator)) {
		add(id, "creator", 0, true)
	}
	for i, id := range compactNonEmpty(e.IDs(pCast)) {
		if i >= maxCast {
			break
		}
		add(id, "actor", i+1, i < selectedCast)
	}
	return out
}

// addBroadcasters adds the original broadcasters of a series and of its seasons
// (P449), shared by every series they show, with broadcast_on from the series.
// The years come from the statement (P580, P582), else from the series when it
// has a single broadcaster.
func (p *planner) addBroadcasters(ctx context.Context, series *node, e *wikidata.Entity, ids []string, linked map[string]*wikidata.Entity) error {
	for _, id := range ids {
		network := linked[id]
		if network == nil {
			continue
		}
		name := network.Label("fr", "en", "mul")
		a := map[string]any{
			"name":         name,
			"kind":         "tv",
			"external_ids": map[string]any{"wikidata": id},
			"sources":      p.sources("wikidata"),
		}
		switch {
		case network.HasID(pInstanceOf, map[string]bool{qStreamingVideo: true}):
			a["kind"] = "streaming"
		case network.HasID(pInstanceOf, map[string]bool{qCableChannel: true}):
			a["kind"] = "cable"
		}
		if c := firstID(network, pCountry); c != "" {
			codes, err := p.c.WD.StringClaims(ctx, c, pISOAlpha2)
			if err != nil {
				return err
			}
			if len(codes) > 0 && len(codes[0]) == 2 {
				a["country"] = strings.ToUpper(codes[0])
			}
		}
		p.add(&node{
			key: wikidataKey(id), role: model.NodeUniverse, typeID: p.d.typeID(typeBroadcaster), attrs: a,
			keys:     []matchKey{{path: []string{"external_ids", "wikidata"}, value: id}, {path: []string{"name"}, value: name, fold: true}},
			selected: true, parent: series.key, sourceURL: wikidata.EntityURL(id),
		})
		rel := broadcastYears(e, id)
		if len(rel) == 0 && len(ids) == 1 {
			for _, k := range []string{"start_year", "end_year"} {
				if y, ok := series.attrs[k]; ok {
					rel[k] = y
				}
			}
		}
		p.link(relBroadcastOn, series.key, wikidataKey(id), rel)
	}
	return nil
}

// broadcastYears reads the qualifiers of the broadcaster id of a series.
func broadcastYears(e *wikidata.Entity, id string) map[string]any {
	out := map[string]any{}
	for _, st := range e.Claims[pBroadcaster] {
		if st.Value.ID != id {
			continue
		}
		for k, prop := range map[string]string{"start_year": pStart, "end_year": pEnd} {
			for _, v := range st.Qualifiers[prop] {
				one := wikidata.Entity{Claims: map[string][]wikidata.Statement{prop: {{Value: v}}}}
				if y, ok := one.Year(prop); ok {
					out[k] = y
				}
			}
		}
	}
	return out
}

func seasonTitle(n int) map[string]any {
	return map[string]any{"fr": "Saison " + strconv.Itoa(n), "en": "Season " + strconv.Itoa(n)}
}

// addSeason links a season to its series (contains_season, order = number).
func (p *planner) addSeason(seriesKey, seasonKey string, number int) {
	p.link(relContainsSeason, seriesKey, seasonKey, map[string]any{"order": number}).orderOfTarget = true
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

// addEpisode adds an episode under its season (contains_episode).
func (p *planner) addEpisode(seasonKey string, number int, key, url string, match []matchKey, attrs map[string]any) {
	ep := p.add(&node{
		key: key, role: model.NodeVolume, typeID: p.d.typeID(typeEpisode),
		attrs: dropEmpty(attrs), keys: match, selected: true, parent: seasonKey, sourceURL: url,
	})
	p.link(relContainsEpisode, seasonKey, ep.key, map[string]any{"number": number})
}

// tvmazeEpisodes completes from TVmaze the seasons Wikidata leaves without
// episodes (seasons it does not know are created).
func (p *planner) tvmazeEpisodes(ctx context.Context, series *node, imdb string, seasonKeys, withEpisodes map[int]string) error {
	show, err := p.c.TV.LookupIMDb(ctx, imdb)
	if err != nil {
		return err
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
		return err
	}
	episodes, err := p.c.TV.Episodes(ctx, show.ID)
	if err != nil {
		return err
	}
	source := tvmaze.ShowURL(show.ID)
	for _, s := range seasons {
		if s.Number <= 0 || withEpisodes[s.Number] != "" {
			continue
		}
		key := seasonKeys[s.Number]
		if key == "" {
			sa := map[string]any{
				"title": seasonTitle(s.Number), "number": s.Number,
				"external_ids": map[string]any{"tvmaze": strconv.Itoa(s.ID)}, "sources": p.sources("tvmaze"),
			}
			if y, _ := strconv.Atoi(firstN(s.PremiereDate, 4)); y > 0 {
				sa["release_year"] = y
			}
			if s.EpisodeOrder > 0 {
				sa["episode_count"] = s.EpisodeOrder
			}
			season := p.add(&node{
				key: "tvmaze-season:" + strconv.Itoa(s.ID), role: model.NodeSeason, typeID: p.d.typeID(typeSeason),
				attrs: sa, keys: []matchKey{{path: []string{"external_ids", "tvmaze"}, value: strconv.Itoa(s.ID)}},
				selected: true, parent: series.key, sourceURL: source,
			})
			key = season.key
			seasonKeys[s.Number] = key
			p.addSeason(series.key, key, s.Number)
		}
		for _, ep := range episodes {
			if ep.Season != s.Number || ep.Number <= 0 || ep.Type != "regular" {
				continue
			}
			a := map[string]any{
				"title":        map[string]any{"en": ep.Name}, // TVmaze: English titles
				"external_ids": map[string]any{"tvmaze": strconv.Itoa(ep.ID)}, "sources": p.sources("tvmaze"),
			}
			if ep.Runtime > 0 {
				a["duration"] = ep.Runtime
			}
			if len(ep.Airdate) == len("2006-01-02") {
				a["air_date"] = ep.Airdate
			}
			p.addEpisode(key, ep.Number, "tvmaze:"+strconv.Itoa(ep.ID), source,
				[]matchKey{{path: []string{"external_ids", "tvmaze"}, value: strconv.Itoa(ep.ID)}}, a)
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

// ── Box sets ────────────────────────────────────────────────────────

// searchSeriesEditions searches box sets at the BnF by title or EAN, or those of
// a series (titled like it: box sets have no BnF work record) (searchEditions).
func (c *Connector) searchSeriesEditions(ctx context.Context, q model.ExternalEditionQuery) ([]model.ExternalEditionHit, error) {
	return c.searchEditions(ctx, q, editionSearch{
		refused:  "this connector searches editions by title, barcode or series",
		typeName: typeVideoRelease,
		byWork: func(ctx context.Context, e *wikidata.Entity) ([]bnf.Record, []string, error) {
			// A box set of the series is titled like it (200 $a).
			titles := compactNonEmpty([]string{fold(e.Label("fr")), fold(e.Label("en"))})
			recs, _, err := c.BnF.Search(ctx, videoQuery("bib.title all "+bnf.Quote(e.Label("fr", "en"))), maxFilmEditionHits)
			return recs, titles, err
		},
		barcodeQuery: eanCQL,
		titleQuery: func(title string) (string, int) {
			return videoQuery("bib.title all " + bnf.Quote(title)), maxEditionHits
		},
		accept: func(r *bnf.Record, titles []string) bool {
			// With titles: another work found by the title search (« El Camino ») is skipped.
			return isVideo(r) && (len(titles) == 0 || slicesContains(titles, fold(r.Get("200", "a"))))
		},
		hit: func(r *bnf.Record) model.ExternalEditionHit { return videoHit(r, boxSetTitle(r)) },
		// By title: the seasons in order, then the complete sets.
		less: func(a, b model.ExternalEditionHit) bool { return a.Title < b.Title },
	})
}

// boxSetTitle: « Breaking bad — Intégrale de la saison 1 » (200 $a, $h, $i, $e).
func boxSetTitle(r *bnf.Record) string {
	t := r.Get("200", "a")
	var parts []string
	for _, code := range []string{"h", "i", "e"} {
		if v := strings.TrimSpace(r.Get("200", code)); v != "" {
			parts = append(parts, v)
		}
	}
	if len(parts) > 0 {
		t += " — " + strings.Join(parts, ", ")
	}
	return t
}

var (
	reSeasons  = regexp.MustCompile(`(?i)saisons?\s+([0-9][0-9 ,àaet\-]*)`)
	reNumbers  = regexp.MustCompile(`[0-9]+`)
	reRange    = regexp.MustCompile(`([0-9]+)\s*(?:à|-)\s*([0-9]+)`)
	reFinal    = regexp.MustCompile(`(?i)saison finale|derni[èe]re saison`)
	reComplete = regexp.MustCompile(`(?i)int[ée]grale de la s[ée]rie|s[ée]rie compl[èe]te|coffret int[ée]gral`)
)

// boxSetSeasons reads the seasons a box set contains (200 $h $i $e): « Intégrale
// de la saison 1 » → [1], « Intégrale des saisons 1, 2 et 3 » → [1 2 3],
// « Saisons 1 à 4 » → [1 2 3 4]; all = « L'intégrale de la série » ; final = « Saison
// finale » without a number (the last season of the series).
func boxSetSeasons(r *bnf.Record) (seasons []int, all, final bool) {
	text := strings.Join([]string{r.Get("200", "h"), r.Get("200", "i"), r.Get("200", "e")}, " ")
	if reComplete.MatchString(text) {
		return nil, true, false
	}
	// « Saison finale [Saison 5] » : the bracketed number counts.
	for _, m := range reSeasons.FindAllStringSubmatch(text, -1) {
		if rg := reRange.FindStringSubmatch(m[1]); rg != nil {
			from, _ := strconv.Atoi(rg[1])
			to, _ := strconv.Atoi(rg[2])
			for n := from; n <= to && n-from < maxSeriesSeasons; n++ {
				seasons = append(seasons, n)
			}
			continue
		}
		for _, s := range reNumbers.FindAllString(m[1], -1) {
			if n, err := strconv.Atoi(s); err == nil && n > 0 && !containsInt(seasons, n) {
				seasons = append(seasons, n)
			}
		}
	}
	return seasons, false, len(seasons) == 0 && reFinal.MatchString(text)
}

func containsInt(s []int, v int) bool {
	for _, x := range s {
		if x == v {
			return true
		}
	}
	return false
}

// addBoxSet adds a series box set, the series it belongs to (found on
// Wikidata by its title when none is chosen), and includes_episode towards
// the episodes of the seasons it contains.
func (p *planner) addBoxSet(ctx context.Context, ark, workKey string) error {
	rec, err := p.videoRecord(ctx, ark)
	if err != nil {
		return err
	}
	if workKey == "" {
		if workKey, err = p.seriesOfRecord(ctx, rec); err != nil {
			return err
		}
	}
	release := p.addVideoReleaseNode(rec, ark, boxSetTitle(rec), workKey)
	if workKey == "" {
		return nil
	}
	numbers, all, final := boxSetSeasons(rec)
	seasons := p.childrenOf(workKey, model.NodeSeason)
	if final {
		last := 0
		for _, s := range seasons {
			if n, _ := s.attrs["number"].(int); n > last {
				last = n
			}
		}
		numbers = []int{last}
	}
	for _, season := range seasons {
		n, _ := season.attrs["number"].(int)
		if !all && !containsInt(numbers, n) {
			continue
		}
		episodes := p.childrenOf(season.key, model.NodeVolume)
		number := func(ep *node) int {
			n, _ := p.link(relContainsEpisode, season.key, ep.key, nil).attrs["number"].(int)
			return n
		}
		sort.SliceStable(episodes, func(i, j int) bool { return number(episodes[i]) < number(episodes[j]) })
		for _, ep := range episodes {
			p.link(relIncludesEpisode, release.key, ep.key, nil)
		}
	}
	return nil
}

// seriesOfRecord finds on Wikidata the series a box set is titled after (200 $a),
// among the series classes, with the same French or English label; "" if none.
func (p *planner) seriesOfRecord(ctx context.Context, rec *bnf.Record) (string, error) {
	t := rec.Get("200", "a")
	if t == "" {
		return "", nil
	}
	ids, err := p.c.WD.Search(ctx, t, seriesClasses, 5)
	if err != nil || len(ids) == 0 {
		return "", err
	}
	ents, err := p.c.WD.Entities(ctx, ids, fetchLangs, false)
	if err != nil {
		return "", err
	}
	for _, id := range ids {
		if e := ents[id]; e != nil && (fold(e.Label("fr")) == fold(t) || fold(e.Label("en")) == fold(t)) {
			if p.byKey[wikidataKey(id)] != nil {
				return wikidataKey(id), nil
			}
			return p.addSeries(ctx, id)
		}
	}
	return "", nil
}
