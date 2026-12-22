package domains

import (
	"encoding/json"
	"reflect"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
)

var bookID = uuid.MustParse("b0000000-0000-0000-0000-0000000000f0")

// bookPackage is a package of one type with this schema and these removals.
func bookPackage(version int, schema string, removals ...model.DomainRemoval) *model.DomainPackage {
	return &model.DomainPackage{
		Format: model.DomainFormat, Version: 1, ID: "test", PackageVersion: version, Removals: removals,
		ItemTypes: []model.ExportItemType{{ExportMetaType: model.ExportMetaType{ID: bookID, Name: "Book", AttributesSchema: json.RawMessage(schema)}}},
	}
}

const (
	bookV1 = `{"type":"object","properties":{"title":{"type":"string"},"ean":{"type":"string"}},
		"required":["ean"],"x-order":["title","ean"],"x-labels":{"fr":{"title":"Titre","ean":"EAN"}}}`
	bookV2 = `{"type":"object","properties":{"title":{"type":"string"}},
		"x-order":["title"],"x-labels":{"fr":{"title":"Titre"}}}`
	bookLocal = `{"type":"object","properties":{"title":{"type":"string"},"ean":{"type":"string"},"shelf":{"type":"string"}},
		"required":["ean"],"x-order":["title","ean","shelf"],"x-labels":{"fr":{"title":"Intitulé","ean":"EAN"}}}`
)

// Audit C-018 : un champ retiré du paquet quitte aussi un type modifié localement, une seule fois.
func TestPlanInstall_Removals(t *testing.T) {
	first, err := PlanInstall(bookPackage(1, bookV1), State{})
	if err != nil {
		t.Fatal(err)
	}
	base := first.Bases[bookID]
	local := clone(base)
	local["attributes_schema"] = js(t, bookLocal)
	removal := model.DomainRemoval{Type: bookID, Property: "ean", Since: 2}
	install := func(pkg *model.DomainPackage, local Snapshot, installed int) (*Plan, model.DomainInstallEntry) {
		t.Helper()
		plan, err := PlanInstall(pkg, State{
			Local: map[uuid.UUID]Snapshot{bookID: local}, Base: map[uuid.UUID]Snapshot{bookID: base},
			Versions: map[uuid.UUID]int{bookID: installed}, ItemTypes: map[uuid.UUID]bool{bookID: true},
		})
		if err != nil {
			t.Fatal(err)
		}
		return plan, plan.Entries[0]
	}
	written := func(p *Plan) any {
		t.Helper()
		if len(p.Catalog.ItemTypes) != 1 {
			t.Fatalf("%d types written", len(p.Catalog.ItemTypes))
		}
		return js(t, string(p.Catalog.ItemTypes[0].AttributesSchema))
	}

	// Sans déclaration, la fusion garde le champ : c'est ce que la déclaration corrige.
	if plan, entry := install(bookPackage(2, bookV2), local, 1); entry.Outcome != model.DomainUnchanged || len(plan.Removals) != 0 {
		t.Errorf("no declaration: %+v, removals %v", entry, plan.Removals)
	}

	plan, entry := install(bookPackage(2, bookV2, removal), local, 1)
	want := js(t, `{"type":"object","properties":{"title":{"type":"string"},"shelf":{"type":"string"}},
		"x-order":["title","shelf"],"x-labels":{"fr":{"title":"Intitulé"}}}`)
	if got := written(plan); !reflect.DeepEqual(got, want) {
		t.Errorf("changed locally: got %v, want %v", got, want)
	}
	if entry.Outcome != model.DomainMerged || len(entry.Conflicts) != 0 ||
		!reflect.DeepEqual(entry.Removed, []model.DomainRemoved{{Property: "ean"}}) || !reflect.DeepEqual(plan.Removals, []model.DomainRemoval{removal}) {
		t.Errorf("changed locally: %+v, removals %v", entry, plan.Removals)
	}
	if !reflect.DeepEqual(local["attributes_schema"], js(t, bookLocal)) {
		t.Error("the snapshot of the instance was changed")
	}

	// Type jamais modifié : la nouvelle version, et les valeurs à effacer quand même.
	plan, entry = install(bookPackage(2, bookV2, removal), base, 1)
	if got := written(plan); !reflect.DeepEqual(got, js(t, bookV2)) || entry.Outcome != model.DomainUpdated || len(plan.Removals) != 1 {
		t.Errorf("unchanged locally: %v, %+v", got, entry)
	}

	// Déjà appliqué : un champ remis par un admin reste, ses valeurs aussi.
	plan, entry = install(bookPackage(3, bookV2, removal), local, 2)
	if len(plan.Removals) != 0 || len(entry.Removed) != 0 {
		t.Errorf("applied twice: %+v", entry)
	}
}

func TestDropProperty_Sort(t *testing.T) {
	s := Snapshot{"attributes_schema": js(t, `{"properties":{"disc":{},"order":{}},"x-sort":["disc","order"]}`)}
	dropProperty(s, "order")
	dropProperty(s, "absent")
	if want := js(t, `{"properties":{"disc":{}},"x-sort":["disc"]}`); !reflect.DeepEqual(s["attributes_schema"], want) {
		t.Errorf("got %v", s["attributes_schema"])
	}
	dropProperty(s, "disc") // an empty list is not a valid x-sort
	if want := js(t, `{"properties":{}}`); !reflect.DeepEqual(s["attributes_schema"], want) {
		t.Errorf("got %v", s["attributes_schema"])
	}
	dropProperty(Snapshot{}, "disc") // sans schéma : rien à faire
}

func TestParse_Removals(t *testing.T) {
	rm := func(property string, since int) model.DomainRemoval {
		return model.DomainRemoval{Type: bookID, Property: property, Since: since}
	}
	cases := []struct {
		name    string
		removal model.DomainRemoval
		ok      bool
	}{
		{"valide", rm("ean", 2), true},
		{"propriété encore présente", rm("title", 2), false},
		{"propriété vide", rm("", 2), false},
		{"version 1", rm("ean", 1), false},
		{"version à venir", rm("ean", 3), false},
		{"type d'un autre paquet", model.DomainRemoval{Type: uuid.New(), Property: "ean", Since: 2}, false},
	}
	empty := model.ExportMetaType{ID: uuid.New(), AttributesSchema: json.RawMessage(`{}`)}
	for _, c := range cases {
		pkg := bookPackage(2, bookV2, c.removal)
		pkg.CollectionTypes = []model.ExportCollectionType{{ExportMetaType: empty}}
		pkg.RelationTypes = []model.ExportRelationType{{ExportMetaType: empty}}
		pkg.ReviewTypes = []model.ExportReviewType{{ExportMetaType: empty}}
		raw, err := json.Marshal(pkg)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := Parse(raw); (err == nil) != c.ok {
			t.Errorf("%s: %v", c.name, err)
		}
	}
}
