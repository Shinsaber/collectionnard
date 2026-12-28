//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"net/url"
	"slices"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

func noCheck(_, _ json.RawMessage) error { return nil }

// mergeCatalog is an own catalogue whose type opens reviews, with a third item.
type mergeCatalog struct {
	kept, retired, other uuid.UUID
	itemType, relType    uuid.UUID
}

func newMergeCatalog(t *testing.T, st *store.PgStore) mergeCatalog {
	t.Helper()
	it, _ := reviewedItem(t, st)
	c := mergeCatalog{kept: it.ID, itemType: it.ItemTypeID}
	rt, err := st.CreateRelationType(ctx, model.RelationTypeCreate{Name: unique("merge_rel"),
		SourceItemTypeIDs: []uuid.UUID{c.itemType}, TargetItemTypeIDs: []uuid.UUID{c.itemType}, AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	if err != nil {
		t.Fatal(err)
	}
	c.relType = rt.ID
	c.retired, c.other = c.item(t, st, `{}`), c.item(t, st, `{}`)
	return c
}

func (c mergeCatalog) item(t *testing.T, st *store.PgStore, attrs string, tags ...string) uuid.UUID {
	t.Helper()
	it, err := st.CreateItem(ctx, model.ItemCreate{ItemTypeID: c.itemType, Attributes: json.RawMessage(attrs), Tags: tags})
	if err != nil {
		t.Fatal(err)
	}
	return it.ID
}

func (c mergeCatalog) relate(t *testing.T, st *store.PgStore, from, to uuid.UUID, attrs string) uuid.UUID {
	t.Helper()
	rel, err := st.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: c.relType, SourceItemID: from, TargetItemID: to, Attributes: json.RawMessage(attrs)})
	if err != nil {
		t.Fatal(err)
	}
	return rel.ID
}

// connect opens a connection to a test database, for what the store does not read.
func connect(t *testing.T, name string) *pgx.Conn {
	t.Helper()
	u, _ := url.Parse(baseURL)
	u.Path = "/" + name
	conn, err := pgx.Connect(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })
	return conn
}

