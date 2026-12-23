//go:build integration

// Integration tests against a real PostgreSQL. They prepare a template
// database (colec_test_seed: migrations and seed) next to the one given by
// DATABASE_URL, copy it into the database the tests share (colec_test), and
// drop both at the end. A test that counts what the seed holds takes a copy of
// its own (seededStore): the tests that write in the shared database leave
// types, items and loans behind, in an order -shuffle changes.
//
//	cd server && go test -tags integration -shuffle=on ./internal/store/
package store_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/dbmigrate"
	"github.com/shinsaber/colec/internal/itemquery"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

const (
	testDBName    = "colec_test"
	seedDBName    = "colec_test_seed"
	migrationsDir = "../../../db/migrations"
	seedFile      = "../../../db/seed.sql"
)

// Seed identifiers (db/seed.sql).
var (
	adminUser     = uuid.MustParse("a0000000-0000-0000-0000-000000000001")
	shinsaberUser = uuid.MustParse("a0000000-0000-0000-0000-000000000002")
	typeSerie     = uuid.MustParse("b0000000-0000-0000-0000-000000000001")
	typeSaison    = uuid.MustParse("b0000000-0000-0000-0000-000000000003")
	typeEpisode   = uuid.MustParse("b0000000-0000-0000-0000-000000000004")
	rtEditeEn     = uuid.MustParse("c0000000-0000-0000-0000-000000000004")
	rtInclutEp    = uuid.MustParse("c0000000-0000-0000-0000-000000000005")
	itemSerie     = uuid.MustParse("e0000000-0000-0000-0000-000000000001")
	itemDiffusion = uuid.MustParse("e0000000-0000-0000-0000-000000000002")
	itemSaison1   = uuid.MustParse("e0000000-0000-0000-0000-000000000003")
	itemPilot     = uuid.MustParse("e0000000-0000-0000-0000-000000000010")
	itemDVD       = uuid.MustParse("e0000000-0000-0000-0000-000000000020")
	colMesDVDs    = uuid.MustParse("f0000000-0000-0000-0000-000000000001")
)

var (
	ctx = context.Background()
	s   *store.PgStore
	// baseURL is the DATABASE_URL the test databases are created next to.
	baseURL string
)

func TestMain(m *testing.M) {
	base := os.Getenv("DATABASE_URL")
	if base == "" {
		base = "postgres://colec:colec@localhost:5432/colec?sslmode=disable"
	}
	baseURL = base
	u, err := url.Parse(base)
	if err != nil {
		fmt.Fprintln(os.Stderr, "DATABASE_URL:", err)
		os.Exit(1)
	}
	u.Path = "/" + testDBName
	testURL := u.String()
	u.Path = "/" + seedDBName
	seedURL := u.String()

	admin, err := pgx.Connect(ctx, base)
	if err != nil {
		fmt.Fprintln(os.Stderr, "connect (is PostgreSQL running? pg-start):", err)
		os.Exit(1)
	}
	for _, name := range []string{testDBName, seedDBName} {
		if _, err := admin.Exec(ctx, "DROP DATABASE IF EXISTS "+name); err != nil {
			fmt.Fprintln(os.Stderr, "drop:", err)
			os.Exit(1)
		}
	}
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+seedDBName); err != nil {
		fmt.Fprintln(os.Stderr, "create:", err)
		os.Exit(1)
	}

	code := func() int {
		if err := prepareSeed(seedURL); err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
		if _, err := admin.Exec(ctx, "CREATE DATABASE "+testDBName+" TEMPLATE "+seedDBName); err != nil {
			fmt.Fprintln(os.Stderr, "create:", err)
			return 1
		}
		s, err = store.NewPgStore(ctx, testURL)
		if err != nil {
			fmt.Fprintln(os.Stderr, "store:", err)
			return 1
		}
		defer s.Close()
		return m.Run()
	}()

	for _, name := range []string{testDBName, seedDBName} {
		_, _ = admin.Exec(ctx, "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
	}
	_ = admin.Close(ctx)
	os.Exit(code)
}

// prepareSeed fills the template database: migrations, the domain packages
// seed.sql uses (P3-0), then the demonstration data. Its store is closed on
// return: PostgreSQL copies a template only when nobody is connected to it.
func prepareSeed(dbURL string) error {
	if err := dbmigrate.Migrate(ctx, dbURL, migrationsDir); err != nil {
		return fmt.Errorf("migrate: %w", err)
	}
	st, err := store.NewPgStore(ctx, dbURL)
	if err != nil {
		return fmt.Errorf("store: %w", err)
	}
	defer st.Close()
	if _, err := st.InstallDomains(ctx, "collections", "tv"); err != nil {
		return fmt.Errorf("domains: %w", err)
	}
	if err := dbmigrate.Seed(ctx, dbURL, seedFile); err != nil {
		return fmt.Errorf("seed: %w", err)
	}
	return nil
}

// createDatabase creates the database name, empty or copied from template
// when one is given, and drops it at the end of the test; it returns its URL.
func createDatabase(t *testing.T, name, template string) string {
	t.Helper()
	admin, err := pgx.Connect(ctx, baseURL)
	if err != nil {
		t.Fatal(err)
	}
	create := "CREATE DATABASE " + name
	if template != "" {
		create += " TEMPLATE " + template
	}
	_, _ = admin.Exec(ctx, "DROP DATABASE IF EXISTS "+name)
	if _, err := admin.Exec(ctx, create); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = admin.Exec(ctx, "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
		_ = admin.Close(ctx)
	})
	u, _ := url.Parse(baseURL)
	u.Path = "/" + name
	return u.String()
}

