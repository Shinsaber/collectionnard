package handler_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// world is an in-memory proposal store: statuses guarded like the SQL one.
type world struct {
	proposals map[uuid.UUID]*model.Proposal
	current   map[uuid.UUID]json.RawMessage // current attributes of catalog items
	dryRuns   int
	importErr bool
	tags      map[uuid.UUID][]string // current tags of catalog items
	origin    string                 // origin the dry run was made under
	applied   *model.CatalogExport
	actor     store.Actor
	waiting   int
	seen      *model.ProposalBase // what an acceptance compared the proposal to
	meanwhile func()              // a write between this comparison and the acceptance
}

func newWorld() (*world, *testutil.MockStore) {
	wd := &world{proposals: map[uuid.UUID]*model.Proposal{}, current: map[uuid.UUID]json.RawMessage{}}
	move := func(id uuid.UUID, from []string, to string) (*model.Proposal, error) {
		p, ok := wd.proposals[id]
		if !ok {
			return nil, store.ErrNotFound
		}
		if !slices.Contains(from, p.Status) {
			return nil, store.ErrConflict
		}
		p.Status = to
		return p, nil
	}
	mock := &testutil.MockStore{
		CreateProposalFn: func(_ context.Context, author uuid.UUID, in model.ProposalInput) (*model.Proposal, error) {
			p := &model.Proposal{ID: uuid.New(), Kind: in.Kind, Status: model.ProposalDraft, Title: in.Title,
				Payload: in.Payload, ItemID: in.ItemID, AuthorID: author, CreatedAt: time.Now()}
			wd.proposals[p.ID] = p
			return p, nil
		},
		GetProposalFn: func(_ context.Context, id uuid.UUID) (*model.Proposal, error) {
			if p, ok := wd.proposals[id]; ok {
				c := *p
				return &c, nil
			}
			return nil, store.ErrNotFound
		},
		SubmitProposalFn: func(_ context.Context, id uuid.UUID, base *model.ProposalBase) (*model.Proposal, error) {
			p, err := move(id, []string{model.ProposalDraft, model.ProposalChangesRequested}, model.ProposalPending)
			if err == nil {
				p.Base = base
			}
			return p, err
		},
		ReviewProposalFn: func(_ context.Context, id uuid.UUID, status string, _ uuid.UUID, _ string) (*model.Proposal, error) {
			return move(id, []string{model.ProposalPending}, status)
		},
		WithdrawProposalFn: func(_ context.Context, id uuid.UUID) (*model.Proposal, error) {
			return move(id, []string{model.ProposalDraft, model.ProposalPending, model.ProposalChangesRequested}, model.ProposalWithdrawn)
		},
		ImportCatalogFn: func(ctx context.Context, _ *model.CatalogExport, dryRun bool) (*model.ImportReport, error) {
			wd.dryRuns++
			wd.origin = store.ActorFrom(ctx).Origin
			rep := model.NewImportReport(dryRun)
			if wd.importErr {
				rep.Errors = append(rep.Errors, model.ImportError{Entity: model.EntityItems, Message: "invalid"})
			}
			return rep, nil
		},
		EntitySnapshotFn: func(_ context.Context, items, _ []uuid.UUID) (*model.ProposalBase, error) {
			b := &model.ProposalBase{Items: map[uuid.UUID]json.RawMessage{}, Relations: map[uuid.UUID]json.RawMessage{}, Tags: wd.tags}
			for _, id := range items {
				if a, ok := wd.current[id]; ok {
					b.Items[id] = a
				}
			}
			return b, nil
		},
		AcceptCatalogProposalFn: func(ctx context.Context, id, _ uuid.UUID, payload *model.CatalogExport, seen *model.ProposalBase, _ string) (*model.ImportReport, error) {
			wd.seen = seen
			if wd.meanwhile != nil {
				wd.meanwhile()
				wd.meanwhile = nil
				return nil, store.ErrProposalStale
			}
			if _, err := move(id, []string{model.ProposalPending}, model.ProposalAccepted); err != nil {
				return nil, err
			}
			wd.applied, wd.actor = payload, store.ActorFrom(ctx)
			rep := model.NewImportReport(false)
			rep.Applied = true
			return rep, nil
		},
		ProposalQuotaUsageFn: func(_ context.Context, _ uuid.UUID) (int, int, int, error) {
			return wd.waiting, 0, 0, nil
		},
	}
	return wd, mock
}