func count(t *testing.T, conn *pgx.Conn, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := conn.QueryRow(ctx, sql, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// Every column that references items is handled by the merge: a new table that
// does fails here until MergeItems moves it.
func TestMergeCoversItemReferences(t *testing.T) {
	rows, err := schemaConn(t).Query(ctx, `SELECT c.conrelid::regclass::text || '.' || a.attname
		FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
		WHERE c.contype = 'f' AND c.confrelid = 'items'::regclass`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var got []string
	for rows.Next() {
		var col string
		if err := rows.Scan(&col); err != nil {
			t.Fatal(err)
		}
		got = append(got, col)
	}
	slices.Sort(got)
	if want := slices.Sorted(slices.Values(store.MergedReferences)); !slices.Equal(got, want) {
		t.Errorf("columns referencing items: %v\nhandled by MergeItems: %v", got, want)
	}
}

func TestMergeItems(t *testing.T) {
	st := freshStore(t, "colec_test_merge")
	conn := connect(t, "colec_test_merge")
	c := newMergeCatalog(t, st)
	ann, bob := member(t, st, "ann", model.RoleUser), member(t, st, "bob", model.RoleUser)
	admin := member(t, st, "admin", model.RoleAdmin)
	if _, err := st.UpdateItem(ctx, c.kept, model.ItemUpdate{Attributes: json.RawMessage(`{"a":1}`), Tags: &[]string{"x"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.UpdateItem(ctx, c.retired, model.ItemUpdate{Attributes: json.RawMessage(`{"a":2,"b":3}`), Tags: &[]string{"x", "y"}}); err != nil {
		t.Fatal(err)
	}
	third := c.item(t, st, `{}`)
	// Between the two; the same both ways; one of its own in each direction.
	c.relate(t, st, c.kept, c.retired, `{}`)
	same := c.relate(t, st, c.kept, c.other, `{"n":1}`)
	double := c.relate(t, st, c.retired, c.other, `{"n":2,"m":5}`)
	moved := c.relate(t, st, c.retired, third, `{}`)
	c.relate(t, st, third, c.retired, `{}`)

	ct, err := st.CreateCollectionType(ctx, model.CollectionTypeCreate{Name: unique("merge_ct")})
	if err != nil {
		t.Fatal(err)
	}
	col, err := st.CreateCollection(ctx, ann.ID, model.CollectionCreate{Name: "c", CollectionTypeID: ct.ID})
	if err != nil {
		t.Fatal(err)
	}
	var lot uuid.UUID
	for _, id := range []uuid.UUID{c.kept, c.retired} {
		l, err := st.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: id})
		if err != nil {
			t.Fatal(err)
		}
		lot = l.ID
	}
	if _, err := st.CreateReservation(ctx, lot, bob.ID, 1, "2099-01-01", ""); err != nil {
		t.Fatal(err)
	}
	note := func(item uuid.UUID, user uuid.UUID, body string, about *uuid.UUID) {
		if _, err := st.PutReview(ctx, item, user, model.ReviewWrite{Rating: 5, Body: body, Lang: "fr", Visibility: "public", ContextItemID: about}); err != nil {
			t.Fatal(err)
		}
	}
	note(c.retired, ann.ID, "ann old", nil)
	note(c.kept, ann.ID, "ann new", &c.retired)
	note(c.kept, bob.ID, "bob old", nil)
	note(c.retired, bob.ID, "bob new", nil)
	note(c.retired, admin.ID, "only one", nil)
	note(c.other, ann.ID, "elsewhere", &c.retired)
	if _, err := st.CreateArticle(ctx, c.retired, ann.ID, model.ArticleWrite{Title: "t", URL: "https://example.org", Lang: "fr"}, "published"); err != nil {
		t.Fatal(err)
	}
	for _, r := range [][3]uuid.UUID{{ann.ID, bob.ID, c.kept}, {ann.ID, bob.ID, c.retired}, {bob.ID, ann.ID, c.retired}} {
		if _, err := st.CreateRecommendation(ctx, r[0], r[1], r[2], ""); err != nil {
			t.Fatal(err)
		}
	}
	report, err := st.CreateProposal(ctx, ann.ID, model.ProposalInput{Kind: model.ProposalReport, Title: "r", Description: "d", ItemID: &c.retired})
	if err != nil {
		t.Fatal(err)
	}
	// Two proposals on the duplicate: one alone, submitted; one that also changes the kept item.
	export := func(items []uuid.UUID, rels ...model.ExportRelation) *model.CatalogExport {
		e := &model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion, Relations: rels}
		for _, id := range items {
			e.Items = append(e.Items, model.ExportItem{ID: id, ItemTypeID: c.itemType, Attributes: json.RawMessage(`{"a":9}`)})
		}
		return e
	}
	fresh := uuid.New()
	alone, err := st.CreateProposal(ctx, ann.ID, model.ProposalInput{Kind: model.ProposalCatalog, Title: "p", Payload: export([]uuid.UUID{c.retired},
		model.ExportRelation{ID: double, RelationTypeID: c.relType, SourceItemID: c.retired, TargetItemID: c.other, Attributes: json.RawMessage(`{"n":7}`)},
		model.ExportRelation{ID: fresh, RelationTypeID: c.relType, SourceItemID: c.other, TargetItemID: c.retired, Attributes: json.RawMessage(`{}`)},
		model.ExportRelation{ID: uuid.New(), RelationTypeID: c.relType, SourceItemID: c.retired, TargetItemID: c.kept, Attributes: json.RawMessage(`{}`)})})
	if err != nil {
		t.Fatal(err)
	}
	base, err := st.EntitySnapshot(ctx, []uuid.UUID{c.retired}, []uuid.UUID{double})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.SubmitProposal(ctx, alone.ID, base); err != nil {
		t.Fatal(err)
	}
	both, err := st.CreateProposal(ctx, ann.ID, model.ProposalInput{Kind: model.ProposalCatalog, Title: "b", Payload: export([]uuid.UUID{c.retired, c.kept})})
	if err != nil {
		t.Fatal(err)
	}
	var dated string
	reviewDate := `SELECT max(updated_at)::text FROM reviews WHERE body = 'bob new'`
	if err := conn.QueryRow(ctx, reviewDate).Scan(&dated); err != nil {
		t.Fatal(err)
	}

	actx := store.WithActor(ctx, store.Actor{UserID: admin.ID})
	dry, err := st.MergeItems(actx, c.kept, model.ItemMerge{ItemID: c.retired, DryRun: true}, noCheck)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.GetItem(ctx, c.retired); err != nil {
		t.Fatalf("a dry run writes nothing: %v", err)
	}
	if _, err := st.MergedInto(ctx, c.retired); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("not merged yet: %v", err)
	}
	rep, err := st.MergeItems(actx, c.kept, model.ItemMerge{ItemID: c.retired}, noCheck)
	if err != nil {
		t.Fatal(err)
	}
	dry.DryRun = false
	a, _ := json.Marshal(dry)
	b, _ := json.Marshal(rep)
	if string(a) != string(b) {
		t.Errorf("dry run and merge differ:\n%s\n%s", a, b)
	}
	want := model.ItemMergeReport{RelationsMoved: 2, RelationsMerged: 1, RelationsRemoved: 1, Lots: 1, ReviewsMoved: 2, ReviewsRemoved: 2,
		Articles: 1, Recommendations: 1, Proposals: 3}
	got := *rep
	got.KeptID, got.RetiredID, got.Attributes, got.Conflicts, got.ReviewAuthors = uuid.Nil, uuid.Nil, nil, nil, nil
	if gj, wj := mustJSON(t, got), mustJSON(t, want); gj != wj {
		t.Errorf("report %s\nwant   %s", gj, wj)
	}
	if !slices.Equal(rep.Conflicts, []string{"a"}) || len(rep.ReviewAuthors) != 2 || !slices.Contains(rep.ReviewAuthors, ann.ID) || !slices.Contains(rep.ReviewAuthors, bob.ID) {
		t.Errorf("conflicts %v, review authors %v", rep.Conflicts, rep.ReviewAuthors)
	}

	it, err := st.GetItem(ctx, c.kept)
	if err != nil || string(it.Attributes) != `{"a": 1, "b": 3}` || len(it.Tags) != 2 {
		t.Errorf("kept: %v %s %v", err, it.Attributes, it.Tags)
	}
	if _, err := st.GetItem(ctx, c.retired); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("the duplicate is gone: %v", err)
	}
	for what, n := range map[string]int{
		`SELECT count(*) FROM item_relations WHERE id = '` + same.String() + `' AND attributes = '{"n":1,"m":5}'`:                1,
		`SELECT count(*) FROM item_relations WHERE id = '` + double.String() + `'`:                                               0,
		`SELECT count(*) FROM item_relations WHERE id = '` + moved.String() + `' AND source_item_id = '` + c.kept.String() + `'`: 1,
		`SELECT count(*) FROM item_relations`:                                                                                   3,
		`SELECT count(*) FROM collection_items WHERE item_id = '` + c.kept.String() + `'`:                                       2,
		`SELECT count(*) FROM gift_reservations WHERE item_id = '` + c.kept.String() + `'`:                                      1,
		`SELECT count(*) FROM recommendations WHERE item_id = '` + c.kept.String() + `'`:                                        2,
		`SELECT count(*) FROM item_articles WHERE item_id = '` + c.kept.String() + `'`:                                          1,
		`SELECT count(*) FROM reviews WHERE body IN ('ann new', 'bob new', 'only one') AND item_id = '` + c.kept.String() + `'`: 3,
		`SELECT count(*) FROM reviews WHERE body IN ('ann old', 'bob old')`:                                                     0,
		`SELECT count(*) FROM reviews WHERE body = 'ann new' AND context_item_id IS NULL`:                                       1,
		`SELECT count(*) FROM reviews WHERE body = 'elsewhere' AND context_item_id = '` + c.kept.String() + `'`:                 1,
	} {
		if got := count(t, conn, what); got != n {
			t.Errorf("%s: %d, want %d", what, got, n)
		}
	}
	var after string
	if err := conn.QueryRow(ctx, reviewDate).Scan(&after); err != nil || after != dated {
		t.Errorf("a review that follows keeps its date: %s then %s (%v)", dated, after, err)
	}

	if p, _ := st.GetProposal(ctx, report.ID); p.ItemID == nil || *p.ItemID != c.kept {
		t.Errorf("report: %+v", p.ItemID)
	}
	p, _ := st.GetProposal(ctx, alone.ID)
	if len(p.Payload.Items) != 1 || p.Payload.Items[0].ID != c.kept || string(p.Base.Items[c.kept]) != `{"a": 2, "b": 3}` || len(p.Base.Items) != 1 {
		t.Errorf("proposal items: %+v base %v", p.Payload.Items, p.Base.Items)
	}
	if r := p.Payload.Relations; len(r) != 2 || r[0].ID != same || r[0].SourceItemID != c.kept || r[1].ID != fresh || r[1].TargetItemID != c.kept ||
		len(p.Base.Relations) != 1 || p.Base.Relations[same] == nil {
		t.Errorf("proposal relations: %+v base %v", r, p.Base.Relations)
	}
	if b, _ := st.GetProposal(ctx, both.ID); len(b.Payload.Items) != 1 || b.Payload.Items[0].ID != c.kept {
		t.Errorf("proposal on both: %+v", b.Payload.Items)
	}
	seen, err := st.EntitySnapshot(ctx, []uuid.UUID{c.kept}, []uuid.UUID{same, fresh})
	if err != nil {
		t.Fatal(err)
	}
	if rep, err := st.AcceptCatalogProposal(ctx, alone.ID, admin.ID, p.Payload, seen, ""); err != nil || !rep.Applied {
		t.Errorf("the proposal is still acceptable: %v %+v", err, rep)
	}

	// History: the merge, by whom, and what the duplicate said.
	h, err := st.GetItemHistory(ctx, c.kept)
	if err != nil {
		t.Fatal(err)
	}
	i := slices.IndexFunc(h.Entries, func(e model.HistoryEntry) bool { return e.Kind == model.HistoryMerged })
	if i < 0 {
		t.Fatalf("no merged entry: %+v", h.Entries)
	}
	e := h.Entries[i]
	if e.EntityID != c.retired || string(e.Before) != `{"a": 2, "b": 3}` || e.Origin != store.OriginMerge || e.OriginRef == nil ||
		*e.OriginRef != c.kept.String() || e.UserID == nil || *e.UserID != admin.ID || e.Relation != nil {
		t.Errorf("merged entry: %+v", e)
	}
	if !slices.ContainsFunc(h.Entries, func(e model.HistoryEntry) bool {
		return e.Kind == "item" && e.Origin == store.OriginMerge && e.OriginRef != nil && *e.OriginRef == c.retired.String()
	}) {
		t.Error("the completed attributes are a version of the kept item")
	}

	// Merging again: the first address follows.
	if _, err := st.MergeItems(actx, c.other, model.ItemMerge{ItemID: c.kept, Attributes: json.RawMessage(`{"a":4}`)}, noCheck); err != nil {
		t.Fatal(err)
	}
	if to, err := st.MergedInto(ctx, c.retired); err != nil || to != c.other {
		t.Errorf("chain: %v %v", to, err)
	}
	if it, _ := st.GetItem(ctx, c.other); string(it.Attributes) != `{"a": 4}` {
		t.Errorf("chosen attributes: %s", it.Attributes)
	}
}

func mustJSON(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestMergeItems_Refusals(t *testing.T) {
	c := newMergeCatalog(t, s)
	stranger := newOwnCatalog(t, `{"type":"object"}`)
	refused := errors.New("refused")
	for name, k := range map[string]struct {
		kept, retired uuid.UUID
		check         error
		want          error
	}{
		"unknown duplicate": {c.kept, uuid.New(), nil, store.ErrNotFound},
		"unknown kept":      {uuid.New(), c.retired, nil, store.ErrNotFound},
		"another type":      {c.kept, stranger.a.ID, nil, store.ErrMergeTypes},
		"invalid":           {c.kept, c.retired, refused, refused},
	} {
		_, err := s.MergeItems(ctx, k.kept, model.ItemMerge{ItemID: k.retired}, func(_, _ json.RawMessage) error { return k.check })
		if !errors.Is(err, k.want) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if _, err := s.GetItem(ctx, c.retired); err != nil {
		t.Errorf("a refused merge writes nothing: %v", err)
	}
}

// Two admins merge the same pair, each in their direction: one record stays.
func TestMergeItems_Concurrent(t *testing.T) {
	for range 10 {
		c := newMergeCatalog(t, s)
		errs := make([]error, 2)
		var wg sync.WaitGroup
		for i, pair := range [][2]uuid.UUID{{c.kept, c.retired}, {c.retired, c.kept}} {
			wg.Go(func() {
				_, errs[i] = s.MergeItems(ctx, pair[0], model.ItemMerge{ItemID: pair[1]}, noCheck)
			})
		}
		wg.Wait()
		if (errs[0] == nil) == (errs[1] == nil) || (errs[0] != nil && !errors.Is(errs[0], store.ErrNotFound)) || (errs[1] != nil && !errors.Is(errs[1], store.ErrNotFound)) {
			t.Fatalf("one succeeds, the other finds nothing: %v", errs)
		}
	}
}

// Audit Q-050: a draft on the duplicate becomes a change of the kept item. Its snapshot was only taken at the
// submission, on the kept item: the values of the duplicate passed for a change wanted by the author. It is compared
// to what the author read, the duplicate, whatever is submitted after.
func TestMergeItems_DraftKeepsWhatItsAuthorRead(t *testing.T) {
	c := newMergeCatalog(t, s)
	read, kept := c.item(t, s, `{"a":2,"b":3}`, "old"), c.item(t, s, `{"a":1}`, "new")
	c.relate(t, s, kept, c.other, `{"n":1}`)
	double := c.relate(t, s, read, c.other, `{"n":2}`)
	alone := c.item(t, s, `{"a":7}`)
	author := member(t, s, "merge_draft", model.RoleUser)
	rel := model.ExportRelation{ID: double, RelationTypeID: c.relType, SourceItemID: read, TargetItemID: c.other, Attributes: json.RawMessage(`{"n":2,"m":1}`)}
	change := func(id uuid.UUID, attrs string) model.ExportItem {
		return model.ExportItem{ID: id, ItemTypeID: c.itemType, Attributes: json.RawMessage(attrs), Tags: []string{"old", "mine"}}
	}
	draft := func(items ...model.ExportItem) *model.Proposal {
		t.Helper()
		p, err := s.CreateProposal(ctx, author.ID, model.ProposalInput{Kind: model.ProposalCatalog, Title: "d",
			Payload: &model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion, Items: items, Relations: []model.ExportRelation{rel}}})
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	one, both := draft(change(read, `{"a":2,"b":4}`), change(alone, `{"a":8}`)), draft(change(read, `{}`), change(kept, `{"a":5}`))
	if _, err := s.MergeItems(ctx, kept, model.ItemMerge{ItemID: read}, noCheck); err != nil {
		t.Fatal(err)
	}

	submit := func(p *model.Proposal) *model.Proposal {
		t.Helper()
		p, err := s.GetProposal(ctx, p.ID)
		if err != nil {
			t.Fatal(err)
		}
		var items, rels []uuid.UUID
		for _, it := range p.Payload.Items {
			items = append(items, it.ID)
		}
		for _, r := range p.Payload.Relations {
			rels = append(rels, r.ID)
		}
		now, err := s.EntitySnapshot(ctx, items, rels)
		if err != nil {
			t.Fatal(err)
		}
		if p, err = s.SubmitProposal(ctx, p.ID, now); err != nil {
			t.Fatal(err)
		}
		return p
	}
	check := func(when string, p *model.Proposal, item uuid.UUID) {
		t.Helper()
		if len(p.Base.Items) != 2 || string(p.Base.Items[item]) != `{"a": 2, "b": 3}` || !slices.Equal(p.Base.Tags[item], []string{"old"}) {
			t.Errorf("%s: items %s, tags %v", when, p.Base.Items, p.Base.Tags)
		}
		if string(p.Base.Items[alone]) != `{"a": 7}` {
			t.Errorf("%s: an item no merge touched: %s", when, p.Base.Items[alone])
		}
		if r := p.Payload.Relations[0]; len(p.Base.Relations) != 1 || r.ID == double || string(p.Base.Relations[r.ID]) != `{"n": 2}` {
			t.Errorf("%s: relation %s, snapshot %s", when, r.ID, p.Base.Relations)
		}
	}
	check("submitted", submit(one), kept)
	// Sent back, then the kept item is merged in its turn: the snapshot follows, and stays at the next submission.
	if _, err := s.ReviewProposal(ctx, one.ID, model.ProposalChangesRequested, author.ID, "?"); err != nil {
		t.Fatal(err)
	}
	last := c.item(t, s, `{}`)
	if _, err := s.MergeItems(ctx, last, model.ItemMerge{ItemID: kept}, noCheck); err != nil {
		t.Fatal(err)
	}
	check("submitted again", submit(one), last)
	// A proposal that already changed the kept item has nothing of the duplicate left.
	if p := submit(both); len(p.Base.Items) != 1 || string(p.Base.Items[last]) != `{"a": 1, "b": 3}` {
		t.Errorf("proposal on both: %s", p.Base.Items)
	}
}

// A file older than the merge does not bring the duplicate back: its relations
// and lots go to the item that replaced it.
func TestImportAfterMerge(t *testing.T) {
	conn := schemaConn(t)
	c := newMergeCatalog(t, s)
	third := c.item(t, s, `{}`)
	c.relate(t, s, c.kept, c.other, `{}`)
	double := c.relate(t, s, c.retired, c.other, `{}`)
	between := c.relate(t, s, c.retired, c.kept, `{}`)
	owner := member(t, s, "merge_import", model.RoleUser)
	two := 2
	col := ownCollection(t, owner.ID, ownershipType)
	if _, err := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: c.retired, Quantity: &two}); err != nil {
		t.Fatal(err)
	}
	file := collectionFile(t, s, col.ID)
	if _, err := s.MergeItems(ctx, c.kept, model.ItemMerge{ItemID: c.retired}, noCheck); err != nil {
		t.Fatal(err)
	}

	fresh := uuid.New()
	rel := func(id, from, to uuid.UUID) model.ExportRelation {
		return model.ExportRelation{ID: id, RelationTypeID: c.relType, SourceItemID: from, TargetItemID: to, Attributes: json.RawMessage(`{}`)}
	}
	rep, err := s.ImportCatalog(ctx, &model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion,
		Items:     []model.ExportItem{{ID: c.retired, ItemTypeID: c.itemType, Attributes: json.RawMessage(`{"back":true}`)}},
		Relations: []model.ExportRelation{rel(double, c.retired, c.other), rel(between, c.retired, c.kept), rel(fresh, third, c.retired)},
	}, false)
	if err != nil || !rep.Applied {
		t.Fatalf("import: %v %+v", err, rep)
	}
	if _, err := s.GetItem(ctx, c.retired); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("the duplicate is back: %v", err)
	}
	if n := count(t, conn, `SELECT count(*) FROM item_relations WHERE relation_type_id = $1`, c.relType); n != 2 {
		t.Errorf("relations: %d, want 2", n)
	}
	if n := count(t, conn, `SELECT count(*) FROM item_relations WHERE id = $1 AND target_item_id = $2`, fresh, c.kept); n != 1 {
		t.Error("the new relation goes to the kept item")
	}

	if rep, err := s.ImportCollection(ctx, owner.ID, file, false); err != nil || !rep.Applied {
		t.Fatalf("collection: %v %+v", err, rep)
	}
	if n := count(t, conn, `SELECT COALESCE(sum(quantity), 0) FROM collection_items WHERE collection_id = $1 AND item_id = $2`, col.ID, c.kept); n != 2 {
		t.Errorf("copies of the kept item: %d, want 2", n)
	}
}

