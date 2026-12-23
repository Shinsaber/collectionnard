package handler_test

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

var (
	groupEdition = uuid.MustParse("b0000000-0000-0000-0000-0000000000e1")
	groupSeason  = uuid.MustParse("b0000000-0000-0000-0000-0000000000e2")
)

func groupOf(title string, owned, total int) model.CollectionGroup {
	return model.CollectionGroup{Lots: owned, Completeness: model.Completeness{
		Item:  model.StatsItem{ID: uuid.New(), ItemTypeID: groupEdition, Attributes: json.RawMessage(`{"title":"` + title + `"}`)},
		Owned: owned, Total: total}}
}

// groupStore adds the groups of a collection to mock and records the search it received.
func groupStore(mock *testutil.MockStore) (seen *store.CollectionItemFilters, parentType *uuid.UUID) {
	seen, parentType = &store.CollectionItemFilters{}, new(uuid.UUID)
	mock.ListCollectionGroupingsFn = func(context.Context, uuid.UUID) ([]model.ItemType, error) {
		return []model.ItemType{{ID: groupEdition, Name: "Edition", AttributesSchema: json.RawMessage(`{"x-label":"{title}"}`)}}, nil
	}
	mock.ListCollectionGroupsFn = func(_ context.Context, _, pt uuid.UUID, f store.CollectionItemFilters) ([]model.CollectionGroup, int, error) {
		*seen, *parentType = f, pt
		return []model.CollectionGroup{groupOf("Volume 10", 1, 2), groupOf("Zorro", 1, 1), groupOf("Éden", 2, 4), groupOf("volume 2", 3, 3)}, 5, nil
	}
	return seen, parentType
}

func readGroups(t *testing.T, body string) (g struct {
	model.CollectionGroups
	Data []model.CollectionGroup `json:"data"`
}, titles string) {
	t.Helper()
	if err := json.Unmarshal([]byte(body), &g); err != nil {
		t.Fatalf("%v: %s", err, body)
	}
	for _, d := range g.Data {
		var a struct{ Title string }
		_ = json.Unmarshal(d.Item.Attributes, &a)
		titles += a.Title + "|"
	}
	return g, titles
}

// Version 1.0, lot 6: the groups of a collection, sorted by label and paginated.
func TestCollectionGroups(t *testing.T) {
	col := sampleCollection(testutil.UserID)
	mock := &testutil.MockStore{GetCollectionFn: func(context.Context, uuid.UUID) (*model.Collection, error) { return col, nil }}
	seen, parentType := groupStore(mock)
	path := "/api/v1/collections/" + col.ID.String() + "/groups"
	get := func(query string) (int, string) {
		resp, body := call(t, mock, "GET", path+query, testutil.UserToken(), nil)
		return resp.StatusCode, body
	}

	// No default grouping: the ways to group, and no group.
	status, body := get("")
	g, _ := readGroups(t, body)
	if status != http.StatusOK || len(g.Options) != 1 || g.GroupBy != nil || g.Data == nil || len(g.Data) != 0 {
		t.Errorf("plain list: %d %s", status, body)
	}

	// Labels compared as a reader does, then paginated.
	status, body = get("?per_page=3&search=x&group_by=" + groupEdition.String())
	g, titles := readGroups(t, body)
	if status != http.StatusOK || titles != "Éden|volume 2|Volume 10|" || g.Total != 4 || g.TotalPages != 2 || g.WithoutParent != 5 ||
		*g.GroupBy != groupEdition || g.Data[0].Owned != 2 || g.Data[0].Total != 4 || g.Data[0].Lots != 2 {
		t.Errorf("page 1: %d %s", status, body)
	}
	if seen.Search != "x" || *parentType != groupEdition {
		t.Errorf("search not transmitted: %+v", seen)
	}
	if _, titles = readGroups(t, func() string { _, b := get("?per_page=3&page=2&group_by=" + groupEdition.String()); return b }()); titles != "Zorro|" {
		t.Errorf("page 2: %s", titles)
	}
	if status, body = get("?page=9&group_by=" + groupEdition.String()); status != http.StatusOK || !strings.Contains(body, `"data":[]`) {
		t.Errorf("past the end: %d %s", status, body)
	}

	// The default of the collection, that `none` sets aside.
	col.GroupBy = &groupEdition
	if _, body = get(""); !strings.Contains(body, "Zorro") {
		t.Errorf("default grouping ignored: %s", body)
	}
	if _, body = get("?group_by=none"); strings.Contains(body, "Zorro") {
		t.Errorf("group_by=none: %s", body)
	}
	// A type that groups nothing here gives the plain list.
	if status, body = get("?group_by=" + groupSeason.String()); status != http.StatusOK || !strings.Contains(body, `"group_by":null`) {
		t.Errorf("type without group: %d %s", status, body)
	}
	if status, body = get("?group_by=edition"); status != http.StatusBadRequest {
		t.Errorf("invalid group_by: %d %s", status, body)
	}
	if status, body = get("?item_type_id=x"); status != http.StatusBadRequest {
		t.Errorf("invalid search: %d %s", status, body)
	}

	col.UserID = uuid.New()
	if status, body = get(""); status != http.StatusNotFound {
		t.Errorf("collection of another: %d %s", status, body)
	}
}