func payloadFor(itemID uuid.UUID, attrs string) map[string]any {
	return map[string]any{"items": []map[string]any{{
		"id": itemID, "item_type_id": testutil.SampleItemType().ID, "attributes": json.RawMessage(attrs),
	}}}
}

func create(t *testing.T, srv *httptest.Server, token string, body map[string]any) (int, string, model.Proposal) {
	t.Helper()
	status, code, raw := callJSON(t, srv, http.MethodPost, "/api/v1/proposals", token, body)
	var p model.Proposal
	_ = json.Unmarshal(raw, &p)
	return status, code, p
}

func TestProposal_SubmitAndModerate(t *testing.T) {
	wd, mock := newWorld()
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	existing := uuid.New()
	wd.current[existing] = json.RawMessage(`{"titre":"Avant"}`)

	// Méta-types refusés ; brouillon puis soumission (simulation d'import, instantané de départ).
	bad := map[string]any{"kind": "catalog", "title": "x", "payload": map[string]any{"item_types": []map[string]any{{"id": uuid.New()}}}}
	if status, code, _ := create(t, srv, testutil.UserToken(), bad); status != http.StatusUnprocessableEntity || code != "proposal_meta_types" {
		t.Errorf("meta types: %d %s", status, code)
	}
	status, _, p := create(t, srv, testutil.UserToken(), map[string]any{
		"kind": "catalog", "title": "Corriger le titre", "payload": payloadFor(existing, `{"titre":"Après"}`),
	})
	if status != http.StatusCreated || p.Status != model.ProposalDraft {
		t.Fatalf("draft: %d %+v", status, p)
	}
	base := "/api/v1/proposals/" + p.ID.String()
	if status, _, _ := callJSON(t, srv, http.MethodGet, base, testutil.ContributorToken(), nil); status != http.StatusNotFound {
		t.Errorf("a moderator never sees a draft: %d", status)
	}
	if status, _, raw := callJSON(t, srv, http.MethodPost, base+"/submit", testutil.UserToken(), nil); status != http.StatusOK || wd.dryRuns != 1 {
		t.Fatalf("submit: %d %s", status, raw)
	}
	if b := wd.proposals[p.ID].Base; b == nil || string(b.Items[existing]) != `{"titre":"Avant"}` {
		t.Errorf("base: %+v", b)
	}

	// Droits de modération.
	if status, _, _ := callJSON(t, srv, http.MethodPost, base+"/accept", testutil.UserToken(), nil); status != http.StatusForbidden {
		t.Errorf("member accepts: %d", status)
	}
	if status, _, _ := callJSON(t, srv, http.MethodPost, base+"/reject", testutil.AdminToken(), map[string]string{"comment": " "}); status != http.StatusBadRequest {
		t.Errorf("reject without comment: %d", status)
	}

	// L'item a changé depuis : conflit, puis acceptation une fois tranché.
	wd.current[existing] = json.RawMessage(`{"titre":"Entre-temps"}`)
	status, code, raw := callJSON(t, srv, http.MethodPost, base+"/accept", testutil.ContributorToken(), map[string]any{})
	if status != http.StatusConflict || code != "proposal_conflict" {
		t.Fatalf("conflict: %d %s %s", status, code, raw)
	}
	status, _, raw = callJSON(t, srv, http.MethodPost, base+"/accept", testutil.ContributorToken(),
		map[string]any{"conflicts_resolved": true, "payload": payloadFor(existing, `{"titre":"Tranché"}`)})
	if status != http.StatusOK || wd.proposals[p.ID].Status != model.ProposalAccepted {
		t.Fatalf("accept: %d %s", status, raw)
	}
	if string(wd.applied.Items[0].Attributes) != `{"titre":"Tranché"}` {
		t.Errorf("moderator's correction not applied: %s", wd.applied.Items[0].Attributes)
	}
	if wd.actor.UserID != testutil.UserID || wd.actor.Origin != store.OriginProposal || wd.actor.Ref != p.ID.String() {
		t.Errorf("writes must be credited to the author: %+v", wd.actor)
	}
	if status, code, _ := callJSON(t, srv, http.MethodPost, base+"/accept", testutil.AdminToken(), nil); status != http.StatusConflict || code != "proposal_state" {
		t.Errorf("accept twice: %d %s", status, code)
	}
	if status, _, _ := callJSON(t, srv, http.MethodPost, base+"/comments", testutil.UserToken(), map[string]string{"body": "merci"}); status != http.StatusConflict {
		t.Errorf("comment on a decided proposal: %d", status)
	}
}

