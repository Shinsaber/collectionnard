//go:build integration

package store_test

import (
	"errors"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// tokenHash is a fresh value of the shape of a SHA-256 hash in hex (64 characters).
func tokenHash() string {
	return strings.ReplaceAll(uuid.NewString()+uuid.NewString(), "-", "")[:64]
}

func TestSetPassword(t *testing.T) {
	u := member(t, s, "pw", model.RoleUser)
	session := tokenHash()
	if err := s.CreateRefreshToken(ctx, u.ID, session, time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := s.SetPassword(ctx, u.ID, "new-hash"); err != nil {
		t.Fatal(err)
	}
	if h, err := s.GetUserPasswordHash(ctx, u.ID); err != nil || h != "new-hash" {
		t.Errorf("password: %q %v", h, err)
	}
	if _, hash, err := s.GetUserByUsername(ctx, u.Username); err != nil || hash != "new-hash" {
		t.Errorf("login reads the new hash: %q %v", hash, err)
	}
	// Changing the password closes the sessions.
	if _, err := s.RotateRefreshToken(ctx, session, tokenHash(), time.Now().Add(time.Hour)); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("refresh token kept: %v", err)
	}
	if err := s.SetPassword(ctx, uuid.New(), "x"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown account: %v", err)
	}
	if _, err := s.GetUserPasswordHash(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("hash of an unknown account: %v", err)
	}
	if _, err := s.GetUserByID(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown account: %v", err)
	}
	if err := s.CreatePasswordReset(ctx, uuid.New(), tokenHash(), adminUser, time.Now().Add(time.Hour)); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("reset link for an unknown account: %v", err)
	}
	if _, err := s.GetInvitation(ctx, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown invitation: %v", err)
	}
}

// Lists without anything to list are empty, never null (the API sends `[]`).
func TestEmptyResults(t *testing.T) {
	u := member(t, s, "empty", model.RoleUser)
	pg := model.Pagination{Page: 1, PerPage: 20}

	me, err := s.GetUserStats(ctx, u.ID)
	if err != nil || me.Collections == nil || me.ItemsByType == nil || me.TotalCollections != 0 || me.DistinctItems != 0 {
		t.Errorf("user without collection: %+v %v", me, err)
	}
	col := ownCollection(t, u.ID, ownershipType)
	st, err := s.GetCollectionStats(ctx, col.ID, nil)
	if err != nil || st.TotalItems != 0 || st.Completeness == nil || st.ItemTypes == nil || st.ItemsByType == nil || st.CompletenessTruncated {
		t.Errorf("empty collection: %+v %v", st, err)
	}

	if err := s.CreateNotifications(ctx, nil, model.NotifyProposalAccepted, nil); err != nil {
		t.Errorf("nobody to notify: %v", err)
	}
	list, total, unread, err := s.ListNotifications(ctx, u.ID, pg)
	if err != nil || list == nil || total != 0 || unread != 0 {
		t.Errorf("no notification: %v %d %d %v", list, total, unread, err)
	}

	if ids, err := s.FriendIDs(ctx, uuid.Nil); err != nil || ids != nil {
		t.Errorf("anonymous reader has no friend: %v %v", ids, err)
	}
	if items, err := s.FindItemsByAttribute(ctx, typeSerie, []string{"external_ids", "wikidata"}, nil, false); err != nil || items != nil {
		t.Errorf("no value to look for: %v %v", items, err)
	}
	if items, err := s.FindItemsByAttribute(ctx, typeSerie, nil, []string{"Q1"}, false); err != nil || items != nil {
		t.Errorf("no path: %v %v", items, err)
	}
	if rels, err := s.ListRelationsBetween(ctx, nil); err != nil || rels != nil {
		t.Errorf("no item: %v %v", rels, err)
	}

	h, err := s.GetItemHistory(ctx, uuid.New())
	if err != nil || h.Entries == nil || len(h.Entries) != 0 || h.Created != nil || h.Truncated {
		t.Errorf("history of an unknown item: %+v %v", h, err)
	}
	// A graph keeps at least its root: zero nodes means one.
	g, err := s.GetItemGraph(ctx, itemSerie, 1, 0, nil)
	if err != nil || g.Root.ID != itemSerie || len(g.Nodes) != 0 || !g.Truncated {
		t.Errorf("graph of one node: %+v %v", g, err)
	}
}