// migrationsBefore copies the migrations numbered below version into a
// directory: an instance deployed before the migration under test.
func migrationsBefore(t *testing.T, version string) string {
	t.Helper()
	dir := t.TempDir()
	files, err := filepath.Glob(filepath.Join(migrationsDir, "*.sql"))
	if err != nil || len(files) == 0 {
		t.Fatalf("migrations: %d files, %v", len(files), err)
	}
	for _, f := range files {
		if base := filepath.Base(f); base < version {
			raw, err := os.ReadFile(f)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, base), raw, 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
	return dir
}

// seededStore gives a test a copy of the seeded database of its own, for a
// test that counts what the seed holds: whatever the other tests wrote in the
// shared one, in whatever order they ran, it sees the seed alone.
func seededStore(t *testing.T, name string) *store.PgStore {
	t.Helper()
	st, err := store.NewPgStore(ctx, createDatabase(t, name, seedDBName))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(st.Close)
	return st
}

func TestPing(t *testing.T) {
	if err := s.Ping(ctx); err != nil {
		t.Fatal(err)
	}
}

// --- Graph ---

func TestGraph_MultiPath(t *testing.T) {
	g, err := s.GetItemGraph(ctx, itemPilot, 2, 500, nil)
	if err != nil {
		t.Fatal(err)
	}
	if g.Root.ID != itemPilot || g.Root.Label != "Chute libre" { // x-label "{title}", in French
		t.Fatalf("root = %+v", g.Root)
	}
	if g.Truncated {
		t.Error("unexpected truncation")
	}
	depths := map[uuid.UUID]int{}
	for _, n := range g.Nodes {
		depths[n.ID] = n.Depth
	}
	// Pilot is reached through Saison 1 AND through the DVD, both from the series.
	want := map[uuid.UUID]int{itemSaison1: -1, itemDVD: -1, itemSerie: -2}
	for id, d := range want {
		if got, ok := depths[id]; !ok || got != d {
			t.Errorf("node %s: depth %d (found %v), want %d", id, got, ok, d)
		}
	}
	if len(g.Nodes) != 3 {
		t.Errorf("expected 3 nodes, got %d", len(g.Nodes))
	}
	incoming := 0
	for _, e := range g.Edges {
		if e.TargetID == itemPilot {
			incoming++
		}
	}
	if incoming != 2 {
		t.Errorf("Pilot must have 2 incoming edges (Saison + DVD), got %d", incoming)
	}
}

func TestGraph_DepthAndFilter(t *testing.T) {
	g, err := s.GetItemGraph(ctx, itemSerie, 1, 500, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(g.Nodes) != 4 { // Broadcaster, two seasons, DVD
		t.Errorf("depth 1 from Serie: expected 4 nodes, got %d", len(g.Nodes))
	}
	for _, n := range g.Nodes {
		if n.Depth != 1 {
			t.Errorf("node %s depth %d, want 1", n.Label, n.Depth)
		}
	}

	only, err := s.GetItemGraph(ctx, itemSerie, 5, 500, []uuid.UUID{rtEditeEn, rtInclutEp})
	if err != nil {
		t.Fatal(err)
	}
	for _, n := range only.Nodes {
		if n.Type == "Broadcaster" || n.Type == "Season" {
			t.Errorf("relation filter ignored: reached %s", n.Type)
		}
	}
	if len(only.Nodes) != 4 { // DVD + 3 episodes
		t.Errorf("filtered graph: expected 4 nodes, got %d", len(only.Nodes))
	}
}

func TestGraph_Truncated(t *testing.T) {
	g, err := s.GetItemGraph(ctx, itemSerie, 5, 2, nil)
	if err != nil {
		t.Fatal(err)
	}
	if !g.Truncated {
		t.Error("expected truncated with maxNodes=2")
	}
	if len(g.Nodes) != 1 {
		t.Errorf("expected 1 node besides root, got %d", len(g.Nodes))
	}
}

func TestGraph_NotFound(t *testing.T) {
	if _, err := s.GetItemGraph(ctx, uuid.New(), 2, 500, nil); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

// --- Items ---

func TestListItems_Filters(t *testing.T) {
	st := seededStore(t, "colec_test_list_items")
	pg := model.Pagination{Page: 1, PerPage: 20}

	byType, total, err := st.ListItems(ctx, pg, store.ItemFilters{ItemTypeID: &typeSerie})
	if err != nil || total != 1 || len(byType) != 1 || byType[0].ID != itemSerie {
		t.Fatalf("type filter: %d items, total %d, err %v", len(byType), total, err)
	}
	if byType[0].ItemType == nil || byType[0].ItemType.Name != "Series" {
		t.Error("item type must be embedded")
	}

	_, total, err = st.ListItems(ctx, pg, store.ItemFilters{Search: "breaking bad"})
	if err != nil || total != 2 { // the series and the DVD box set
		t.Errorf("search: total %d, err %v", total, err)
	}

	// A search without any letter or digit carries no term: no filter.
	_, total, err = st.ListItems(ctx, pg, store.ItemFilters{Search: "%"})
	if err != nil || total != 8 {
		t.Errorf("search %%: total %d, err %v", total, err)
	}

	tagged, total, err := st.ListItems(ctx, pg, store.ItemFilters{Tag: "DRAMA"})
	if err != nil || total != 1 || tagged[0].ID != itemSerie {
		t.Errorf("tag filter (case-insensitive): total %d, err %v", total, err)
	}
	if len(tagged[0].Tags) != 3 { // drama, thriller, crime
		t.Errorf("tags must be loaded, got %v", tagged[0].Tags)
	}

	page, total, err := st.ListItems(ctx, model.Pagination{Page: 1, PerPage: 3}, store.ItemFilters{Sort: "-created_at"})
	if err != nil || total != 8 || len(page) != 3 {
		t.Errorf("pagination: %d items, total %d, err %v", len(page), total, err)
	}
}

func TestItem_CreateUpdateDeleteCascade(t *testing.T) {
	item, err := s.CreateItem(ctx, model.ItemCreate{
		ItemTypeID: typeEpisode,
		Attributes: json.RawMessage(`{"number": 99, "title": "Temporaire", "duration": 1}`),
		Tags:       []string{"drama", "new-tag"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(item.Tags) != 2 {
		t.Errorf("expected 2 tags, got %v", item.Tags)
	}

	rel, err := s.CreateRelation(ctx, model.ItemRelationCreate{
		RelationTypeID: rtInclutEp, SourceItemID: itemDVD, TargetItemID: item.ID,
		Attributes: json.RawMessage(`{"disc": 9, "track": 9}`),
	})
	if err != nil {
		t.Fatal(err)
	}

	noTags := []string{}
	updated, err := s.UpdateItem(ctx, item.ID, model.ItemUpdate{
		Attributes: json.RawMessage(`{"number": 99, "title": "Renommé"}`),
		Tags:       &noTags,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(updated.Attributes), "Renommé") || len(updated.Tags) != 0 {
		t.Errorf("update not applied: %s / %v", updated.Attributes, updated.Tags)
	}

	if err := s.DeleteItem(ctx, item.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetItem(ctx, item.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("item still readable after delete: %v", err)
	}
	if _, err := s.GetRelation(ctx, rel.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("relation must be cascaded on item delete: %v", err)
	}
	if err := s.DeleteItem(ctx, item.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("second delete: expected ErrNotFound, got %v", err)
	}
}

func TestItem_UnknownType(t *testing.T) {
	_, err := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: uuid.New(), Attributes: json.RawMessage(`{}`)})
	if !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("expected ErrNotFound for unknown item type, got %v", err)
	}
}

// --- Relations ---

func TestRelation_Conflicts(t *testing.T) {
	_, err := s.CreateRelation(ctx, model.ItemRelationCreate{
		RelationTypeID: rtEditeEn, SourceItemID: itemSerie, TargetItemID: itemDVD, Attributes: json.RawMessage(`{}`),
	})
	if !errors.Is(err, store.ErrConflict) {
		t.Errorf("duplicate relation: expected ErrConflict, got %v", err)
	}
	_, err = s.CreateRelation(ctx, model.ItemRelationCreate{
		RelationTypeID: rtEditeEn, SourceItemID: itemSerie, TargetItemID: uuid.New(), Attributes: json.RawMessage(`{}`),
	})
	if !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown target: expected ErrNotFound, got %v", err)
	}

	rels, err := s.ListItemRelations(ctx, itemPilot, nil)
	if err != nil || len(rels) != 2 {
		t.Errorf("Pilot relations: %d, err %v", len(rels), err)
	}
	rels, err = s.ListItemRelations(ctx, itemPilot, &rtInclutEp)
	if err != nil || len(rels) != 1 {
		t.Errorf("Pilot relations filtered: %d, err %v", len(rels), err)
	}
}

// --- Relation types ---

func TestRelationType_Junctions(t *testing.T) {
	rt, err := s.CreateRelationType(ctx, model.RelationTypeCreate{
		Name:              "test_junctions",
		SourceItemTypeIDs: []uuid.UUID{typeSerie},
		TargetItemTypeIDs: []uuid.UUID{typeEpisode},
		AttributesSchema:  json.RawMessage(`{}`),
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(rt.SourceItemTypeIDs) != 1 || len(rt.TargetItemTypeIDs) != 1 {
		t.Fatalf("junctions not loaded: %+v", rt)
	}

	updated, err := s.UpdateRelationType(ctx, rt.ID, model.RelationTypeUpdate{
		SourceItemTypeIDs: []uuid.UUID{typeSerie, typeSaison},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(updated.SourceItemTypeIDs) != 2 || len(updated.TargetItemTypeIDs) != 1 {
		t.Errorf("junctions after update: %d sources, %d targets", len(updated.SourceItemTypeIDs), len(updated.TargetItemTypeIDs))
	}

	bySource, _, err := s.ListRelationTypes(ctx, model.Pagination{Page: 1, PerPage: 50}, &typeSaison, nil)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, r := range bySource {
		if r.ID == rt.ID {
			found = true
		}
	}
	if !found {
		t.Error("ListRelationTypes(source=Saison) must include the updated type")
	}

	if _, err := s.CreateRelationType(ctx, model.RelationTypeCreate{Name: "test_junctions"}); !errors.Is(err, store.ErrConflict) {
		t.Errorf("duplicate name: expected ErrConflict, got %v", err)
	}
	if _, err := s.UpdateRelationType(ctx, rt.ID, model.RelationTypeUpdate{SourceItemTypeIDs: []uuid.UUID{uuid.New()}}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item type in junction: expected ErrNotFound, got %v", err)
	}
	if err := s.DeleteRelationType(ctx, rt.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteRelationType(ctx, rtInclutEp); !errors.Is(err, store.ErrConflict) {
		t.Errorf("deleting a relation type still in use: expected ErrConflict, got %v", err)
	}
}

// --- Collections ---

func TestCollections(t *testing.T) {
	mine, err := s.ListItemCollections(ctx, shinsaberUser, itemSerie)
	if err != nil || len(mine) != 1 || mine[0].Collection.Name != "Séries vues" {
		t.Errorf("memberships for owner: %+v, err %v", mine, err)
	}
	other, err := s.ListItemCollections(ctx, adminUser, itemSerie)
	if err != nil || len(other) != 0 {
		t.Errorf("memberships must be filtered by user: %+v, err %v", other, err)
	}

	_, total, err := s.ListCollections(ctx, adminUser, model.Pagination{Page: 1, PerPage: 20}, nil)
	if err != nil || total != 0 {
		t.Errorf("admin has no collection in the seed: total %d, err %v", total, err)
	}
	cols, total, err := s.ListCollections(ctx, shinsaberUser, model.Pagination{Page: 1, PerPage: 20}, nil)
	if err != nil || total != 2 {
		t.Fatalf("shinsaber collections: total %d, err %v", total, err)
	}
	for _, c := range cols {
		if c.ItemCount != 1 {
			t.Errorf("collection %s: item_count %d, want 1", c.Name, c.ItemCount)
		}
	}

	items, total, err := s.ListCollectionItems(ctx, colMesDVDs, model.Pagination{Page: 1, PerPage: 20}, store.CollectionItemFilters{})
	if err != nil || total != 1 || items[0].Item == nil || items[0].Item.ID != itemDVD {
		t.Errorf("collection items: total %d, err %v", total, err)
	}
}

// --- Refresh tokens ---

func TestRefreshTokens(t *testing.T) {
	hash := strings.Repeat("a", 64)
	if err := s.CreateRefreshToken(ctx, shinsaberUser, hash, time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	userID, err := s.ConsumeRefreshToken(ctx, hash)
	if err != nil || userID != shinsaberUser {
		t.Fatalf("consume: %s, %v", userID, err)
	}
	if _, err := s.ConsumeRefreshToken(ctx, hash); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("second consume (rotation): expected ErrNotFound, got %v", err)
	}

	expired := strings.Repeat("b", 64)
	if err := s.CreateRefreshToken(ctx, shinsaberUser, expired, time.Now().Add(-time.Minute)); err != nil {
		t.Fatal(err)
	}
	if _, err := s.ConsumeRefreshToken(ctx, expired); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("expired token: expected ErrNotFound, got %v", err)
	}
	n, err := s.DeleteExpiredRefreshTokens(ctx)
	if err != nil || n < 1 {
		t.Errorf("purge: %d, %v", n, err)
	}
	if err := s.DeleteRefreshToken(ctx, strings.Repeat("c", 64)); err != nil {
		t.Errorf("deleting an unknown token must not fail: %v", err)
	}
	if err := s.CreateRefreshToken(ctx, uuid.New(), strings.Repeat("d", 64), time.Now().Add(time.Hour)); err == nil {
		t.Error("expected a foreign key error for an unknown user")
	}
}

// --- Users ---

func TestUserByUsername_CaseInsensitive(t *testing.T) {
	for _, name := range []string{"admin", "Admin", "ADMIN"} {
		u, _, err := s.GetUserByUsername(ctx, name)
		if err != nil || u.ID != adminUser || u.Username != "admin" {
			t.Errorf("%s: %+v, %v", name, u, err)
		}
	}

	// Migration 004: two accounts differing only by case are refused.
	u, _ := url.Parse(baseURL)
	u.Path = "/" + testDBName
	conn, err := pgx.Connect(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()
	_, err = conn.Exec(ctx,
		`INSERT INTO users (username, email, password, role) VALUES ('Shinsaber', 'dup@example.org', 'x', 'user')`)
	if err == nil || !strings.Contains(err.Error(), "users_username_lower_key") {
		t.Errorf("expected a unique violation on lower(username), got %v", err)
	}
}

// --- Offline snapshot ---

func TestGetOfflineSnapshot(t *testing.T) {
	snap, err := s.GetOfflineSnapshot(ctx, shinsaberUser)
	if err != nil {
		t.Fatal(err)
	}
	if snap.User.Username != "shinsaber" || len(snap.ItemTypes) == 0 || len(snap.CollectionTypes) == 0 {
		t.Fatalf("snapshot head: %+v", snap.User)
	}
	cols := map[uuid.UUID]bool{}
	for _, c := range snap.Collections {
		if c.UserID != shinsaberUser || c.CollectionType != nil {
			t.Errorf("collection %+v", c)
		}
		cols[c.ID] = true
	}
	items := map[uuid.UUID]bool{}
	for _, it := range snap.Items {
		if items[it.ID] {
			t.Errorf("item %s listed twice", it.ID)
		}
		items[it.ID] = true
	}
	if !cols[colMesDVDs] || !items[itemDVD] || !items[itemSerie] {
		t.Errorf("expected Mes DVDs, the DVD and the series: %d collections, %d items", len(cols), len(items))
	}
	for _, e := range snap.Entries {
		if !cols[e.CollectionID] || !items[e.ItemID] {
			t.Errorf("entry outside the snapshot: %+v", e)
		}
	}
	// Admin has no collection in the seed: empty lists, not null.
	empty, err := s.GetOfflineSnapshot(ctx, adminUser)
	if err != nil || empty.Collections == nil || empty.Items == nil || empty.Entries == nil || len(empty.Items) != 0 {
		t.Errorf("admin: %+v, %v", empty, err)
	}
}

// --- Relation list badge ---

func TestListRelatedItemCollections(t *testing.T) {
	// Series → DVD (released_as) ; the DVD is in shinsaber's « Mes DVDs ».
	got, err := s.ListRelatedItemCollections(ctx, shinsaberUser, itemSerie)
	if err != nil {
		t.Fatal(err)
	}
	var dvd *model.RelatedItemCollections
	for i := range got {
		if got[i].ItemID == itemDVD {
			dvd = &got[i]
		}
	}
	if dvd == nil || len(dvd.Collections) != 1 || dvd.Collections[0].ID != colMesDVDs ||
		!strings.Contains(string(dvd.Collections[0].Attributes), `"condition"`) {
		t.Errorf("shinsaber: %+v", got)
	}
	// Another user's collections are not reported.
	if got, err := s.ListRelatedItemCollections(ctx, adminUser, itemSerie); err != nil || len(got) != 0 {
		t.Errorf("admin: %+v, %v", got, err)
	}
}

// --- Uploads ---

func TestReferencedUploads(t *testing.T) {
	item, err := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: typeSerie, Attributes: json.RawMessage(`{
		"title": "Uploads",
		"images": {"default_image": "/api/v1/uploads/a.jpg", "poster": ["/api/v1/uploads/a.jpg", "http://host/api/v1/uploads/b.png"]}
	}`)})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.DeleteItem(ctx, item.ID) }()
	names, err := s.ReferencedUploads(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(names, "a.jpg") || !slices.Contains(names, "b.png") || slices.Contains(names, "Uploads") {
		t.Errorf("referenced uploads: %v", names)
	}
	if n := len(slices.Compact(slices.Sorted(slices.Values(names)))); n != len(names) {
		t.Errorf("duplicates in %v", names)
	}
}

// --- Item types: display order ---

func TestItemTypes_DisplayOrder(t *testing.T) {
	names := func() []string {
		its, _, err := s.ListItemTypes(ctx, model.Pagination{Page: 1, PerPage: 100})
		if err != nil {
			t.Fatal(err)
		}
		out := make([]string, len(its))
		for i, it := range its {
			out[i] = it.Name
		}
		return out
	}
	// Seed values (migration 005 / seed.sql): main types first, bulky ones last.
	want := []string{"Series", "VideoRelease", "Season", "EpisodeOrder", "Broadcaster", "Episode"}
	seedOnly := slices.DeleteFunc(names(), func(n string) bool { return !slices.Contains(want, n) })
	if got := seedOnly; !slices.Equal(got, want) {
		t.Errorf("list order = %v, want %v", got, want)
	}
	stats, err := s.GetStats(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(stats.ItemsByType) == 0 || stats.ItemsByType[0].TypeName != "Series" || stats.ItemsByType[0].TypeID != typeSerie {
		t.Errorf("stats order: %+v", stats.ItemsByType)
	}

	created, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: "Zine", AttributesSchema: []byte(`{"type":"object"}`)})
	if err != nil || created.DisplayOrder != 100 {
		t.Fatalf("default display_order: %+v, %v", created, err)
	}
	defer func() { _ = s.DeleteItemType(ctx, created.ID) }()
	first := 1
	updated, err := s.UpdateItemType(ctx, created.ID, model.ItemTypeUpdate{DisplayOrder: &first})
	if err != nil || updated.DisplayOrder != 1 || updated.Name != "Zine" {
		t.Fatalf("update display_order: %+v, %v", updated, err)
	}
	if got := names(); got[0] != "Zine" { // other tests may add types (default 100)
		t.Errorf("after update, list starts with %v", got)
	}
}

// --- Stats & tags ---

func TestStatsAndTags(t *testing.T) {
	st := seededStore(t, "colec_test_stats")
	stats, err := st.GetStats(ctx)
	if err != nil || stats.TotalItems != 8 || stats.TotalCollections != 2 {
		t.Errorf("stats: %+v, err %v", stats, err)
	}
	tags, err := st.ListTags(ctx, "dr")
	if err != nil || len(tags) != 1 || tags[0].Name != "drama" {
		t.Errorf("tags prefix search: %v, err %v", tags, err)
	}
	tags, err = st.ListTags(ctx, "%")
	if err != nil || len(tags) != 0 {
		t.Errorf("tag wildcard must be literal: %v, err %v", tags, err)
	}
}

// --- Advanced search (lot 14) ---

// ids lists the ids of a page, in order.
func ids(items []model.Item) []uuid.UUID {
	out := make([]uuid.UUID, len(items))
	for i := range items {
		out[i] = items[i].ID
	}
	return out
}

func TestListItems_FullText(t *testing.T) {
	pg := model.Pagination{Page: 1, PerPage: 20}
	cases := []struct {
		search string
		want   int
	}{
		{"break", 2},          // prefix
		{"BREAKING bad", 2},   // case, all terms required
		{"integrale", 1},      // accents ignored (« Intégrale »)
		{"chimie", 1},         // i18n-text, French
		{"chemistry", 1},      // i18n-text, English
		{"2008", 2},           // numbers: series, season 1
		{"Breaking%Bad", 2},   // punctuation separates terms, never a wildcard
		{"uploads", 0},        // image URLs are not indexed
		{"breaking pilot", 0}, // no item has both terms
	}
	for _, c := range cases {
		_, total, err := s.ListItems(ctx, pg, store.ItemFilters{Search: c.search})
		if err != nil || total != c.want {
			t.Errorf("search %q: total %d, want %d (err %v)", c.search, total, c.want, err)
		}
	}
	// Relevance first by default: the series title matches better than the DVD's.
	page, _, err := s.ListItems(ctx, pg, store.ItemFilters{Search: "breaking bad"})
	if err != nil || len(page) != 2 {
		t.Fatalf("relevance: %v %v", ids(page), err)
	}
}

func TestListItems_AttributeFilters(t *testing.T) {
	pg := model.Pagination{Page: 1, PerPage: 20}
	typeBroadcaster := uuid.MustParse("b0000000-0000-0000-0000-000000000002")
	itemSaison2 := uuid.MustParse("e0000000-0000-0000-0000-000000000004")
	f := func(key string, kind itemquery.Kind, op itemquery.Op, values ...any) itemquery.Filter {
		return itemquery.Filter{Key: key, Kind: kind, Op: op, Values: values}
	}
	cases := []struct {
		name    string
		filters store.ItemFilters
		want    []uuid.UUID
	}{
		{"enum equality (OR)", store.ItemFilters{ItemTypeID: &typeBroadcaster,
			Attrs: []itemquery.Filter{f("kind", itemquery.KindString, itemquery.OpEq, "tv", "cable")}},
			[]uuid.UUID{itemDiffusion}},
		{"enum equality, no match", store.ItemFilters{ItemTypeID: &typeBroadcaster,
			Attrs: []itemquery.Filter{f("kind", itemquery.KindString, itemquery.OpEq, "web")}}, nil},
		{"integer range", store.ItemFilters{ItemTypeID: &typeSaison,
			Attrs: []itemquery.Filter{f("release_year", itemquery.KindInteger, itemquery.OpGte, int64(2009))}},
			[]uuid.UUID{itemSaison2}},
		{"integer equality", store.ItemFilters{ItemTypeID: &typeEpisode,
			Attrs: []itemquery.Filter{f("duration", itemquery.KindInteger, itemquery.OpEq, int64(58))}},
			[]uuid.UUID{itemPilot}},
		{"text contains, accents ignored", store.ItemFilters{ItemTypeID: &typeSaison,
			Attrs: []itemquery.Filter{f("title", itemquery.KindI18n, itemquery.OpContains, "SAISON 1")}},
			[]uuid.UUID{itemSaison1}},
		{"contains is literal", store.ItemFilters{ItemTypeID: &typeSaison,
			Attrs: []itemquery.Filter{f("title", itemquery.KindI18n, itemquery.OpContains, "%")}}, nil},
		{"i18n contains, any language", store.ItemFilters{ItemTypeID: &typeEpisode,
			Attrs: []itemquery.Filter{f("description", itemquery.KindI18n, itemquery.OpContains, "diagnosis")}},
			[]uuid.UUID{itemPilot}},
		{"related to the series", store.ItemFilters{RelatedTo: &itemSerie,
			Sort: "created_at"}, []uuid.UUID{itemDiffusion, itemSaison1, itemSaison2, itemDVD}},
		{"related through one relation type", store.ItemFilters{RelatedTo: &itemSerie,
			RelationTypeID: &rtEditeEn}, []uuid.UUID{itemDVD}},
		{"related, both directions", store.ItemFilters{RelatedTo: &itemSaison1,
			ItemTypeID: &typeEpisode, Attrs: []itemquery.Filter{f("duration", itemquery.KindInteger, itemquery.OpGte, int64(50))}},
			[]uuid.UUID{itemPilot}},
	}
	for _, c := range cases {
		page, total, err := s.ListItems(ctx, pg, c.filters)
		if err != nil || total != len(c.want) || !reflect.DeepEqual(ids(page), append([]uuid.UUID{}, c.want...)) {
			t.Errorf("%s: got %v (total %d), want %v, err %v", c.name, ids(page), total, c.want, err)
		}
	}
}

func TestListItems_AttributeSort(t *testing.T) {
	pg := model.Pagination{Page: 1, PerPage: 20}
	page, _, err := s.ListItems(ctx, pg, store.ItemFilters{ItemTypeID: &typeEpisode,
		SortAttr: &itemquery.Sort{Key: "duration", Numeric: true, Desc: true}})
	if err != nil || len(page) != 3 || page[0].ID != itemPilot {
		t.Fatalf("numeric sort desc: %v %v", ids(page), err)
	}
	// Numeric, not lexicographic: 9 < 10 would fail as text; here 48 < 58 and ties by id.
	page, _, err = s.ListItems(ctx, pg, store.ItemFilters{ItemTypeID: &typeEpisode,
		SortAttr: &itemquery.Sort{Key: "duration", Numeric: true}})
	if err != nil || len(page) != 3 || page[2].ID != itemPilot {
		t.Fatalf("numeric sort asc: %v %v", ids(page), err)
	}
	other := uuid.MustParse("e0000000-0000-0000-0000-000000000004") // Saison 2
	page, _, err = s.ListItems(ctx, pg, store.ItemFilters{ItemTypeID: &typeSaison,
		SortAttr: &itemquery.Sort{Key: "number", Numeric: true, Desc: true}})
	if err != nil || len(page) != 2 || page[0].ID != other {
		t.Fatalf("integer sort desc: %v %v", ids(page), err)
	}
}

// A text by language is sorted as the reader sees it: their language, else
// those of the interface (version 1.0, lot 3).
func TestListItems_I18nSort(t *testing.T) {
	st := seededStore(t, "colec_test_i18n_sort")
	typ := uuid.MustParse("b0000000-0000-0000-0000-000000000006") // EpisodeOrder, absent from the seed
	created := map[string]uuid.UUID{}
	for name, title := range map[string]string{
		"a": `{"fr":"Alpha","en":"Omega"}`, "b": `{"fr":"Beta","en":"Delta"}`, "c": `{"fr":"","en":"Gamma"}`,
	} {
		it, err := st.CreateItem(ctx, model.ItemCreate{ItemTypeID: typ, Attributes: json.RawMessage(`{"title":` + title + `}`)})
		if err != nil {
			t.Fatal(err)
		}
		created[name] = it.ID
	}
	for lang, want := range map[string][]string{"fr": {"a", "b", "c"}, "en": {"b", "c", "a"}} {
		page, _, err := st.ListItems(ctx, model.Pagination{Page: 1, PerPage: 10}, store.ItemFilters{ItemTypeID: &typ,
			SortAttr: &itemquery.Sort{Key: "title", I18n: true, Lang: lang}})
		if got := ids(page); err != nil || !slices.Equal(got, []uuid.UUID{created[want[0]], created[want[1]], created[want[2]]}) {
			t.Errorf("%s: %v, want %v (%v), err %v", lang, got, want, created, err)
		}
	}
}

func TestCreateUser(t *testing.T) {
	u, err := s.CreateUser(ctx, "Newcomer", "newcomer@example.org", "hash", "admin")
	if err != nil || u.Username != "Newcomer" || u.Role != "admin" {
		t.Fatalf("create: %+v, %v", u, err)
	}
	if got, _, err := s.GetUserByUsername(ctx, "newcomer"); err != nil || got.ID != u.ID {
		t.Errorf("lookup: %+v, %v", got, err)
	}
	// Same name in another case, or same email: conflict (migration 004).
	if _, err := s.CreateUser(ctx, "NEWCOMER", "other@example.org", "hash", "user"); !errors.Is(err, store.ErrConflict) {
		t.Errorf("case duplicate: %v", err)
	}
	if _, err := s.CreateUser(ctx, "other", "newcomer@example.org", "hash", "user"); !errors.Is(err, store.ErrConflict) {
		t.Errorf("email duplicate: %v", err)
	}
}

// Q-006 : GET /tags est borné (100), la recherche par préfixe sert à affiner.
func TestListTags_Limit(t *testing.T) {
	u, _ := url.Parse(baseURL)
	u.Path = "/" + testDBName
	conn, err := pgx.Connect(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()
	if _, err := conn.Exec(ctx,
		`INSERT INTO tags (name) SELECT 'zz-limit-' || lpad(g::text, 3, '0') FROM generate_series(1, 120) g`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = conn.Exec(ctx, `DELETE FROM tags WHERE name LIKE 'zz-limit-%'`) })

	tags, err := s.ListTags(ctx, "zz-limit-")
	if err != nil || len(tags) != 100 || tags[0].Name != "zz-limit-001" || tags[99].Name != "zz-limit-100" {
		t.Errorf("tags limit: %d results, err %v", len(tags), err)
	}
	if all, err := s.ListTags(ctx, ""); err != nil || len(all) != 100 {
		t.Errorf("unfiltered list must be capped too: %d, err %v", len(all), err)
	}
}

// Q-001 : GET /items/{id}/relations est paginé, trié par type puis `order`, et ne joint plus les
// méta-types (ids seulement) ; ListItemRelations (connecteurs) garde la liste complète.
func TestListItemRelationsPage(t *testing.T) {
	all, err := s.ListItemRelations(ctx, itemPilot, nil)
	if err != nil || len(all) != 2 {
		t.Fatalf("all relations: %d, err %v", len(all), err)
	}
	page, total, err := s.ListItemRelationsPage(ctx, itemPilot, nil, model.Pagination{Page: 1, PerPage: 1})
	if err != nil || total != 2 || len(page) != 1 || page[0].ID != all[0].ID {
		t.Errorf("page 1/1: %d of %d, err %v", len(page), total, err)
	}
	page2, _, err := s.ListItemRelationsPage(ctx, itemPilot, nil, model.Pagination{Page: 2, PerPage: 1})
	if err != nil || len(page2) != 1 || page2[0].ID != all[1].ID {
		t.Errorf("page 2/1: %d, err %v", len(page2), err)
	}
	for _, r := range page {
		if r.RelationType != nil || r.SourceItem == nil || r.TargetItem == nil || r.SourceItem.ItemType != nil || r.TargetItem.ItemType != nil {
			t.Errorf("meta-types must not be embedded, ends must: %+v", r)
		}
	}
	filtered, total, err := s.ListItemRelationsPage(ctx, itemPilot, &rtInclutEp, model.Pagination{Page: 1, PerPage: 100})
	if err != nil || total != 1 || len(filtered) != 1 || filtered[0].RelationTypeID != rtInclutEp {
		t.Errorf("filtered page: %d of %d, err %v", len(filtered), total, err)
	}
}

// Avis (I-0) : le SQL réel décide de ce qui est listé, de ce qui compte dans la moyenne, et le paquet de
// domaine ouvre les avis sur le bon type.
func TestReviews(t *testing.T) {
	rt, err := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: "TestReview",
		AttributesSchema: json.RawMessage(`{"type":"object","properties":{"a":{"type":"integer","minimum":0,"maximum":10}}}`)})
	if err != nil {
		t.Fatal(err)
	}
	it, err := s.CreateItemType(ctx, model.ItemTypeCreate{Name: "TestReviewed",
		AttributesSchema: json.RawMessage(`{"type":"object"}`), ReviewTypeID: &rt.ID})
	if err != nil {
		t.Fatal(err)
	}
	if it.ReviewTypeID == nil || *it.ReviewTypeID != rt.ID {
		t.Fatalf("review_type_id : %+v", it.ReviewTypeID)
	}
	item, err := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
	if err != nil {
		t.Fatal(err)
	}
	got, err := s.GetItemReviewType(ctx, item.ID)
	if err != nil || got == nil || got.ID != rt.ID {
		t.Fatalf("GetItemReviewType : %+v %v", got, err)
	}
	if _, err := s.GetItemReviewType(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("item inconnu : %v", err)
	}

	// Quatre auteurs, une visibilité chacun, plus un compte désactivé.
	writers := map[string]uuid.UUID{}
	for _, v := range []string{"private", "members", "anonymous", "public", "disabled"} {
		u, err := s.CreateUser(ctx, "rev_"+v, "rev_"+v+"@example.org", "x", model.RoleUser)
		if err != nil {
			t.Fatal(err)
		}
		writers[v] = u.ID
		vis := v
		if v == "disabled" {
			vis = "public"
		}
		if _, err := s.PutReview(ctx, item.ID, u.ID, model.ReviewWrite{Rating: 8, Body: "texte de " + v, Lang: "fr", Visibility: vis}); err != nil {
			t.Fatal(err)
		}
	}
	now := true
	if _, err := s.UpdateUser(ctx, writers["disabled"], model.UserUpdate{Disabled: &now}); err != nil {
		t.Fatal(err)
	}

	// Remplacement : toujours une ligne par couple, la moyenne suit.
	crit := json.RawMessage(`{"a":6}`)
	mine, err := s.PutReview(ctx, item.ID, writers["public"], model.ReviewWrite{ReviewTypeID: &rt.ID, Criteria: crit, Rating: 6, Body: "texte de public", Lang: "en", Visibility: "public"})
	if err != nil || mine.Rating != 6 || mine.Lang != "en" || mine.Author == nil {
		t.Fatalf("remplacement : %+v %v", mine, err)
	}

	list := func(viewer uuid.UUID, levels []string) []string {
		reviews, total, err := s.ListItemReviews(ctx, item.ID, model.ReviewListParams{Viewer: viewer, Levels: levels}, model.Pagination{Page: 1, PerPage: 20})
		if err != nil {
			t.Fatal(err)
		}
		out := []string{}
		for _, r := range reviews {
			out = append(out, r.Visibility)
		}
		slices.Sort(out)
		if total != len(out) {
			t.Errorf("total %d pour %d lignes", total, len(out))
		}
		return out
	}
	if got := list(uuid.Nil, []string{"public"}); !slices.Equal(got, []string{"anonymous", "public"}) {
		t.Errorf("visiteur : %v", got)
	}
	reader := writers["private"]
	if got := list(reader, []string{"members", "public"}); !slices.Equal(got, []string{"anonymous", "members", "public"}) {
		t.Errorf("membre : %v", got)
	}
	if got := list(writers["public"], []string{"members", "public"}); !slices.Equal(got, []string{"anonymous", "members"}) {
		t.Errorf("son propre avis n'est pas dans la liste : %v", got)
	}

	// La moyenne porte sur toutes les notes, sauf le compte désactivé : (8+8+8+6)/4.
	st, err := s.GetReviewStats(ctx, item.ID, uuid.Nil, []string{"public"})
	if err != nil {
		t.Fatal(err)
	}
	if st.Count != 4 || st.Avg != 7.5 || st.NoteOnly != 2 {
		t.Errorf("stats visiteur : %+v", st)
	}
	if st.Criteria["a"].Count != 1 || st.Criteria["a"].Avg != 6 {
		t.Errorf("critères : %+v", st.Criteria)
	}
	if st, _ = s.GetReviewStats(ctx, item.ID, reader, []string{"members", "public"}); st.NoteOnly != 0 {
		t.Errorf("notes seules d'un membre, la sienne exclue : %+v", st)
	}

	// Un avis anonyme sans texte n'a rien à montrer.
	if _, err := s.PutReview(ctx, item.ID, writers["anonymous"], model.ReviewWrite{Rating: 8, Lang: "fr", Visibility: "anonymous"}); err != nil {
		t.Fatal(err)
	}
	if got := list(uuid.Nil, []string{"public"}); !slices.Equal(got, []string{"public"}) {
		t.Errorf("anonyme sans texte : %v", got)
	}

	// Un profil ne liste que le signé.
	for v, want := range map[string]int{"members": 0, "anonymous": 0, "private": 0, "public": 1} {
		reviews, _, err := s.ListUserReviews(ctx, writers[v], []string{"public"}, model.Pagination{Page: 1, PerPage: 20})
		if err != nil {
			t.Fatal(err)
		}
		if len(reviews) != want {
			t.Errorf("profil de %s : %d", v, len(reviews))
		}
		if len(reviews) > 0 && (reviews[0].Item == nil || reviews[0].Item.ItemType == nil) {
			t.Errorf("item absent : %+v", reviews[0])
		}
	}
	all, _, err := s.ListUserReviews(ctx, writers["private"], nil, model.Pagination{Page: 1, PerPage: 20})
	if err != nil || len(all) != 1 {
		t.Errorf("mes avis : %d %v", len(all), err)
	}

	// Un type d'avis utilisé ne se supprime pas ; fermer les avis libère le type d'item.
	if err := s.DeleteReviewType(ctx, rt.ID); !errors.Is(err, store.ErrConflict) {
		t.Errorf("type utilisé : %v", err)
	}
	if _, err := s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true}}); err != nil {
		t.Fatal(err)
	}
	if closed, _ := s.GetItemReviewType(ctx, item.ID); closed != nil {
		t.Errorf("avis fermés : %+v", closed)
	}
	// L'identifiant de l'avis supprimé sert à sa trace (Phase 8, lot 7).
	if deleted, err := s.DeleteReview(ctx, item.ID, writers["public"]); err != nil || deleted != mine.ID {
		t.Fatalf("suppression : %v %v, attendu %v", deleted, err, mine.ID)
	}
	if _, err := s.DeleteReview(ctx, item.ID, writers["public"]); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("deuxième suppression : %v", err)
	}
	if err := s.DeleteReviewType(ctx, rt.ID); err != nil {
		t.Errorf("type libre : %v", err)
	}
}