func TestProposal_OwnAndInvalidAndQuota(t *testing.T) {
	wd, mock := newWorld()
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	body := map[string]any{"kind": "catalog", "title": "Nouveau", "submit": true, "payload": payloadFor(uuid.New(), `{"titre":"X"}`)}

	// Un contributeur ne modère pas sa propre proposition.
	_, _, own := create(t, srv, testutil.ContributorToken(), body)
	if status, code, _ := callJSON(t, srv, http.MethodPost, "/api/v1/proposals/"+own.ID.String()+"/accept", testutil.ContributorToken(), nil); status != http.StatusForbidden || code != "own_proposal" {
		t.Errorf("own proposal: %d %s", status, code)
	}

	// Simulation d'import en échec : 422 avec le rapport, reste en brouillon.
	wd.importErr = true
	status, code, _ := create(t, srv, testutil.UserToken(), body)
	if status != http.StatusUnprocessableEntity || code != "proposal_invalid" {
		t.Errorf("invalid: %d %s", status, code)
	}
	wd.importErr = false

	// Quota atteint (5 en attente).
	wd.waiting = 5
	if status, code, _ := create(t, srv, testutil.UserToken(), body); status != http.StatusConflict || code != "proposal_quota" {
		t.Errorf("quota: %d %s", status, code)
	}
	// Contributeurs sans quota.
	if status, _, _ := create(t, srv, testutil.ContributorToken(), body); status != http.StatusCreated {
		t.Errorf("contributor quota: %d", status)
	}
}

func TestProposal_ChangesRequestedAndReports(t *testing.T) {
	wd, mock := newWorld()
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	if status, _, _ := create(t, srv, testutil.UserToken(), map[string]any{"kind": "report", "title": "Erreur", "description": "faux"}); status != http.StatusBadRequest {
		t.Errorf("report without item: %d", status)
	}
	_, _, rep := create(t, srv, testutil.UserToken(), map[string]any{
		"kind": "report", "title": "Erreur", "description": "Mauvais tome", "item_id": uuid.New(), "submit": true,
	})
	base := "/api/v1/proposals/" + rep.ID.String()
	if status, _, _ := callJSON(t, srv, http.MethodPost, base+"/request-changes", testutil.AdminToken(), map[string]string{"comment": "Lequel ?"}); status != http.StatusOK {
		t.Fatalf("request changes: %d", status)
	}
	if wd.proposals[rep.ID].Status != model.ProposalChangesRequested {
		t.Errorf("status: %s", wd.proposals[rep.ID].Status)
	}
	if status, _, _ := callJSON(t, srv, http.MethodPost, base+"/submit", testutil.UserToken(), nil); status != http.StatusOK {
		t.Errorf("resubmit: %d", status)
	}
	if status, _, _ := callJSON(t, srv, http.MethodPost, base+"/accept", testutil.AdminToken(), nil); status != http.StatusOK || wd.proposals[rep.ID].Status != model.ProposalAccepted {
		t.Errorf("report handled: %d", status)
	}
	if wd.dryRuns != 0 {
		t.Error("a report never imports")
	}
	if status, _, _ := callJSON(t, srv, http.MethodPost, base+"/withdraw", testutil.UserToken(), nil); status != http.StatusConflict {
		t.Errorf("withdraw after decision: %d", status)
	}
}

