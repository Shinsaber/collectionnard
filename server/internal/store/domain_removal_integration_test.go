//go:build integration

package store_test

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// A property a package takes away leaves its four kinds of types and the values
// of their instances, once (audit C-018; docs/decisions.md § 1).
func TestInstallDomain_Removals(t *testing.T) {
	st := freshStore(t, "colec_test_domain_removals")
	ids := map[string]uuid.UUID{}
	for i, k := range []string{"item", "relation", "collection", "review"} {
		ids[k] = uuid.MustParse("b0000000-0000-0000-0000-0000000000f" + string(rune('0'+i)))
	}
	criterion := `{"type":"integer","minimum":0,"maximum":10}`
	// schema has the properties keep and, before the removal, gone.
	schema := func(kind string, withGone bool) json.RawMessage {
		prop := `{"type":"integer"}`
		if kind == "review" {
			prop = criterion
		}
		props := `"keep":` + prop
		if withGone {
			props += `,"gone":` + prop
		}
		return json.RawMessage(`{"type":"object","additionalProperties":false,"properties":{` + props + `}}`)
	}
	pkg := func(version int, withGone bool) *model.DomainPackage {
		meta := func(kind string) model.ExportMetaType {
			return model.ExportMetaType{ID: ids[kind], Name: "rm_" + kind, AttributesSchema: schema(kind, withGone)}
		}
		review := ids["review"]
		p := &model.DomainPackage{
			Format: model.DomainFormat, Version: 1, ID: "removals", PackageVersion: version,
			ItemTypes:       []model.ExportItemType{{ExportMetaType: meta("item"), ReviewTypeID: &review}},
			RelationTypes:   []model.ExportRelationType{{ExportMetaType: meta("relation"), SourceItemTypeIDs: []uuid.UUID{ids["item"]}, TargetItemTypeIDs: []uuid.UUID{ids["item"]}}},
			CollectionTypes: []model.ExportCollectionType{{ExportMetaType: meta("collection"), ItemTypeIDs: []uuid.UUID{ids["item"]}}},
			ReviewTypes:     []model.ExportReviewType{{ExportMetaType: meta("review")}},
		}
		if !withGone {
			for _, id := range ids {
				p.Removals = append(p.Removals, model.DomainRemoval{Type: id, Property: "gone", Since: 2})
			}
		}
		return p
	}
	admin := member(t, st, "rm_admin", model.RoleAdmin)
	install := func(p *model.DomainPackage, dryRun bool) *model.DomainInstallReport {
		t.Helper()
		rep, err := st.InstallDomain(store.WithActor(ctx, store.Actor{UserID: admin.ID, Origin: store.OriginDirect}), p, dryRun)
		if err != nil || len(rep.Errors) != 0 {
			t.Fatalf("v%d: %v %+v", p.PackageVersion, err, rep)
		}
		return rep
	}
	install(pkg(1, true), false)

	both := json.RawMessage(`{"keep":4,"gone":9}`)
	newItem := func(attrs json.RawMessage) *model.Item {
		t.Helper()
		it, err := st.CreateItem(ctx, model.ItemCreate{ItemTypeID: ids["item"], Attributes: attrs})
		if err != nil {
			t.Fatal(err)
		}
		return it
	}
	a, b := newItem(both), newItem(json.RawMessage(`{"keep":1}`))
	rel, err := st.CreateRelation(ctx, model.ItemRelationCreate{RelationTypeID: ids["relation"], SourceItemID: a.ID, TargetItemID: b.ID, Attributes: both})
	if err != nil {
		t.Fatal(err)
	}
	u, v := member(t, st, "rm_u", model.RoleUser), member(t, st, "rm_v", model.RoleUser)
	col, err := st.CreateCollection(ctx, u.ID, model.CollectionCreate{CollectionTypeID: ids["collection"], Name: "c", DefaultSort: "-attr.gone"})
	if err != nil {
		t.Fatal(err)
	}
	if col, err = st.UpdateCollection(ctx, col.ID, model.CollectionUpdate{HiddenFields: model.OptionalStrings{Set: true, Value: []string{"gone", "keep"}}}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.AddCollectionItem(ctx, col.ID, model.CollectionItemAdd{ItemID: a.ID, Attributes: both}); err != nil {
		t.Fatal(err)
	}
	review := ids["review"]
	put := func(user uuid.UUID, criteria string, rating float64) {
		t.Helper()
		if _, err := st.PutReview(ctx, a.ID, user, model.ReviewWrite{ReviewTypeID: &review, Criteria: json.RawMessage(criteria), Rating: rating, Lang: "fr", Visibility: "public"}); err != nil {
			t.Fatal(err)
		}
	}
	put(u.ID, `{"keep":4,"gone":9}`, 6.5)
	put(v.ID, `{"gone":9}`, 9)

	// Proposals that change the item and its relation, and add an item: a draft, one waiting, one decided.
	fresh := uuid.New()
	propose := func(submit bool) uuid.UUID {
		t.Helper()
		p, err := st.CreateProposal(ctx, u.ID, model.ProposalInput{Kind: model.ProposalCatalog, Title: "p", Payload: &model.CatalogExport{
			Format: model.CatalogFormat, Version: model.ExportVersion,
			Items: []model.ExportItem{{ID: a.ID, ItemTypeID: ids["item"], Attributes: json.RawMessage(`{"keep":5,"gone":8}`)},
				{ID: fresh, ItemTypeID: ids["item"], Attributes: json.RawMessage(`{"gone":7}`)}},
			Relations: []model.ExportRelation{{ID: rel.ID, RelationTypeID: ids["relation"], SourceItemID: a.ID, TargetItemID: b.ID,
				Attributes: json.RawMessage(`{"keep":5,"gone":8}`)}},
		}})
		if err != nil {
			t.Fatal(err)
		}
		if submit {
			base, err := st.EntitySnapshot(ctx, []uuid.UUID{a.ID, fresh}, []uuid.UUID{rel.ID})
			if err != nil {
				t.Fatal(err)
			}
			if _, err := st.SubmitProposal(ctx, p.ID, base); err != nil {
				t.Fatal(err)
			}
		}
		return p.ID
	}
	draft, waiting, decided := propose(false), propose(true), propose(true)
	if _, err := st.ReviewProposal(ctx, decided, model.ProposalRejected, admin.ID, "no"); err != nil {
		t.Fatal(err)
	}

	counts := func(rep *model.DomainInstallReport) map[string]int {
		out := map[string]int{}
		for _, e := range rep.Entries {
			for _, r := range e.Removed {
				out[strings.TrimPrefix(e.Name, "rm_")+"."+r.Property] = r.Instances
			}
		}
		return out
	}
	want := map[string]int{"item.gone": 1, "relation.gone": 1, "collection.gone": 1, "review.gone": 2}
	if got := counts(install(pkg(2, false), true)); !reflect.DeepEqual(got, want) {
		t.Errorf("dry run: %v, want %v", got, want)
	}
	if got, _ := st.GetItem(ctx, a.ID); !strings.Contains(string(got.Attributes), "gone") {
		t.Fatal("the dry run erased values")
	}
	if got := counts(install(pkg(2, false), false)); !reflect.DeepEqual(got, want) {
		t.Errorf("install: %v, want %v", got, want)
	}

	same := func(what string, got json.RawMessage, want string) {
		t.Helper()
		var g, w any
		_ = json.Unmarshal(got, &g)
		_ = json.Unmarshal([]byte(want), &w)
		if !reflect.DeepEqual(g, w) {
			t.Errorf("%s: %s, want %s", what, got, want)
		}
	}
	it, _ := st.GetItem(ctx, a.ID)
	same("item", it.Attributes, `{"keep":4}`)
	// Audit Q-045: the admin who installs is the author of what it erases.
	if h, err := st.GetItemHistory(ctx, a.ID); err != nil || h.Entries[0].UserID == nil || *h.Entries[0].UserID != admin.ID {
		t.Errorf("author of the removal: %v %+v", err, h)
	}
	// Audit Q-048: a proposal still open loses the property, in its content and in its snapshot: it can be accepted,
	// and the removal is no conflict. A decided one is an archive.
	for name, id := range map[string]uuid.UUID{"draft": draft, "waiting": waiting} {
		p, err := st.GetProposal(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		same(name+" item", p.Payload.Items[0].Attributes, `{"keep":5}`)
		same(name+" new item", p.Payload.Items[1].Attributes, `{}`)
		same(name+" relation", p.Payload.Relations[0].Attributes, `{"keep":5}`)
	}
	p, _ := st.GetProposal(ctx, waiting)
	same("snapshot of the item", p.Base.Items[a.ID], `{"keep":4}`)
	same("snapshot of the relation", p.Base.Relations[rel.ID], `{"keep":4}`)
	if d, _ := st.GetProposal(ctx, draft); d.Base != nil {
		t.Errorf("a draft has no snapshot: %+v", d.Base)
	}
	if d, _ := st.GetProposal(ctx, decided); !strings.Contains(string(d.Payload.Items[0].Attributes), "gone") {
		t.Errorf("decided proposal changed: %s", d.Payload.Items[0].Attributes)
	}
	r, _ := st.GetRelation(ctx, rel.ID)
	same("relation", r.Attributes, `{"keep":4}`)
	lots, _, err := st.ListCollectionItems(ctx, col.ID, model.Pagination{Page: 1, PerPage: 10}, store.CollectionItemFilters{})
	if err != nil || len(lots) != 1 {
		t.Fatalf("lots: %v %v", lots, err)
	}
	same("lot", lots[0].Attributes, `{"keep":4}`)
	if got, _ := st.GetCollection(ctx, col.ID); got.DefaultSort != "" || !reflect.DeepEqual(got.HiddenFields, []string{"keep"}) {
		t.Errorf("collection: sort %q, hidden %v", got.DefaultSort, got.HiddenFields)
	}
	// The other criteria give the mean; without any left, the rating becomes global.
	if rv, err := st.GetMyReview(ctx, a.ID, u.ID); err != nil || rv.Rating != 4 || rv.ReviewTypeID == nil {
		t.Errorf("review with a criterion left: %v %+v", err, rv)
	} else {
		same("criteria", rv.Criteria, `{"keep":4}`)
	}
	if rv, err := st.GetMyReview(ctx, a.ID, v.ID); err != nil || rv.Rating != 9 || rv.ReviewTypeID != nil {
		t.Errorf("review without a criterion left: %v %+v", err, rv)
	}
	itemType, _ := st.GetItemType(ctx, ids["item"])
	same("schema", itemType.AttributesSchema, string(schema("item", false)))

	// Version 3 carries the declaration along: it no longer applies.
	if got := counts(install(pkg(3, false), false)); len(got) != 0 {
		t.Errorf("applied again: %v", got)
	}
}