// L'édition utilisée : seule une cible de l'œuvre par une relation déclarée est permise ; le filtre ne montre
// que les avis signés ; supprimer l'édition garde l'avis.
func TestReviews_Context(t *testing.T) {
	game := uuid.MustParse("b0000000-0000-0000-0000-000000000040")
	release := uuid.MustParse("b0000000-0000-0000-0000-000000000041")
	releasedAs := uuid.MustParse("c0000000-0000-0000-0000-000000000040")
	if _, err := s.InstallDomains(ctx, "games"); err != nil {
		t.Fatal(err)
	}
	gt, err := s.GetItemType(ctx, game)
	if err != nil || gt.ReviewTypeID == nil {
		t.Fatalf("Game : %+v %v", gt, err)
	}
	rt, err := s.GetReviewType(ctx, *gt.ReviewTypeID)
	if err != nil || len(rt.ContextRelationTypeIDs) != 1 || rt.ContextRelationTypeIDs[0] != releasedAs || rt.ContextLabel["fr"] != "Joué sur" {
		t.Fatalf("type d'avis du jeu : %+v %v", rt, err)
	}
	g, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: game, Attributes: json.RawMessage(`{"title":{"fr":"Jeu de test"}}`)})
	linked, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: release, Attributes: json.RawMessage(`{"title":{"fr":"Édition liée"},"format":"cartridge"}`)})
	other, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: release, Attributes: json.RawMessage(`{"title":{"fr":"Autre édition"},"format":"cartridge"}`)})
	if g == nil || linked == nil || other == nil {
		t.Fatal("items de test")
	}
	if _, err := s.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: releasedAs, SourceItemID: g.ID, TargetItemID: linked.ID, Attributes: json.RawMessage(`{}`)}); err != nil {
		t.Fatal(err)
	}
	items, err := s.ListReviewContextItems(ctx, rt.ID, g.ID)
	if err != nil || len(items) != 1 || items[0].ID != linked.ID || items[0].ItemType == nil {
		t.Fatalf("éditions proposées : %+v %v", items, err)
	}
	if ok, _ := s.IsReviewContext(ctx, rt.ID, g.ID, linked.ID); !ok {
		t.Error("édition liée refusée")
	}
	if ok, _ := s.IsReviewContext(ctx, rt.ID, g.ID, other.ID); ok {
		t.Error("édition sans lien acceptée")
	}

	pub, _ := s.CreateUser(ctx, "ctx_public", "ctx_public@example.org", "x", model.RoleUser)
	anon, _ := s.CreateUser(ctx, "ctx_anon", "ctx_anon@example.org", "x", model.RoleUser)
	for _, w := range []struct {
		id  uuid.UUID
		vis string
	}{{pub.ID, "public"}, {anon.ID, "anonymous"}} {
		if _, err := s.PutReview(ctx, g.ID, w.id, model.ReviewWrite{Rating: 7, Body: "texte", Lang: "fr", Visibility: w.vis, ContextItemID: &linked.ID}); err != nil {
			t.Fatal(err)
		}
	}
	mine, _ := s.GetMyReview(ctx, g.ID, anon.ID)
	if mine.ContextItem == nil || mine.ContextItem.ItemType == nil || !strings.Contains(string(mine.ContextItem.Attributes), "Édition liée") {
		t.Errorf("édition jointe à l'avis : %+v", mine.ContextItem)
	}
	list, total, err := s.ListItemReviews(ctx, g.ID, model.ReviewListParams{Viewer: uuid.Nil, Levels: []string{"public"}, ContextItemID: &linked.ID}, model.Pagination{Page: 1, PerPage: 20})
	if err != nil || total != 1 || len(list) != 1 || list[0].Visibility != "public" {
		t.Errorf("filtre par édition : %d %+v %v", total, list, err)
	}

	if err := s.DeleteItem(ctx, linked.ID); err != nil {
		t.Fatal(err)
	}
	if mine, err = s.GetMyReview(ctx, g.ID, anon.ID); err != nil || mine.ContextItemID != nil {
		t.Errorf("édition supprimée : l'avis reste, sans précision : %+v %v", mine, err)
	}
}