// An empty database (no domain installed) still gives a snapshot whose lists are empty.
func TestOfflineSnapshot_EmptyCatalog(t *testing.T) {
	st := freshStore(t, "colec_test_empty_catalog")
	u, err := st.CreateUser(ctx, "alone", "alone@example.org", "x", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	snap, err := st.GetOfflineSnapshot(ctx, u.ID)
	if err != nil || snap.ItemTypes == nil || snap.CollectionTypes == nil || len(snap.ItemTypes) != 0 || snap.Collections == nil {
		t.Errorf("snapshot: %+v %v", snap, err)
	}
	stats, err := st.GetStats(ctx)
	if err != nil || stats.TotalItems != 0 || len(stats.ItemsByType) != 0 {
		t.Errorf("stats: %+v %v", stats, err)
	}
}

// The history of an item stops at model.MaxHistory entries and says so.
func TestItemHistory_Truncated(t *testing.T) {
	c := newOwnCatalog(t, `{"type":"object"}`)
	conn := schemaConn(t)
	// MaxHistory updates in one statement block: with the creation, one entry too many.
	if _, err := conn.Exec(ctx, `DO $$ BEGIN
		FOR n IN 1..`+strconv.Itoa(model.MaxHistory)+` LOOP
			UPDATE items SET attributes = jsonb_build_object('n', n) WHERE id = '`+c.a.ID.String()+`';
		END LOOP; END $$`); err != nil {
		t.Fatal(err)
	}
	h, err := s.GetItemHistory(ctx, c.a.ID)
	if err != nil || len(h.Entries) != model.MaxHistory || !h.Truncated || h.Entries[0].Version != model.MaxHistory+1 {
		t.Fatalf("truncated history: %d entries, truncated %v, %v", len(h.Entries), h.Truncated, err)
	}
	// The creation, cut from the list, is still given apart.
	if h.Created == nil || h.Created.Version != 1 {
		t.Errorf("creation: %+v", h.Created)
	}
}

func TestInstallDomains_Unknown(t *testing.T) {
	if _, err := s.InstallDomains(ctx, "no-such-domain"); err == nil || !strings.Contains(err.Error(), "no-such-domain") {
		t.Errorf("unknown domain: %v", err)
	}
}

// A package newer than the version installed is reported as an update.
func TestListDomains_UpdateAvailable(t *testing.T) {
	dbURL := createDatabase(t, "colec_test_domain_update", seedDBName)
	st, err := store.NewPgStore(ctx, dbURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(st.Close)
	conn, err := pgx.Connect(ctx, dbURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })
	if _, err := conn.Exec(ctx, `UPDATE meta_type_origins SET package_version = 0 WHERE domain = 'tv'`); err != nil {
		t.Fatal(err)
	}
	list, err := st.ListDomains(ctx)
	if err != nil {
		t.Fatal(err)
	}
	status := map[string]string{}
	for _, d := range list {
		status[d.ID] = d.Status
	}
	if status["tv"] != model.DomainUpdateAvailable || status["collections"] != model.DomainUpToDate || status["books"] != model.DomainNotInstalled {
		t.Errorf("statuses: %v", status)
	}
}

func TestImportCollection_FileErrors(t *testing.T) {
	u := member(t, s, "imp_file", model.RoleUser)
	for name, exp := range map[string]*model.CollectionExport{
		"format":  {Format: "colec-catalog", Version: model.ExportVersion, Collection: model.CollectionExportHeader{Name: "x"}},
		"version": {Format: model.CollectionFormat, Version: model.ExportVersion + 1, Collection: model.CollectionExportHeader{Name: "x"}},
		"name":    {Format: model.CollectionFormat, Version: model.ExportVersion},
		"too many entries (audit S-034)": {Format: model.CollectionFormat, Version: model.ExportVersion,
			Collection: model.CollectionExportHeader{Name: "x"}, Items: make([]model.CollectionExportItem, model.MaxImportEntries+1)},
	} {
		rep, err := s.ImportCollection(ctx, u.ID, exp, false)
		if err != nil || rep.Applied || len(rep.Errors) != 1 || rep.Errors[0].Index != -1 {
			t.Errorf("%s: %+v %v", name, rep, err)
		}
	}
	// A line without item: reported at its place, nothing written.
	exp := &model.CollectionExport{Format: model.CollectionFormat, Version: model.ExportVersion,
		Collection: model.CollectionExportHeader{ID: uuid.New(), Name: unique("imp"), CollectionType: model.ExportMetaType{ID: ownershipType}},
		Items:      []model.CollectionExportItem{{ItemID: itemDVD, Quantity: 1}, {Quantity: 1}}}
	rep, err := s.ImportCollection(ctx, u.ID, exp, false)
	if err != nil || rep.Applied || len(rep.Errors) != 1 || rep.Errors[0].Entity != model.EntityItems || rep.Errors[0].Index != 1 {
		t.Fatalf("line without item: %+v %v", rep, err)
	}
	if _, total, _ := s.ListCollections(ctx, u.ID, model.Pagination{Page: 1, PerPage: 20}, nil); total != 0 {
		t.Errorf("nothing written: %d collections", total)
	}
}