// The lots of one group: `parent`, or `none` with the type of the parents.
func TestCollectionItems_Group(t *testing.T) {
	col := sampleCollection(testutil.UserID)
	col.DefaultSort = "-quantity"
	var f store.CollectionItemFilters
	mock := &testutil.MockStore{
		GetCollectionFn: func(context.Context, uuid.UUID) (*model.Collection, error) { return col, nil },
		ListCollectionItemsFn: func(_ context.Context, _ uuid.UUID, _ model.Pagination, in store.CollectionItemFilters) ([]model.CollectionItem, int, error) {
			f = in
			return nil, 0, nil
		},
	}
	get := func(query string) int {
		f = store.CollectionItemFilters{}
		resp, _ := call(t, mock, "GET", "/api/v1/collections/"+col.ID.String()+"/items"+query, testutil.UserToken(), nil)
		return resp.StatusCode
	}
	parent := uuid.New()
	if s := get("?parent=" + parent.String()); s != http.StatusOK || f.Group == nil || *f.Group.Parent != parent || f.Sort != "" {
		t.Errorf("lots of a parent follow their rank: %d %+v", s, f)
	}
	if s := get("?sort=created_at&parent=" + parent.String()); s != http.StatusOK || f.Sort != "created_at" {
		t.Errorf("explicit sort: %d %+v", s, f)
	}
	if s := get("?parent=none&group_by=" + groupEdition.String()); s != http.StatusOK || f.Group == nil || f.Group.Parent != nil ||
		f.Group.WithoutParentOf != groupEdition || f.Sort != "-quantity" {
		t.Errorf("lots without a parent: %d %+v", s, f)
	}
	for _, q := range []string{"?parent=none", "?parent=none&group_by=none", "?parent=volume"} {
		if s := get(q); s != http.StatusBadRequest {
			t.Errorf("%s: %d", q, s)
		}
	}
}

// Other readers: same visibility as the collection, by its page or by a share link.
func TestCollectionGroups_Public(t *testing.T) {
	f, mock := newSharing("public")
	groupStore(mock)
	f.col.GroupBy = &groupEdition
	mock.GetSharedCollectionIDFn = func(context.Context, string) (uuid.UUID, error) { return f.col.ID, nil }
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	base := "/api/v1/public/collections/" + f.col.ID.String()
	check := func(path string, want int, header ...string) {
		t.Helper()
		status, _, raw := callJSON(t, srv, http.MethodGet, path, "", nil, header...)
		if status != want || (want == http.StatusOK && !strings.Contains(string(raw), "Zorro")) {
			t.Errorf("%s: %d %s", path, status, raw)
		}
	}
	check(base+"/groups", http.StatusOK)
	check(base+"/items?parent=none", http.StatusBadRequest) // without group_by
	f.col.Visibility = "private"
	check(base+"/groups", http.StatusNotFound)
	check("/api/v1/share/groups", http.StatusOK, "X-Token", "secret")
	check("/api/v1/share/groups", http.StatusBadRequest) // no token
}

// The default grouping is the source of a composition relation.
func TestCollectionSettings_GroupBy(t *testing.T) {
	col := sampleCollection(testutil.UserID)
	var updated model.CollectionUpdate
	mock := &testutil.MockStore{
		GetCollectionFn: func(context.Context, uuid.UUID) (*model.Collection, error) { return col, nil },
		ListRelationTypesFn: func(_ context.Context, _ model.Pagination, source, _ *uuid.UUID) ([]model.RelationType, int, error) {
			schema := `{"type":"object"}`
			if *source == groupEdition {
				schema = `{"type":"object","x-completeness":true}`
			}
			return []model.RelationType{{AttributesSchema: json.RawMessage(schema)}}, 1, nil
		},
		CreateCollectionFn: func(_ context.Context, _ uuid.UUID, in model.CollectionCreate) (*model.Collection, error) {
			return &model.Collection{GroupBy: in.GroupBy}, nil
		},
		UpdateCollectionFn: func(_ context.Context, _ uuid.UUID, in model.CollectionUpdate) (*model.Collection, error) {
			updated = in
			return col, nil
		},
	}
	send := func(method, path, body string) (int, string) {
		resp, out := call(t, mock, method, path, testutil.UserToken(), strings.NewReader(body))
		return resp.StatusCode, out
	}
	create := `{"collection_type_id":"` + col.CollectionTypeID.String() + `","name":"x","group_by":"`
	if s, body := send("POST", "/api/v1/collections", create+groupEdition.String()+`"}`); s != http.StatusCreated || !strings.Contains(body, groupEdition.String()) {
		t.Errorf("create: %d %s", s, body)
	}
	if s, body := send("POST", "/api/v1/collections", create+groupSeason.String()+`"}`); s != http.StatusUnprocessableEntity || !strings.Contains(body, "validation_error") {
		t.Errorf("create, type that contains nothing: %d %s", s, body)
	}
	path := "/api/v1/collections/" + col.ID.String()
	if s, body := send("PUT", path, `{"group_by":"`+groupSeason.String()+`"}`); s != http.StatusUnprocessableEntity {
		t.Errorf("update, type that contains nothing: %d %s", s, body)
	}
	if s, _ := send("PUT", path, `{"group_by":null}`); s != http.StatusOK || !updated.GroupBy.Set || updated.GroupBy.Value != nil {
		t.Errorf("cleared: %d %+v", s, updated.GroupBy)
	}
	if s, _ := send("PUT", path, `{"name":"y"}`); s != http.StatusOK || updated.GroupBy.Set {
		t.Errorf("absent: %d %+v", s, updated.GroupBy)
	}
}