// Les paquets ouvrent les avis sur les œuvres et les laissent fermés sur les personnes ; la note a
// quitté le type « Watching ».
func TestReviews_Packages(t *testing.T) {
	series, err := s.GetItemType(ctx, uuid.MustParse("b0000000-0000-0000-0000-000000000001"))
	if err != nil || series.ReviewTypeID == nil {
		t.Fatalf("Series : %+v %v", series, err)
	}
	person, err := s.GetItemType(ctx, uuid.MustParse("b0000000-0000-0000-0000-000000000016"))
	if err != nil || person.ReviewTypeID != nil {
		t.Fatalf("Person : %+v %v", person, err)
	}
	watching, err := s.GetCollectionType(ctx, uuid.MustParse("d0000000-0000-0000-0000-000000000002"))
	if err != nil || strings.Contains(string(watching.AttributesSchema), "rating") {
		t.Fatalf("Watching : %s %v", watching.AttributesSchema, err)
	}
}

// I-1 : un avis masqué sort des listes et des moyennes mais reste à son auteur ; le journal garde tout ;
// les réactions se comptent sans jamais modérer.
func TestModeration(t *testing.T) {
	it, _ := s.CreateItemType(ctx, model.ItemTypeCreate{Name: "TestModerated", AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	rt, _ := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: "TestModReview"})
	if _, err := s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true, Value: &rt.ID}}); err != nil {
		t.Fatal(err)
	}
	item, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
	author, _ := s.CreateUser(ctx, "mod_author", "mod_author@example.org", "x", model.RoleUser)
	reporter, _ := s.CreateUser(ctx, "mod_reporter", "mod_reporter@example.org", "x", model.RoleUser)
	moderator, err := s.CreateUser(ctx, "mod_moderator", "mod_moderator@example.org", "x", model.RoleModerator)
	if err != nil {
		t.Fatalf("rôle moderator : %v", err)
	}
	rv, err := s.PutReview(ctx, item.ID, author.ID, model.ReviewWrite{Rating: 2, Body: "texte injurieux", Lang: "fr", Visibility: "public"})
	if err != nil {
		t.Fatal(err)
	}

	in := model.ReportCreate{TargetKind: "review", TargetID: rv.ID, Reason: "abusive"}
	if _, err := s.CreateReport(ctx, reporter.ID, in); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreateReport(ctx, reporter.ID, in); !errors.Is(err, store.ErrConflict) {
		t.Errorf("deuxième signalement ouvert : %v", err)
	}
	queue, total, err := s.ListModerationQueue(ctx, model.Pagination{Page: 1, PerPage: 20})
	if err != nil || total != 1 || len(queue) != 1 || queue[0].Review == nil || len(queue[0].Reports) != 1 || queue[0].AuthorID != author.ID {
		t.Fatalf("file : %d %+v %v", total, queue, err)
	}

	if _, err := s.Moderate(ctx, "review", rv.ID, moderator.ID, model.ModerationHide, "Propos injurieux", model.GroundTerms); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Moderate(ctx, "review", rv.ID, moderator.ID, model.ModerationHide, "encore", model.GroundTerms); !errors.Is(err, store.ErrConflict) {
		t.Errorf("masquer un avis masqué : %v", err)
	}
	if n, _ := s.CountModerationQueue(ctx); n != 0 {
		t.Errorf("signalement fermé par le masquage : %d", n)
	}
	list, _, _ := s.ListItemReviews(ctx, item.ID, model.ReviewListParams{Viewer: uuid.Nil, Levels: []string{"public"}}, model.Pagination{Page: 1, PerPage: 20})
	st, _ := s.GetReviewStats(ctx, item.ID, uuid.Nil, []string{"public"})
	if len(list) != 0 || st.Count != 0 {
		t.Errorf("avis masqué listé ou compté : %d %+v", len(list), st)
	}
	mine, _ := s.GetMyReview(ctx, item.ID, author.ID)
	if mine.HiddenAt == nil || mine.HiddenReason == nil || *mine.HiddenReason != "Propos injurieux" {
		t.Errorf("l'auteur voit son avis et le motif : %+v", mine)
	}
	if pub, _, _ := s.ListUserReviews(ctx, author.ID, []string{"public"}, model.Pagination{Page: 1, PerPage: 20}); len(pub) != 0 {
		t.Errorf("avis masqué sur le profil public : %d", len(pub))
	}
	if own, _, _ := s.ListUserReviews(ctx, author.ID, nil, model.Pagination{Page: 1, PerPage: 20}); len(own) != 1 {
		t.Errorf("mes avis, masqué compris : %d", len(own))
	}

	// Le journal garde la copie même si l'auteur supprime son avis.
	if _, err := s.DeleteReview(ctx, item.ID, author.ID); err != nil {
		t.Fatal(err)
	}
	hist, err := s.ModerationHistory(ctx, author.ID)
	if err != nil || hist.Recap.Hidden90d != 1 || len(hist.Entries) != 1 || hist.Entries[0].Excerpt != "texte injurieux" || hist.Entries[0].Moderator == nil {
		t.Errorf("historique : %+v %v", hist, err)
	}

	// Signalement classé sans suite : compté chez le signaleur.
	rv2, _ := s.PutReview(ctx, item.ID, author.ID, model.ReviewWrite{Rating: 9, Body: "avis correct", Lang: "fr", Visibility: "public"})
	_, _ = s.CreateReport(ctx, reporter.ID, model.ReportCreate{TargetKind: "review", TargetID: rv2.ID, Reason: "spam"})
	if _, err := s.Moderate(ctx, "review", rv2.ID, moderator.ID, model.ModerationDismiss, "", ""); err != nil {
		t.Fatal(err)
	}
	if recap, _ := s.ModerationRecap(ctx, reporter.ID); recap.Dismissed90d != 1 {
		t.Errorf("signalements classés du signaleur : %+v", recap)
	}
	if _, err := s.Moderate(ctx, "review", rv2.ID, moderator.ID, model.ModerationDismiss, "", ""); !errors.Is(err, store.ErrConflict) {
		t.Errorf("rien à classer : %v", err)
	}
	log, n, _ := s.ListModerationLog(ctx, model.Pagination{Page: 1, PerPage: 20})
	if n < 2 || log[0].Action != "dismiss" {
		t.Errorf("journal : %d %+v", n, log)
	}

	// Réactions : comptées, les miennes reconnues, tri « les plus intéressants ».
	for _, kind := range []string{"interesting", "funny"} {
		if err := s.SetReaction(ctx, rv2.ID, reporter.ID, kind, true); err != nil {
			t.Fatal(err)
		}
	}
	_ = s.SetReaction(ctx, rv2.ID, reporter.ID, "interesting", true) // sans effet
	_ = s.SetReaction(ctx, rv2.ID, moderator.ID, "interesting", true)
	_ = s.SetReaction(ctx, rv2.ID, reporter.ID, "funny", false)
	counts, mineR, err := s.ReactionsOf(ctx, []uuid.UUID{rv2.ID}, reporter.ID)
	if err != nil || counts[rv2.ID]["interesting"] != 2 || counts[rv2.ID]["funny"] != 0 || len(mineR[rv2.ID]) != 1 {
		t.Errorf("réactions : %+v %+v %v", counts, mineR, err)
	}
	if _, _, err := s.ListItemReviews(ctx, item.ID, model.ReviewListParams{Viewer: uuid.Nil, Levels: []string{"public"}, Sort: "interesting"}, model.Pagination{Page: 1, PerPage: 20}); err != nil {
		t.Errorf("tri interesting : %v", err)
	}
}