func TestFindDuplicates(t *testing.T) {
	typ := &model.ItemType{ID: uuid.New(), Name: "Volume", AttributesSchema: json.RawMessage(
		`{"type":"object","properties":{"isbn":{"type":"array","items":{"type":"string"},"x-identifier":true},"title":{"type":"string"}}}`)}
	same := model.Item{ID: uuid.New(), ItemTypeID: typ.ID, Attributes: json.RawMessage(`{"isbn":["977","978"]}`)}
	var asked []string
	mock := &testutil.MockStore{
		GetItemTypeFn: func(_ context.Context, _ uuid.UUID) (*model.ItemType, error) { return typ, nil },
		FindItemsByAttributeFn: func(_ context.Context, _ uuid.UUID, path, values []string, _ bool) ([]model.Item, error) {
			asked = append(asked, path...)
			if slices.Contains(values, "978") {
				return []model.Item{same}, nil
			}
			return nil, nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	status, _, raw := callJSON(t, srv, http.MethodPost, "/api/v1/items/duplicates", testutil.UserToken(),
		map[string]any{"item_type_id": typ.ID, "attributes": map[string]any{"isbn": []string{"979", "978"}, "title": "X"}})
	var got []model.Duplicate
	if status != http.StatusOK || json.Unmarshal(raw, &got) != nil || len(got) != 1 || got[0].Field != "isbn" || got[0].Value != "978" || got[0].Item.ID != same.ID {
		t.Fatalf("duplicates: %d %s", status, raw)
	}
	if !slices.Equal(asked, []string{"isbn"}) {
		t.Errorf("only identifier fields are searched: %v", asked)
	}
	_, _, raw = callJSON(t, srv, http.MethodPost, "/api/v1/items/duplicates", testutil.UserToken(),
		map[string]any{"item_type_id": typ.ID, "attributes": map[string]any{"isbn": []string{"978"}}, "exclude_id": same.ID})
	if string(raw) != "[]\n" && string(raw) != "[]" {
		t.Errorf("the edited item is not its own duplicate: %s", raw)
	}
}

func TestProposalQuota(t *testing.T) {
	mock := &testutil.MockStore{
		ProposalQuotaUsageFn: func(_ context.Context, _ uuid.UUID) (int, int, int, error) { return 2, 3, 4, nil },
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	status, _, raw := callJSON(t, srv, http.MethodGet, "/api/v1/proposals/quota", testutil.UserToken(), nil)
	var q model.ProposalQuota
	if status != http.StatusOK || json.Unmarshal(raw, &q) != nil {
		t.Fatalf("quota: %d %s", status, raw)
	}
	want := model.ProposalQuota{Waiting: 2, Limit: 8, Accepted: 3, Base: 5, Max: 50, Today: 4, DailyLimit: 20}
	if q != want {
		t.Errorf("member quota: %+v", q)
	}
	_, _, raw = callJSON(t, srv, http.MethodGet, "/api/v1/proposals/quota", testutil.ContributorToken(), nil)
	if json.Unmarshal(raw, &q) != nil || !q.Unlimited {
		t.Errorf("contributor: %s", raw)
	}
}

// Une proposition ne porte que des items et des relations : écrire un méta-type est réservé aux admins, types
// d'avis compris. Vérifié à la création, à l'acceptation avec une charge corrigée par le relecteur, et à
// l'acceptation d'une charge enregistrée avant que le champ soit refusé.
// Audit S-009
func TestProposal_NoMetaTypeInPayload(t *testing.T) {
	wd, mock := newWorld()
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	metaType := []map[string]any{{"id": uuid.New(), "name": "Glissé", "attributes_schema": map[string]any{"type": "object"}}}
	for _, field := range []string{"item_types", "collection_types", "relation_types", "review_types"} {
		bad := map[string]any{"kind": "catalog", "title": "x", "payload": map[string]any{field: metaType}}
		if status, code, _ := create(t, srv, testutil.UserToken(), bad); status != http.StatusUnprocessableEntity || code != "proposal_meta_types" {
			t.Errorf("%s à la création : %d %s", field, status, code)
		}
	}

	existing := uuid.New()
	wd.current[existing] = json.RawMessage(`{"titre":"Avant"}`)
	// Une liste vide de méta-types n'en est pas un : l'export du front en porte.
	clean := payloadFor(existing, `{"titre":"Après"}`)
	clean["review_types"], clean["item_types"] = []any{}, []any{}
	status, _, p := create(t, srv, testutil.UserToken(), map[string]any{"kind": "catalog", "title": "Corriger", "payload": clean})
	if status != http.StatusCreated {
		t.Fatalf("listes vides : %d", status)
	}
	base := "/api/v1/proposals/" + p.ID.String()
	if status, _, raw := callJSON(t, srv, http.MethodPost, base+"/submit", testutil.UserToken(), nil); status != http.StatusOK {
		t.Fatalf("submit: %d %s", status, raw)
	}

	// Le relecteur ne peut pas davantage glisser un type dans sa correction.
	corrected := payloadFor(existing, `{"titre":"Tranché"}`)
	corrected["review_types"] = metaType
	if status, code, _ := callJSON(t, srv, http.MethodPost, base+"/accept", testutil.ContributorToken(),
		map[string]any{"payload": corrected}); status != http.StatusUnprocessableEntity || code != "proposal_meta_types" {
		t.Errorf("review_types dans la correction du relecteur : %d %s", status, code)
	}
	// Une charge enregistrée avant le correctif est recontrôlée à l'acceptation.
	wd.proposals[p.ID].Payload.ReviewTypes = []model.ExportReviewType{{ExportMetaType: model.ExportMetaType{ID: uuid.New(), Name: "Ancien"}}}
	if status, code, _ := callJSON(t, srv, http.MethodPost, base+"/accept", testutil.ContributorToken(), nil); status != http.StatusUnprocessableEntity || code != "proposal_meta_types" {
		t.Errorf("review_types dans la charge enregistrée : %d %s", status, code)
	}
	if wd.applied != nil || wd.proposals[p.ID].Status != model.ProposalPending {
		t.Errorf("rien ne doit être importé : %+v, état %s", wd.applied, wd.proposals[p.ID].Status)
	}
}

// Audit S-031: what a proposal changes is shown to its reviewer: the tags changed since are a conflict, the ends of its
// relations have a name, and the dry run of the submission follows the rules of the acceptance.
func TestProposal_TagsAndLinkedItems(t *testing.T) {
	wd, mock := newWorld()
	existing, linked := uuid.New(), uuid.New()
	mock.ItemRefsFn = func(_ context.Context, ids []uuid.UUID, lang string) ([]model.ProposalItemRef, error) {
		if !slices.Equal(ids, []uuid.UUID{linked}) || lang != "fr" {
			t.Errorf("named: %v %s", ids, lang)
		}
		return []model.ProposalItemRef{{ID: linked, Label: "Hachette"}}, nil
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	wd.current[existing] = json.RawMessage(`{"titre":"Avant"}`)
	wd.tags = map[uuid.UUID][]string{existing: {"bd"}}

	propose := func(tags any) string {
		t.Helper()
		payload := payloadFor(existing, `{"titre":"Avant"}`)
		if tags != nil {
			payload["items"].([]map[string]any)[0]["tags"] = tags
		}
		payload["relations"] = []map[string]any{{"id": uuid.New(), "relation_type_id": uuid.New(), "source_item_id": linked,
			"target_item_id": existing, "attributes": map[string]any{}}}
		status, code, p := create(t, srv, testutil.UserToken(), map[string]any{"kind": "catalog", "title": "x", "payload": payload, "submit": true})
		if status != http.StatusCreated {
			t.Fatalf("submit: %d %s", status, code)
		}
		return "/api/v1/proposals/" + p.ID.String()
	}
	tagged, silent := propose([]string{" Humour"}), propose(nil)
	if wd.origin != store.OriginProposal {
		t.Errorf("dry run under the origin %q", wd.origin)
	}
	_, _, raw := callJSON(t, srv, http.MethodGet, tagged, testutil.ContributorToken(), nil)
	var p model.Proposal
	if err := json.Unmarshal(raw, &p); err != nil || len(p.LinkedItems) != 1 || p.LinkedItems[0].Label != "Hachette" {
		t.Errorf("linked items: %s", raw)
	}

	conflicts := func(path string) []model.ProposalConflict {
		t.Helper()
		var out []model.ProposalConflict
		if _, _, raw := callJSON(t, srv, http.MethodGet, path+"/conflicts", testutil.ContributorToken(), nil); json.Unmarshal(raw, &out) != nil {
			t.Fatalf("conflicts: %s", raw)
		}
		return out
	}
	if c := conflicts(tagged); len(c) != 0 {
		t.Errorf("nothing changed since: %+v", c)
	}
	wd.tags = map[uuid.UUID][]string{existing: {"bd", "gaulois"}}
	c := conflicts(tagged)
	if len(c) != 1 || c[0].ID != existing || c[0].Tags == nil || !slices.Equal(c[0].Tags.Base, []string{"bd"}) ||
		!slices.Equal(c[0].Tags.Current, []string{"bd", "gaulois"}) || !slices.Equal(c[0].Tags.Proposed, []string{"humour"}) {
		t.Errorf("tags changed since: %+v", c)
	}
	if status, code, _ := callJSON(t, srv, http.MethodPost, tagged+"/accept", testutil.ContributorToken(), nil); status != http.StatusConflict || code != "proposal_conflict" {
		t.Errorf("accept: %d %s", status, code)
	}
	if c := conflicts(silent); len(c) != 0 {
		t.Errorf("a proposal that says nothing of the tags: %+v", c)
	}

	mock.ItemRefsFn = func(context.Context, []uuid.UUID, string) ([]model.ProposalItemRef, error) {
		return nil, store.ErrNotFound
	}
	if status, _, _ := callJSON(t, srv, http.MethodGet, tagged, testutil.ContributorToken(), nil); status != http.StatusNotFound {
		t.Errorf("store error: %d", status)
	}
}

// Audit Q-049: an item changed between the comparison and the write is a conflict, even for a reader who settled the
// others: they have not seen this one.
func TestProposal_ChangedWhileAccepted(t *testing.T) {
	wd, mock := newWorld()
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	existing := uuid.New()
	wd.current[existing] = json.RawMessage(`{"titre":"Avant"}`)
	status, code, p := create(t, srv, testutil.UserToken(), map[string]any{"kind": "catalog", "title": "x", "submit": true,
		"payload": payloadFor(existing, `{"titre":"Après"}`)})
	if status != http.StatusCreated {
		t.Fatalf("submit: %d %s", status, code)
	}
	path := "/api/v1/proposals/" + p.ID.String()
	for _, resolved := range []bool{false, true} {
		wd.current[existing] = json.RawMessage(`{"titre":"Avant"}`)
		wd.meanwhile = func() { wd.current[existing] = json.RawMessage(`{"titre":"Entre-temps"}`) }
		status, code, raw := callJSON(t, srv, http.MethodPost, path+"/accept", testutil.ContributorToken(), map[string]any{"conflicts_resolved": resolved})
		var body struct {
			Details struct {
				Conflicts []model.ProposalConflict `json:"conflicts"`
			} `json:"details"`
		}
		_ = json.Unmarshal(raw, &body)
		if c := body.Details.Conflicts; status != http.StatusConflict || code != "proposal_conflict" || len(c) != 1 || string(c[0].Current) != `{"titre":"Entre-temps"}` {
			t.Errorf("resolved %v: %d %s %s", resolved, status, code, raw)
		}
		if string(wd.seen.Items[existing]) != `{"titre":"Avant"}` || wd.applied != nil {
			t.Errorf("compared to %s, applied %+v", wd.seen.Items[existing], wd.applied)
		}
	}
	wd.meanwhile = func() {
		mock.EntitySnapshotFn = func(context.Context, []uuid.UUID, []uuid.UUID) (*model.ProposalBase, error) {
			return nil, store.ErrNotFound
		}
	}
	if status, _, _ := callJSON(t, srv, http.MethodPost, path+"/accept", testutil.ContributorToken(), map[string]any{"conflicts_resolved": true}); status != http.StatusNotFound {
		t.Errorf("store error: %d", status)
	}
}