// Audit Q-038: the date of a review is the one of its author. Moderating it, closing its thread or following the edition
// it names does not change it, so a merge keeps the review written last.
func TestReviewDate_OnlyItsAuthorChangesIt(t *testing.T) {
	st := freshStore(t, "colec_test_review_date")
	c := newMergeCatalog(t, st)
	admin, _ := st.CreateUser(ctx, unique("adm"), unique("a")+"@example.org", "x", model.RoleAdmin)
	ann, _ := st.CreateUser(ctx, unique("ann"), unique("n")+"@example.org", "x", model.RoleUser)
	write := func(item uuid.UUID, body string) *model.Review {
		t.Helper()
		rv, err := st.PutReview(ctx, item, ann.ID, model.ReviewWrite{Rating: 5, Body: body, Lang: "fr", Visibility: "public", ContextItemID: &c.other})
		if err != nil {
			t.Fatal(err)
		}
		return rv
	}
	old := write(c.retired, "old")
	recent := write(c.kept, "recent")
	article, err := st.CreateArticle(ctx, c.kept, ann.ID, model.ArticleWrite{Title: "t", URL: "https://example.org", Lang: "fr"}, "published")
	if err != nil {
		t.Fatal(err)
	}

	for _, action := range []string{model.ModerationHide, model.ModerationRestore, model.ModerationHide} {
		for kind, id := range map[string]uuid.UUID{model.ReportTargetReview: old.ID, model.ReportTargetArticle: article.ID} {
			if _, err := st.Moderate(ctx, kind, id, admin.ID, action, "reason", model.GroundTerms); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := st.SetReviewCommentsClosed(ctx, old.ID, ann.ID, true); err != nil {
		t.Fatal(err)
	}
	if got, err := st.GetArticle(ctx, article.ID); err != nil || !got.UpdatedAt.Equal(article.UpdatedAt) {
		t.Errorf("article: %v, %s then %s", err, article.UpdatedAt, got.UpdatedAt)
	}
	if got, err := st.GetReview(ctx, old.ID); err != nil || !got.UpdatedAt.Equal(old.UpdatedAt) {
		t.Errorf("review: %v, %s then %s", err, old.UpdatedAt, got.UpdatedAt)
	}
	if _, err := st.MergeItems(ctx, c.kept, model.ItemMerge{ItemID: c.retired}, noCheck); err != nil {
		t.Fatal(err)
	}
	if got, err := st.GetReview(ctx, recent.ID); err != nil || got.Body != "recent" {
		t.Errorf("the merge keeps the review written last: %v %+v", err, got)
	}
	if rv := write(c.kept, "again"); !rv.UpdatedAt.After(recent.UpdatedAt) {
		t.Errorf("its author changes it: %s then %s", recent.UpdatedAt, rv.UpdatedAt)
	}
}