// I-2 : fil d'un avis, commentaires masqués, fermeture, suppression avec l'avis.
func TestComments(t *testing.T) {
	it, _ := s.CreateItemType(ctx, model.ItemTypeCreate{Name: "TestCommented", AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	rt, _ := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: "TestCommentReview"})
	_, _ = s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true, Value: &rt.ID}})
	item, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
	author, _ := s.CreateUser(ctx, "com_author", "com_author@example.org", "x", model.RoleUser)
	other, _ := s.CreateUser(ctx, "com_other", "com_other@example.org", "x", model.RoleUser)
	mod, _ := s.CreateUser(ctx, "com_mod", "com_mod@example.org", "x", model.RoleModerator)
	rv, err := s.PutReview(ctx, item.ID, author.ID, model.ReviewWrite{Rating: 8, Body: "avis", Lang: "fr", Visibility: "public"})
	if err != nil {
		t.Fatal(err)
	}
	c1, err := s.CreateComment(ctx, "review", rv.ID, other.ID, "premier")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreateComment(ctx, "review", rv.ID, author.ID, "réponse"); err != nil {
		t.Fatal(err)
	}
	list, total, _ := s.ListComments(ctx, "review", rv.ID, uuid.Nil, model.Pagination{Page: 1, PerPage: 50})
	if total != 2 || list[0].Body != "premier" || list[0].Author == nil || list[0].Author.Username != "com_other" {
		t.Errorf("fil : %d %+v", total, list)
	}
	if got, _ := s.GetReview(ctx, rv.ID); got.CommentCount != 2 {
		t.Errorf("compte des commentaires : %d", got.CommentCount)
	}
	if parts, _ := s.CommentParticipants(ctx, "review", rv.ID); len(parts) != 2 {
		t.Errorf("participants : %v", parts)
	}

	if _, err := s.UpdateComment(ctx, c1.ID, author.ID, "pas le mien"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("modifier le commentaire d'un autre : %v", err)
	}
	if c, err := s.UpdateComment(ctx, c1.ID, other.ID, "premier, corrigé"); err != nil || c.Body != "premier, corrigé" {
		t.Errorf("modifier le sien : %+v %v", c, err)
	}

	// Masqué : hors du fil et du compte, visible de son auteur seulement.
	if _, err := s.Moderate(ctx, "comment", c1.ID, mod.ID, model.ModerationHide, "Hors sujet", model.GroundTerms); err != nil {
		t.Fatal(err)
	}
	if list, _, _ := s.ListComments(ctx, "review", rv.ID, author.ID, model.Pagination{Page: 1, PerPage: 50}); len(list) != 2 || list[0].HiddenAt == nil {
		t.Errorf("commentaire masqué gardé en trace (le handler retire son texte) : %+v", list)
	}
	if list, _, _ := s.ListComments(ctx, "review", rv.ID, other.ID, model.Pagination{Page: 1, PerPage: 50}); len(list) != 2 || list[0].HiddenAt == nil {
		t.Errorf("son auteur le voit avec le motif : %+v", list)
	}
	if got, _ := s.GetReview(ctx, rv.ID); got.CommentCount != 1 {
		t.Errorf("compte sans le masqué : %d", got.CommentCount)
	}
	if hist, _ := s.ModerationHistory(ctx, other.ID); hist.Recap.Hidden90d != 1 || hist.Entries[0].TargetKind != "comment" || !hist.Entries[0].StillHidden {
		t.Errorf("journal : %+v", hist)
	}

	// Fermeture par l'auteur seulement.
	if err := s.SetReviewCommentsClosed(ctx, rv.ID, other.ID, true); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("fermer le fil d'un autre : %v", err)
	}
	if err := s.SetReviewCommentsClosed(ctx, rv.ID, author.ID, true); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.GetReview(ctx, rv.ID); !got.CommentsClosed {
		t.Error("fil fermé")
	}

	// Le fil part avec l'avis.
	if _, err := s.DeleteReview(ctx, item.ID, author.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetComment(ctx, c1.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("commentaire orphelin : %v", err)
	}
}

// I-3 : un article attend sa validation ; publié, il porte un fil ; supprimé, son fil part avec lui.
func TestArticles(t *testing.T) {
	item, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: typeSerie, Attributes: json.RawMessage(`{"title":"Série d'articles"}`)})
	author, _ := s.CreateUser(ctx, "art_author", "art_author@example.org", "x", model.RoleUser)
	reader, _ := s.CreateUser(ctx, "art_reader", "art_reader@example.org", "x", model.RoleUser)
	mod, _ := s.CreateUser(ctx, "art_mod", "art_mod@example.org", "x", model.RoleModerator)
	in := model.ArticleWrite{Title: "Saison 2 annoncée", URL: "https://example.org/s2", Lang: "fr"}
	a, err := s.CreateArticle(ctx, item.ID, author.ID, in, model.ArticlePending)
	if err != nil || a.Status != "pending" {
		t.Fatalf("création : %+v %v", a, err)
	}
	if list, _, _ := s.ListItemArticles(ctx, item.ID, reader.ID, model.Pagination{Page: 1, PerPage: 20}); len(list) != 0 {
		t.Errorf("article en attente montré à un autre : %d", len(list))
	}
	if list, _, _ := s.ListItemArticles(ctx, item.ID, author.ID, model.Pagination{Page: 1, PerPage: 20}); len(list) != 1 {
		t.Errorf("son auteur le voit : %d", len(list))
	}
	if n, _ := s.CountPendingArticles(ctx); n < 1 {
		t.Errorf("en attente : %d", n)
	}
	pending, _, _ := s.ListPendingArticles(ctx, model.Pagination{Page: 1, PerPage: 50})
	if len(pending) == 0 || pending[len(pending)-1].Item == nil {
		t.Errorf("file de validation : %+v", pending)
	}
	if _, err := s.ReviewArticle(ctx, a.ID, mod.ID, true, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.ReviewArticle(ctx, a.ID, mod.ID, true, ""); !errors.Is(err, store.ErrConflict) {
		t.Errorf("publier deux fois : %v", err)
	}
	if list, _, _ := s.ListItemArticles(ctx, item.ID, uuid.Nil, model.Pagination{Page: 1, PerPage: 20}); len(list) != 1 {
		t.Errorf("publié, visible de tous : %d", len(list))
	}
	// Modifié par son auteur : de nouveau en attente.
	in.Title = "Saison 2 confirmée"
	if a2, err := s.UpdateArticle(ctx, a.ID, author.ID, in, model.ArticlePending); err != nil || a2.Status != "pending" || a2.Title != in.Title {
		t.Errorf("modification : %+v %v", a2, err)
	}
	if _, err := s.UpdateArticle(ctx, a.ID, reader.ID, in, model.ArticlePending); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("modifier l'article d'un autre : %v", err)
	}
	_, _ = s.ReviewArticle(ctx, a.ID, mod.ID, true, "")

	c, err := s.CreateComment(ctx, "article", a.ID, reader.ID, "Enfin !")
	if err != nil {
		t.Fatal(err)
	}
	if got, _ := s.GetArticle(ctx, a.ID); got.CommentCount != 1 {
		t.Errorf("compte des commentaires : %d", got.CommentCount)
	}
	// Masquer l'article, puis le commentaire d'un fil d'article : l'item est retrouvé pour la notification.
	if res, err := s.Moderate(ctx, "article", a.ID, mod.ID, model.ModerationHide, "Lien mort", model.GroundTerms); err != nil || res.ItemID != item.ID || res.AuthorID != author.ID {
		t.Errorf("masquer l'article : %+v %v", res, err)
	}
	if list, _, _ := s.ListItemArticles(ctx, item.ID, reader.ID, model.Pagination{Page: 1, PerPage: 20}); len(list) != 0 {
		t.Errorf("article masqué listé : %d", len(list))
	}
	if res, err := s.Moderate(ctx, "comment", c.ID, mod.ID, model.ModerationHide, "Hors sujet", model.GroundTerms); err != nil || res.ItemID != item.ID {
		t.Errorf("commentaire d'un article : %+v %v", res, err)
	}
	if err := s.SetArticleCommentsClosed(ctx, a.ID, author.ID, true); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteArticle(ctx, a.ID, author.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetComment(ctx, c.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("commentaire orphelin : %v", err)
	}
	if _, err := s.CreateArticle(ctx, uuid.New(), author.ID, in, model.ArticlePending); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("item inconnu : %v", err)
	}
}

// Traces : supprimer un commentaire suivi d'une réponse laisse sa place ; le dernier s'efface tout à fait.
func TestComments_Traces(t *testing.T) {
	it, _ := s.CreateItemType(ctx, model.ItemTypeCreate{Name: "TestTraces", AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	rt, _ := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: "TestTracesReview"})
	_, _ = s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true, Value: &rt.ID}})
	item, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
	a, _ := s.CreateUser(ctx, "tr_a", "tr_a@example.org", "x", model.RoleUser)
	b, _ := s.CreateUser(ctx, "tr_b", "tr_b@example.org", "x", model.RoleUser)
	rv, _ := s.PutReview(ctx, item.ID, a.ID, model.ReviewWrite{Rating: 5, Body: "avis", Lang: "fr", Visibility: "public"})
	first, _ := s.CreateComment(ctx, "review", rv.ID, b.ID, "premier")
	last, _ := s.CreateComment(ctx, "review", rv.ID, a.ID, "réponse au premier")

	if c, err := s.UpdateComment(ctx, last.ID, a.ID, "réponse corrigée"); err != nil || c.EditedAt == nil {
		t.Errorf("modifié : %+v %v", c, err)
	}
	if err := s.DeleteComment(ctx, first.ID, b.ID); err != nil {
		t.Fatal(err)
	}
	got, err := s.GetComment(ctx, first.ID)
	if err != nil || got.DeletedAt == nil || got.Body != "" {
		t.Errorf("trace : %+v %v", got, err)
	}
	if _, err := s.UpdateComment(ctx, first.ID, b.ID, "revenu"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("modifier une trace : %v", err)
	}
	if r, _ := s.GetReview(ctx, rv.ID); r.CommentCount != 1 {
		t.Errorf("une trace ne compte pas : %d", r.CommentCount)
	}
	if list, total, _ := s.ListComments(ctx, "review", rv.ID, uuid.Nil, model.Pagination{Page: 1, PerPage: 50}); total != 2 || len(list) != 2 {
		t.Errorf("la trace garde sa place : %d", total)
	}
	if err := s.DeleteComment(ctx, last.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetComment(ctx, last.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("le dernier s'efface tout à fait : %v", err)
	}
	if _, err := s.GetComment(ctx, first.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("la trace restée en fin de fil part avec lui : %v", err)
	}

	// Une trace suivie d'un commentaire masqué reste : le masqué garde sa place.
	gone, _ := s.CreateComment(ctx, "review", rv.ID, b.ID, "sera supprimé")
	hidden, _ := s.CreateComment(ctx, "review", rv.ID, a.ID, "sera masqué")
	tail, _ := s.CreateComment(ctx, "review", rv.ID, b.ID, "dernier")
	_ = s.DeleteComment(ctx, gone.ID, b.ID)
	if _, err := s.Moderate(ctx, "comment", hidden.ID, a.ID, "hide", "test", model.GroundTerms); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteComment(ctx, tail.ID, b.ID); err != nil {
		t.Fatal(err)
	}
	if list, total, _ := s.ListComments(ctx, "review", rv.ID, uuid.Nil, model.Pagination{Page: 1, PerPage: 50}); total != 2 || len(list) != 2 {
		t.Errorf("trace et commentaire masqué restent : %d", total)
	}
}

// I-4 : recommandations, blocage et ce qu'il retire des listes du bloqueur.
func TestRecommendationsAndBlocks(t *testing.T) {
	item, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: typeSerie, Attributes: json.RawMessage(`{"title":"Série recommandée"}`)})
	a, _ := s.CreateUser(ctx, "rec_a", "rec_a@example.org", "x", model.RoleUser)
	b, _ := s.CreateUser(ctx, "rec_b", "rec_b@example.org", "x", model.RoleUser)
	if !a.AcceptsRecommendations {
		t.Errorf("accepte par défaut")
	}
	rc, err := s.CreateRecommendation(ctx, b.ID, a.ID, item.ID, "à voir")
	if err != nil || rc.Sender == nil || rc.Sender.Username != "rec_b" || rc.Item == nil || rc.Item.ItemType == nil {
		t.Fatalf("création : %+v %v", rc, err)
	}
	if _, err := s.CreateRecommendation(ctx, b.ID, a.ID, item.ID, "encore"); !errors.Is(err, store.ErrConflict) {
		t.Errorf("doublon : %v", err)
	}
	if list, total, unread, _ := s.ListRecommendations(ctx, a.ID, model.Pagination{Page: 1, PerPage: 20}); total != 1 || unread != 1 || len(list) != 1 {
		t.Errorf("reçues : %d %d", total, unread)
	}
	if err := s.MarkRecommendationsRead(ctx, a.ID, nil); err != nil {
		t.Fatal(err)
	}
	if _, _, unread, _ := s.ListRecommendations(ctx, a.ID, model.Pagination{Page: 1, PerPage: 20}); unread != 0 {
		t.Errorf("toutes lues : %d", unread)
	}
	if _, err := s.GetRecommendation(ctx, rc.ID, b.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("seul le destinataire la lit : %v", err)
	}

	// Contenus de b : avis et article sur l'item.
	rt, _ := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: "TestBlocksReview"})
	it, _ := s.CreateItemType(ctx, model.ItemTypeCreate{Name: "TestBlocks", AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	_, _ = s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true, Value: &rt.ID}})
	reviewed, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
	_, _ = s.PutReview(ctx, reviewed.ID, b.ID, model.ReviewWrite{Rating: 4, Body: "avis de b", Lang: "fr", Visibility: "public"})
	art, _ := s.CreateArticle(ctx, reviewed.ID, b.ID, model.ArticleWrite{Title: "Nouvelle", URL: "https://example.org/n", Lang: "fr"}, model.ArticlePublished)
	pg := model.Pagination{Page: 1, PerPage: 20}
	params := model.ReviewListParams{Viewer: a.ID, Levels: []string{"members", "public"}}
	if list, _, _ := s.ListItemReviews(ctx, reviewed.ID, params, pg); len(list) != 1 {
		t.Fatalf("avis de b visible avant blocage : %d", len(list))
	}
	// Profil de b visible des membres : son article le nomme.
	if _, err := s.UpdateProfile(ctx, b.ID, model.ProfileUpdate{ProfileVisibility: "members"}); err != nil {
		t.Fatal(err)
	}

	blk, err := s.BlockUser(ctx, a.ID, b.ID)
	if err != nil || blk.BlockedID != b.ID {
		t.Fatalf("blocage : %+v %v", blk, err)
	}
	if again, err := s.BlockUser(ctx, a.ID, b.ID); err != nil || again.ID != blk.ID {
		t.Errorf("bloquer à nouveau ne change rien : %+v %v", again, err)
	}
	if _, total, _, _ := s.ListRecommendations(ctx, a.ID, pg); total != 0 {
		t.Errorf("ses recommandations sont écartées : %d", total)
	}
	if ok, _ := s.IsBlocked(ctx, a.ID, b.ID); !ok {
		t.Errorf("IsBlocked")
	}
	if ids, _ := s.Blockers(ctx, b.ID, []uuid.UUID{a.ID, b.ID}); len(ids) != 1 || ids[0] != a.ID {
		t.Errorf("Blockers : %v", ids)
	}
	if list, _, _ := s.ListItemReviews(ctx, reviewed.ID, params, pg); len(list) != 0 {
		t.Errorf("avis de b masqué au bloqueur : %d", len(list))
	}
	if st, _ := s.GetReviewStats(ctx, reviewed.ID, a.ID, params.Levels); st.Count != 1 {
		t.Errorf("sa note compte toujours : %+v", st)
	}
	if list, _, _ := s.ListItemArticles(ctx, reviewed.ID, a.ID, pg); len(list) != 0 {
		t.Errorf("article de b masqué au bloqueur : %d", len(list))
	}
	if list, _, _ := s.ListItemArticles(ctx, reviewed.ID, uuid.Nil, pg); len(list) != 1 || list[0].ID != art.ID {
		t.Errorf("visible des autres : %d", len(list))
	}
	// Audit S-008 : b restreint son profil, son article est signé « Un membre » pour a. Le retirer de la liste
	// de a le désignerait, puisque a sait qui il a bloqué : il y reste.
	if _, err := s.UpdateProfile(ctx, b.ID, model.ProfileUpdate{ProfileVisibility: "private"}); err != nil {
		t.Fatal(err)
	}
	if list, _, _ := s.ListItemArticles(ctx, reviewed.ID, a.ID, pg); len(list) != 1 || list[0].ID != art.ID || list[0].AuthorProfile != "private" {
		t.Errorf("article « Un membre » d'un bloqué : reste listé, %d", len(list))
	}
	if _, err := s.UpdateProfile(ctx, b.ID, model.ProfileUpdate{ProfileVisibility: "members"}); err != nil {
		t.Fatal(err)
	}
	if list, total, _ := s.ListBlocks(ctx, a.ID, pg); total != 1 || list[0].User == nil || list[0].User.Username != "rec_b" {
		t.Errorf("liste des blocages : %+v", list)
	}
	// L'avis anonyme d'un membre bloqué reste listé : le retirer le nommerait.
	c, _ := s.CreateUser(ctx, "rec_c", "rec_c@example.org", "x", model.RoleUser)
	_, _ = s.PutReview(ctx, reviewed.ID, c.ID, model.ReviewWrite{Rating: 2, Body: "avis anonyme de c", Lang: "fr", Visibility: "anonymous"})
	_, _ = s.BlockUser(ctx, a.ID, c.ID)
	if list, _, _ := s.ListItemReviews(ctx, reviewed.ID, params, pg); len(list) != 1 || list[0].UserID != c.ID {
		t.Errorf("avis anonyme d'un membre bloqué : %d", len(list))
	}
	if err := s.DeleteBlock(ctx, b.ID, blk.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("seul le bloqueur débloque : %v", err)
	}
	if err := s.DeleteBlock(ctx, a.ID, blk.ID); err != nil {
		t.Fatal(err)
	}
	if list, _, _ := s.ListItemReviews(ctx, reviewed.ID, params, pg); len(list) != 2 {
		t.Errorf("débloqué : %d", len(list))
	}

	f := false
	if u, err := s.UpdateProfile(ctx, a.ID, model.ProfileUpdate{ProfileVisibility: "members", AcceptsRecommendations: &f}); err != nil || u.AcceptsRecommendations {
		t.Errorf("refuser les recommandations : %+v %v", u, err)
	}
	if u, _ := s.UpdateProfile(ctx, a.ID, model.ProfileUpdate{ProfileVisibility: "members"}); !u.AcceptsRecommendations {
		t.Errorf("absent = accepte")
	}
}

// P7-1 (migration 020): an item may form several lots of a collection, which
// split and merge; every write addresses a lot within its collection.
func TestCollectionLots(t *testing.T) {
	three := 3
	lot, err := s.AddCollectionItem(ctx, colMesDVDs, model.CollectionItemAdd{ItemID: itemDVD,
		Attributes: json.RawMessage(`{"condition":"good"}`), Quantity: &three})
	if err != nil || lot.Quantity != 3 {
		t.Fatalf("second lot of the DVD: %+v %v", lot, err)
	}
	defer func() { _ = s.RemoveCollectionItem(ctx, colMesDVDs, lot.ID) }()
	mine, err := s.ListItemCollections(ctx, shinsaberUser, itemDVD)
	if err != nil || len(mine) != 2 || mine[1].LotID != lot.ID || mine[1].Quantity != 3 || mine[1].Collection.CopyCount != 4 {
		t.Fatalf("memberships: %+v %v", mine, err)
	}
	first := mine[0].LotID

	// Quantity kept when absent, replaced when given.
	if got, err := s.UpdateCollectionItem(ctx, colMesDVDs, lot.ID, model.CollectionItemUpdate{Attributes: json.RawMessage(`{"condition":"good"}`)}); err != nil || got.Quantity != 3 {
		t.Errorf("update without quantity: %+v %v", got, err)
	}
	if _, err := s.UpdateCollectionItem(ctx, uuid.New(), lot.ID, model.CollectionItemUpdate{Attributes: json.RawMessage(`{}`)}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("a lot is addressed within its collection: %v", err)
	}

	// Split one damaged copy, then merge it back.
	split, err := s.SplitCollectionLot(ctx, colMesDVDs, lot.ID, 1, json.RawMessage(`{"condition":"poor"}`))
	if err != nil || split.Quantity != 1 || split.ItemID != itemDVD || !split.CreatedAt.Equal(lot.CreatedAt) {
		t.Fatalf("split: %+v %v", split, err)
	}
	if _, err := s.SplitCollectionLot(ctx, colMesDVDs, split.ID, 1, nil); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("a split leaves at least one copy: %v", err)
	}
	if _, err := s.MergeCollectionLots(ctx, colMesDVDs, split.ID, split.ID, nil); !errors.Is(err, store.ErrNotMergeable) {
		t.Errorf("merge into itself: %v", err)
	}
	merged, err := s.MergeCollectionLots(ctx, colMesDVDs, split.ID, lot.ID, nil)
	if err != nil || merged.ID != lot.ID || merged.Quantity != 3 || string(merged.Attributes) != `{"condition": "good"}` {
		t.Fatalf("merge: %+v %v", merged, err)
	}
	if err := s.RemoveCollectionItem(ctx, colMesDVDs, split.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("the merged lot must be gone: %v", err)
	}

	// Statistics count copies.
	st, err := s.GetCollectionStats(ctx, colMesDVDs, nil)
	if err != nil || st.TotalItems != 4 {
		t.Errorf("stats: %+v %v", st, err)
	}

	// Lots of different items never merge.
	other, err := s.AddCollectionItem(ctx, colMesDVDs, model.CollectionItemAdd{ItemID: itemPilot})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.RemoveCollectionItem(ctx, colMesDVDs, other.ID) }()
	if _, err := s.MergeCollectionLots(ctx, colMesDVDs, other.ID, first, nil); !errors.Is(err, store.ErrNotMergeable) {
		t.Errorf("merge of another item: %v", err)
	}
}

// P7-1: the list of a collection filters and sorts its lots; a merge keeps the
// photos of both lots.
func TestCollectionLots_SearchAndPhotos(t *testing.T) {
	two := 2
	a, err := s.AddCollectionItem(ctx, colMesDVDs, model.CollectionItemAdd{ItemID: itemDVD, Quantity: &two,
		Attributes: json.RawMessage(`{"photos":{"condition":["/api/v1/uploads/a.jpg"]}}`)})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.RemoveCollectionItem(ctx, colMesDVDs, a.ID) }()
	b, err := s.AddCollectionItem(ctx, colMesDVDs, model.CollectionItemAdd{ItemID: itemDVD,
		Attributes: json.RawMessage(`{"photos":{"condition":["/api/v1/uploads/b.jpg"]}}`)})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.RemoveCollectionItem(ctx, colMesDVDs, b.ID) }()
	page := model.Pagination{Page: 1, PerPage: 20}

	multiple, total, err := s.ListCollectionItems(ctx, colMesDVDs, page, store.CollectionItemFilters{Multiple: true})
	if err != nil || total != 1 || multiple[0].ID != a.ID {
		t.Errorf("multiple: %d %+v %v", total, multiple, err)
	}
	byQty, _, err := s.ListCollectionItems(ctx, colMesDVDs, page, store.CollectionItemFilters{ItemFilters: store.ItemFilters{Sort: "-quantity"}})
	if err != nil || len(byQty) != 3 || byQty[0].ID != a.ID {
		t.Errorf("sort by quantity: %+v %v", byQty, err)
	}
	if _, total, err := s.ListCollectionItems(ctx, colMesDVDs, page, store.CollectionItemFilters{ItemFilters: store.ItemFilters{Search: "breaking"}}); err != nil || total != 3 {
		t.Errorf("search: %d %v", total, err)
	}
	if _, total, err := s.ListCollectionItems(ctx, colMesDVDs, page, store.CollectionItemFilters{ItemFilters: store.ItemFilters{Search: "zzzz"}}); err != nil || total != 0 {
		t.Errorf("search without match: %d %v", total, err)
	}

	merged, err := s.MergeCollectionLots(ctx, colMesDVDs, b.ID, a.ID, []string{"photos"})
	if err != nil || merged.Quantity != 3 {
		t.Fatalf("merge: %+v %v", merged, err)
	}
	var attrs struct {
		Photos struct {
			Condition []string `json:"condition"`
		} `json:"photos"`
	}
	if err := json.Unmarshal(merged.Attributes, &attrs); err != nil || len(attrs.Photos.Condition) != 2 {
		t.Errorf("photos of both lots: %s %v", merged.Attributes, err)
	}
}

// P7-1b (migration 021): a collection narrows its item types and keeps its
// default sort; both round-trip through the collection export.
func TestCollectionSettings(t *testing.T) {
	ownership := uuid.MustParse("d0000000-0000-0000-0000-000000000001")
	col, err := s.CreateCollection(ctx, adminUser, model.CollectionCreate{CollectionTypeID: ownership, Name: "Épisodes",
		ItemTypeIDs: []uuid.UUID{typeEpisode}, DefaultSort: "attr.number"})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.DeleteCollection(ctx, col.ID) }()
	if len(col.ItemTypeIDs) != 1 || col.ItemTypeIDs[0] != typeEpisode || col.DefaultSort != "attr.number" ||
		col.SpecializedType() == nil || *col.SpecializedType() != typeEpisode {
		t.Fatalf("created: %+v", col)
	}

	both := []uuid.UUID{typeEpisode, typeSerie}
	sort := "-quantity"
	col, err = s.UpdateCollection(ctx, col.ID, model.CollectionUpdate{ItemTypeIDs: &both, DefaultSort: &sort})
	if err != nil || len(col.ItemTypeIDs) != 2 || col.DefaultSort != "-quantity" || col.SpecializedType() != nil {
		t.Fatalf("updated: %+v %v", col, err)
	}
	if _, err := s.UpdateCollection(ctx, col.ID, model.CollectionUpdate{ItemTypeIDs: &[]uuid.UUID{uuid.New()}}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown item type: %v", err)
	}
	none := []uuid.UUID{}
	if col, err = s.UpdateCollection(ctx, col.ID, model.CollectionUpdate{ItemTypeIDs: &none}); err != nil || len(col.ItemTypeIDs) != 0 || col.DefaultSort != "-quantity" {
		t.Errorf("all types again, sort kept: %+v %v", col, err)
	}

	// Import: the accepted types and the default sort follow, unknown types are ignored.
	file := collectionFile(t, s, col.ID)
	file.Collection.ID = uuid.New()
	file.Collection.Name = "Épisodes importés"
	file.Collection.ItemTypeIDs = []uuid.UUID{typeEpisode, uuid.New()}
	file.Collection.DefaultSort = "attr.number"
	rep, err := s.ImportCollection(ctx, adminUser, file, false)
	if err != nil || !rep.Applied {
		t.Fatalf("import: %v %+v", err, rep)
	}
	defer func() { _ = s.DeleteCollection(ctx, *rep.CollectionID) }()
	got, err := s.GetCollection(ctx, *rep.CollectionID)
	if err != nil || len(got.ItemTypeIDs) != 1 || got.ItemTypeIDs[0] != typeEpisode || got.DefaultSort != "attr.number" {
		t.Errorf("imported settings: %+v %v", got, err)
	}
}

func TestFriendships(t *testing.T) {
	a, _ := s.CreateUser(ctx, "fr_a", "fr_a@example.org", "x", model.RoleUser)
	b, _ := s.CreateUser(ctx, "fr_b", "fr_b@example.org", "x", model.RoleUser)
	c, _ := s.CreateUser(ctx, "fr_c", "fr_c@example.org", "x", model.RoleUser)
	pg := model.Pagination{Page: 1, PerPage: 20}

	req, err := s.RequestFriend(ctx, a.ID, b.ID)
	if err != nil || req.Status != model.FriendPending || req.Incoming || req.User.Username != "fr_b" {
		t.Fatalf("demande : %+v %v", req, err)
	}
	if _, err := s.RequestFriend(ctx, a.ID, b.ID); !errors.Is(err, store.ErrConflict) {
		t.Errorf("deux fois : %v", err)
	}
	if list, total, _ := s.ListFriendships(ctx, b.ID, model.FriendPending, pg); total != 1 || !list[0].Incoming || list[0].User.Username != "fr_a" {
		t.Errorf("reçue par b : %+v", list)
	}
	if _, err := s.AcceptFriendRequest(ctx, a.ID, req.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("seul le destinataire accepte : %v", err)
	}
	// Ma demande à qui m'a invité vaut acceptation.
	crossed, err := s.RequestFriend(ctx, b.ID, a.ID)
	if err != nil || crossed.ID != req.ID || crossed.Status != model.FriendAccepted || crossed.AcceptedAt == nil {
		t.Fatalf("demande croisée : %+v %v", crossed, err)
	}
	if ids, _ := s.FriendIDs(ctx, a.ID); len(ids) != 1 || ids[0] != b.ID {
		t.Errorf("amis de a : %v", ids)
	}
	if list, total, _ := s.ListFriendships(ctx, b.ID, model.FriendAccepted, pg); total != 1 || list[0].User.Username != "fr_a" {
		t.Errorf("amis de b : %+v", list)
	}

	// Un avis `friends` de a : signé pour b, note seule pour c.
	rt, _ := s.CreateReviewType(ctx, model.ReviewTypeCreate{Name: "TestFriendsReview"})
	it, _ := s.CreateItemType(ctx, model.ItemTypeCreate{Name: "TestFriends", AttributesSchema: json.RawMessage(`{"type":"object"}`)})
	_, _ = s.UpdateItemType(ctx, it.ID, model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true, Value: &rt.ID}})
	reviewed, _ := s.CreateItem(ctx, model.ItemCreate{ItemTypeID: it.ID, Attributes: json.RawMessage(`{}`)})
	if _, err := s.PutReview(ctx, reviewed.ID, a.ID, model.ReviewWrite{Rating: 4, Body: "pour mes amis", Lang: "fr", Visibility: "friends"}); err != nil {
		t.Fatal(err)
	}
	levels := []string{"members", "public"}
	if list, _, _ := s.ListItemReviews(ctx, reviewed.ID, model.ReviewListParams{Viewer: b.ID, Levels: levels}, pg); len(list) != 1 {
		t.Errorf("listé pour un ami : %d", len(list))
	}
	if list, _, _ := s.ListItemReviews(ctx, reviewed.ID, model.ReviewListParams{Viewer: c.ID, Levels: levels}, pg); len(list) != 0 {
		t.Errorf("pas listé pour un autre : %d", len(list))
	}
	if st, _ := s.GetReviewStats(ctx, reviewed.ID, c.ID, levels); st.Count != 1 || st.NoteOnly != 1 {
		t.Errorf("note seule pour un autre : %+v", st)
	}
	if st, _ := s.GetReviewStats(ctx, reviewed.ID, b.ID, levels); st.NoteOnly != 0 {
		t.Errorf("signé pour un ami : %+v", st)
	}

	// Une collection `friends` : la visibilité est acceptée par la base.
	col, err := s.CreateCollection(ctx, a.ID, model.CollectionCreate{Name: "Pour mes amis", CollectionTypeID: uuid.MustParse("d0000000-0000-0000-0000-000000000001")})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateCollection(ctx, col.ID, model.CollectionUpdate{Visibility: new("friends")}); err != nil {
		t.Errorf("visibilité friends : %v", err)
	}

	// Bloquer rompt l'amitié ; la demande du bloqué reste muette.
	if _, err := s.BlockUser(ctx, b.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	if ids, _ := s.FriendIDs(ctx, a.ID); len(ids) != 0 {
		t.Errorf("amitié rompue : %v", ids)
	}
	muted, err := s.RequestFriend(ctx, a.ID, b.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, total, _ := s.ListFriendships(ctx, b.ID, model.FriendPending, pg); total != 0 {
		t.Errorf("demande d'un bloqué cachée : %d", total)
	}
	if _, err := s.AcceptFriendRequest(ctx, b.ID, muted.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("ni acceptable : %v", err)
	}
	if _, total, _ := s.ListFriendships(ctx, a.ID, model.FriendPending, pg); total != 1 {
		t.Errorf("toujours en attente pour lui : %d", total)
	}
	if err := s.DeleteFriendship(ctx, c.ID, muted.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("un tiers ne la supprime pas : %v", err)
	}
	if err := s.DeleteFriendship(ctx, a.ID, muted.ID); err != nil {
		t.Errorf("annulation : %v", err)
	}
}

func TestFriendLinks(t *testing.T) {
	a, _ := s.CreateUser(ctx, "fl_a", "fl_a@example.org", "x", model.RoleUser)
	b, _ := s.CreateUser(ctx, "fl_b", "fl_b@example.org", "x", model.RoleUser)
	c, _ := s.CreateUser(ctx, "fl_c", "fl_c@example.org", "x", model.RoleUser)
	l, err := s.CreateFriendLink(ctx, a.ID, "hash-fl-1", time.Now().Add(time.Hour))
	if err != nil || l.Owner == nil || l.Owner.Username != "fl_a" {
		t.Fatalf("création : %+v %v", l, err)
	}
	if _, err := s.CreateFriendLink(ctx, a.ID, "hash-fl-old", time.Now().Add(-time.Hour)); err != nil {
		t.Fatal(err)
	}
	if list, _ := s.ListFriendLinks(ctx, a.ID); len(list) != 1 || list[0].ID != l.ID {
		t.Errorf("seuls les liens valides : %+v", list)
	}
	if _, err := s.GetFriendLink(ctx, "hash-fl-old"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("expiré : %v", err)
	}
	// b avait une demande en attente vers a : le lien l'accepte.
	if _, err := s.RequestFriend(ctx, b.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	f, err := s.UseFriendLink(ctx, "hash-fl-1", b.ID)
	if err != nil || f.Status != model.FriendAccepted || f.User.Username != "fl_a" {
		t.Fatalf("utilisation : %+v %v", f, err)
	}
	if _, err := s.UseFriendLink(ctx, "hash-fl-1", c.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("usage unique : %v", err)
	}
	if _, err := s.CreateFriendLink(ctx, a.ID, "hash-fl-2", time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := s.UseFriendLink(ctx, "hash-fl-2", b.ID); !errors.Is(err, store.ErrConflict) {
		t.Errorf("déjà amis : %v", err)
	}
	if _, err := s.UseFriendLink(ctx, "hash-fl-2", c.ID); err != nil {
		t.Errorf("le lien reste valide après un refus : %v", err)
	}
	if ids, _ := s.FriendIDs(ctx, a.ID); len(ids) != 2 {
		t.Errorf("amis de a : %v", ids)
	}
	l3, _ := s.CreateFriendLink(ctx, a.ID, "hash-fl-3", time.Now().Add(time.Hour))
	if err := s.DeleteFriendLink(ctx, b.ID, l3.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("seul son auteur le révoque : %v", err)
	}
	if err := s.DeleteFriendLink(ctx, a.ID, l3.ID); err != nil {
		t.Errorf("révocation : %v", err)
	}
}

func TestLoans(t *testing.T) {
	st := seededStore(t, "colec_test_loans") // OverdueLoans lists the overdue loans of every collection
	five := 5
	lot, err := st.AddCollectionItem(ctx, colMesDVDs, model.CollectionItemAdd{ItemID: itemDVD,
		Attributes: json.RawMessage(`{"condition":"good"}`), Quantity: &five})
	if err != nil {
		t.Fatal(err)
	}
	b, _ := st.CreateUser(ctx, "loan_b", "loan_b@example.org", "x", model.RoleUser)
	pg := model.Pagination{Page: 1, PerPage: 20}

	due := "2000-01-02"
	toB, err := st.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: 2, BorrowerID: &b.ID, BorrowerName: "B",
		LentAt: "2000-01-01", DueAt: &due})
	if err != nil || toB.Borrower == nil || toB.Borrower.Username != "loan_b" || !toB.Overdue || toB.Item.ID != itemDVD ||
		toB.OwnerID != shinsaberUser || toB.CollectionID != colMesDVDs {
		t.Fatalf("prêt à b : %+v %v", toB, err)
	}
	odile, err := st.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: 3, BorrowerName: "Odile"})
	if err != nil || odile.Borrower != nil || odile.LentAt == "" || odile.Overdue {
		t.Fatalf("prêt à un nom : %+v %v", odile, err)
	}
	if _, err := st.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: 1, BorrowerName: "de trop"}); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("plus d'exemplaire libre : %v", err)
	}
	// Le lot garde ses exemplaires prêtés.
	two := 2
	if _, err := st.UpdateCollectionItem(ctx, colMesDVDs, lot.ID, model.CollectionItemUpdate{Attributes: lot.Attributes, Quantity: &two}); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("quantité sous les prêts : %v", err)
	}
	if _, err := st.SplitCollectionLot(ctx, colMesDVDs, lot.ID, 1, nil); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("scission sous les prêts : %v", err)
	}
	if active, _ := st.ActiveLoans(ctx, []uuid.UUID{lot.ID}); len(active[lot.ID]) != 2 {
		t.Errorf("prêts en cours : %+v", active)
	}
	if over, _ := st.OverdueLoans(ctx, 100); len(over) != 1 || over[0].ID != toB.ID {
		t.Errorf("en retard : %+v", over)
	}
	if err := st.MarkLoansReminded(ctx, []uuid.UUID{toB.ID}); err != nil {
		t.Fatal(err)
	}
	if over, _ := st.OverdueLoans(ctx, 100); len(over) != 0 {
		t.Errorf("rappelé une fois : %+v", over)
	}
	// Nouvelle échéance : nouveau rappel possible.
	due2 := "2000-02-01"
	if _, err := st.UpdateLoan(ctx, toB.ID, model.LoanInput{Quantity: 2, LentAt: "2000-01-01", DueAt: &due2}); err != nil {
		t.Fatal(err)
	}
	if over, _ := st.OverdueLoans(ctx, 100); len(over) != 1 {
		t.Errorf("nouvelle échéance, nouveau rappel : %+v", over)
	}
	// Rendu : il libère ses exemplaires et passe à l'historique.
	ret := "2000-03-01"
	back, err := st.UpdateLoan(ctx, odile.ID, model.LoanInput{Quantity: 3, LentAt: odile.LentAt, ReturnedAt: &ret})
	if err == nil {
		t.Errorf("rendu avant d'être prêté accepté : %+v", back)
	}
	ret = odile.LentAt
	if back, err = st.UpdateLoan(ctx, odile.ID, model.LoanInput{Quantity: 3, LentAt: odile.LentAt, ReturnedAt: &ret}); err != nil || back.ReturnedAt == nil {
		t.Fatalf("rendu : %+v %v", back, err)
	}
	if _, err := st.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: 3, BorrowerName: "Paul"}); err != nil {
		t.Errorf("exemplaires libérés : %v", err)
	}
	if list, _, _ := st.ListLotLoans(ctx, lot.ID, model.Pagination{Page: 1, PerPage: 20}); len(list) != 3 || list[2].ID != odile.ID {
		t.Errorf("en cours d'abord, puis l'historique : %+v", list)
	}
	if list, total, _ := st.ListLoans(ctx, shinsaberUser, "returned", pg); total != 1 || list[0].ID != odile.ID {
		t.Errorf("mes prêts rendus : %d", total)
	}
	if list, total, _ := st.ListBorrowings(ctx, b.ID, "active", pg); total != 1 || list[0].Owner.Username != "shinsaber" {
		t.Errorf("emprunts de b : %+v", list)
	}
	// Une fusion emporte les prêts du lot fusionné.
	other, _ := st.AddCollectionItem(ctx, colMesDVDs, model.CollectionItemAdd{ItemID: itemDVD, Attributes: json.RawMessage(`{"condition":"poor"}`)})
	if _, err := st.MergeCollectionLots(ctx, colMesDVDs, lot.ID, other.ID, nil); err != nil {
		t.Fatal(err)
	}
	if list, _, _ := st.ListLotLoans(ctx, other.ID, model.Pagination{Page: 1, PerPage: 20}); len(list) != 3 {
		t.Errorf("prêts suivis : %d", len(list))
	}
	if err := st.DeleteLoan(ctx, odile.ID); err != nil {
		t.Errorf("suppression : %v", err)
	}
}

func TestGiftReservations(t *testing.T) {
	owner, _ := s.CreateUser(ctx, "gift_owner", "gift_owner@example.org", "x", model.RoleUser)
	a, _ := s.CreateUser(ctx, "gift_a", "gift_a@example.org", "x", model.RoleUser)
	b, _ := s.CreateUser(ctx, "gift_b", "gift_b@example.org", "x", model.RoleUser)
	wishlist := uuid.MustParse("d0000000-0000-0000-0000-000000000003")
	col, err := s.CreateCollection(ctx, owner.ID, model.CollectionCreate{Name: "Mes envies", CollectionTypeID: wishlist})
	if err != nil {
		t.Fatal(err)
	}
	three := 3
	lot, err := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: itemDVD, Attributes: json.RawMessage(`{}`), Quantity: &three})
	if err != nil {
		t.Fatal(err)
	}
	pg := model.Pagination{Page: 1, PerPage: 20}

	later := time.Now().AddDate(0, 0, 30).Format("2006-01-02")
	ra, err := s.CreateReservation(ctx, lot.ID, a.ID, 2, later, "la bleue")
	if err != nil || ra.OwnerID != owner.ID || ra.ItemID != itemDVD || ra.Giver.Username != "gift_a" || ra.LeftList {
		t.Fatalf("réservation de a : %+v %v", ra, err)
	}
	if _, err := s.CreateReservation(ctx, lot.ID, b.ID, 2, later, ""); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("au-delà du lot : %v", err)
	}
	// Une réservation expirée ne compte plus et sort de la vue des amis ; son offrant la garde.
	c, _ := s.CreateUser(ctx, "gift_c", "gift_c@example.org", "x", model.RoleUser)
	yesterday := time.Now().AddDate(0, 0, -1).Format("2006-01-02")
	rc, err := s.CreateReservation(ctx, lot.ID, c.ID, 1, yesterday, "")
	if err != nil || !rc.Expired || rc.ExpiresAt != yesterday {
		t.Fatalf("réservation expirée : %+v %v", rc, err)
	}
	if mine, _, _ := s.ListGifts(ctx, c.ID, "", pg); len(mine) != 1 || !mine[0].Expired {
		t.Errorf("gardée par son offrant : %+v", mine)
	}
	// Prolonger une réservation expirée : elle compte de nouveau, si le lot le permet.
	if _, err := s.UpdateReservation(ctx, rc.ID, model.ReservationUpdate{Quantity: 2, ExpiresAt: later}); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("prolongée au-delà du lot : %v", err)
	}
	if err := s.DeleteReservation(ctx, rc.ID); err != nil {
		t.Fatal(err)
	}
	soon := time.Now().AddDate(0, 0, 3).Format("2006-01-02")
	rb, err := s.CreateReservation(ctx, lot.ID, b.ID, 1, soon, "")
	if err != nil {
		t.Fatal(err)
	}
	if byLot, _ := s.LotReservations(ctx, []uuid.UUID{lot.ID}); len(byLot[lot.ID]) != 2 {
		t.Errorf("réservations du lot : %+v", byLot)
	}
	expiring, _ := s.ExpiringReservations(ctx, 100)
	var soonIDs []uuid.UUID
	for _, g := range expiring {
		if g.GiverID == b.ID {
			soonIDs = append(soonIDs, g.ID)
		}
		if g.ID == ra.ID {
			t.Errorf("échéance lointaine rappelée")
		}
	}
	if len(soonIDs) != 1 {
		t.Fatalf("bientôt expirée : %+v", expiring)
	}
	_ = s.MarkReservationsExpiryReminded(ctx, soonIDs)
	if expiring, _ := s.ExpiringReservations(ctx, 100); slices.ContainsFunc(expiring, func(g model.GiftReservation) bool { return g.ID == rb.ID }) {
		t.Errorf("rappelée une fois")
	}
	if _, err := s.UpdateReservation(ctx, rb.ID, model.ReservationUpdate{Quantity: 2, ExpiresAt: soon}); !errors.Is(err, store.ErrInvalidQuantity) {
		t.Errorf("modification au-delà du lot : %v", err)
	}
	// P7-4b : a remet son cadeau ; le propriétaire le voit, et lui seul de ses réservations.
	given, err := s.HandOverReservation(ctx, ra.ID)
	if err != nil || given.Status != model.GiftGiven || given.GivenAt == nil || given.CollectionID == nil || *given.CollectionID != col.ID {
		t.Fatalf("remise : %+v %v", given, err)
	}
	if _, err := s.HandOverReservation(ctx, ra.ID); !errors.Is(err, store.ErrConflict) {
		t.Errorf("deux fois : %v", err)
	}
	if byLot, _ := s.GivenGifts(ctx, []uuid.UUID{lot.ID}); len(byLot[lot.ID]) != 1 || byLot[lot.ID][0].ID != ra.ID {
		t.Errorf("remises vues du propriétaire : %+v", byLot)
	}
	// « Bien reçu » vers sa Possession : 2 des 3 exemplaires quittent la liste.
	owned, _ := s.CreateCollection(ctx, owner.ID, model.CollectionCreate{Name: "Possédés", CollectionTypeID: uuid.MustParse("d0000000-0000-0000-0000-000000000001")})
	if got, err := s.ReceiveGift(ctx, ra.ID, &owned.ID, json.RawMessage(`{"condition":"new"}`)); err != nil || got.Status != model.GiftReceived || !got.LeftList {
		t.Fatalf("réception : %+v %v", got, err)
	}
	if l, _ := s.GetCollectionLot(ctx, col.ID, lot.ID); l == nil || l.Quantity != 1 {
		t.Errorf("le lot garde 1 exemplaire : %+v", l)
	}
	if moved, _, _ := s.ListCollectionItems(ctx, owned.ID, pg, store.CollectionItemFilters{}); len(moved) != 1 || moved[0].Quantity != 2 {
		t.Errorf("déplacés dans la Possession : %+v", moved)
	}
	if open, n, _ := s.ListGifts(ctx, a.ID, "open", pg); n != 0 {
		t.Errorf("plus à offrir : %+v", open)
	}
	if _, n, _ := s.ListGifts(ctx, a.ID, "received", pg); n != 1 {
		t.Errorf("historique : %d", n)
	}
	// P7-4c : le destinataire retrouve le cadeau reçu ; une réservation secrète n'y paraît jamais.
	if got, n, _ := s.ListReceivedGifts(ctx, owner.ID, "", pg); n != 1 || got[0].ID != ra.ID || got[0].Giver.Username != "gift_a" {
		t.Errorf("reçus : %+v", got)
	}
	if _, n, _ := s.ListReceivedGifts(ctx, owner.ID, model.GiftGiven, pg); n != 0 {
		t.Errorf("rien à confirmer : %d", n)
	}
	// Le lot quitte la liste : la réservation reste, l'offrant à prévenir.
	if err := s.RemoveCollectionItem(ctx, col.ID, lot.ID); err != nil {
		t.Fatal(err)
	}
	gifts, total, _ := s.ListGifts(ctx, b.ID, "", pg)
	if total != 1 || !gifts[0].LeftList || gifts[0].Owner.Username != "gift_owner" || gifts[0].Item == nil {
		t.Errorf("mes cadeaux : %+v", gifts)
	}
	left, _ := s.LeftReservations(ctx, 100)
	var mine []uuid.UUID
	for _, g := range left {
		if g.GiverID == b.ID {
			mine = append(mine, g.ID)
		}
		if g.ID == ra.ID {
			t.Errorf("une réservation offerte n'est pas à rappeler")
		}
	}
	if len(mine) != 1 {
		t.Fatalf("à prévenir : %+v", left)
	}
	if err := s.MarkReservationsNotified(ctx, mine); err != nil {
		t.Fatal(err)
	}
	if left, _ := s.LeftReservations(ctx, 100); len(left) != 0 {
		for _, g := range left {
			if g.GiverID == b.ID {
				t.Errorf("prévenu une fois : %+v", g)
			}
		}
	}
	// Lot déjà retiré : la remise vaut réception.
	if got, err := s.HandOverReservation(ctx, rb.ID); err != nil || got.Status != model.GiftReceived {
		t.Errorf("remise sans lot : %+v %v", got, err)
	}
	// Reçu, le cadeau est gardé des deux côtés : le store le refuse lui aussi (P7-4c, audit Q-017).
	if err := s.DeleteReservation(ctx, rb.ID); !errors.Is(err, store.ErrConflict) {
		t.Errorf("suppression d'un cadeau reçu : %v", err)
	}
	// « Pas reçu » invalide la réservation remise.
	one := 1
	lot2, _ := s.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: itemDVD, Attributes: json.RawMessage(`{}`), Quantity: &one})
	rd, _ := s.CreateReservation(ctx, lot2.ID, c.ID, 1, later, "")
	_, _ = s.HandOverReservation(ctx, rd.ID)
	if err := s.DeclineGift(ctx, rd.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetReservation(ctx, rd.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("invalidée : %v", err)
	}
	if err := s.DeclineGift(ctx, ra.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("une réservation reçue ne se refuse plus : %v", err)
	}
	// Le propriétaire retire le lot d'une remise en attente : elle vaut réception.
	re, _ := s.CreateReservation(ctx, lot2.ID, c.ID, 1, later, "")
	_, _ = s.HandOverReservation(ctx, re.ID)
	if err := s.RemoveCollectionItem(ctx, col.ID, lot2.ID); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.GetReservation(ctx, re.ID); got == nil || got.Status != model.GiftReceived || !got.LeftList {
		t.Errorf("lot retiré, remise reçue : %+v", got)
	}
}
