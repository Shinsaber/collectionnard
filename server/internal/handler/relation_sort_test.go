package handler_test

import (
	"bytes"
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/testutil"
)

// Audit C-008: `x-sort` names numeric properties of the relation schema; a
// type that names another key is refused before it is stored.
func TestRelationType_SortKeys(t *testing.T) {
	stored := 0
	mock := &testutil.MockStore{
		CreateRelationTypeFn: func(_ context.Context, in model.RelationTypeCreate) (*model.RelationType, error) {
			stored++
			out := sampleRelationType()
			out.AttributesSchema = in.AttributesSchema
			return out, nil
		},
		UpdateRelationTypeFn: func(_ context.Context, _ uuid.UUID, in model.RelationTypeUpdate) (*model.RelationType, error) {
			stored++
			out := sampleRelationType()
			out.AttributesSchema = in.AttributesSchema
			return out, nil
		},
	}
	const props = `"properties":{"disc":{"type":"integer"},"track":{"type":"integer"},"note":{"type":"string"}}`
	create := func(sort string) string {
		return `{"name":"includes","source_item_type_ids":[],"target_item_type_ids":[],
			"attributes_schema":{"type":"object",` + props + `,"x-sort":` + sort + `}}`
	}
	update := func(sort string) string {
		return `{"attributes_schema":{"type":"object",` + props + `,"x-sort":` + sort + `}}`
	}
	refused := func(t *testing.T, b []byte) {
		if !bytes.Contains(b, []byte(`"validation_error"`)) || !bytes.Contains(b, []byte("x-sort")) {
			t.Errorf("expected a validation error on x-sort: %s", b)
		}
	}
	path := "/relation-types/" + someID.String()
	runRouteCases(t, []routeCase{
		{"create, disc then track", "POST", "/relation-types", testutil.AdminToken(), create(`["disc","track"]`), mock, 201, nil},
		{"create, unknown key", "POST", "/relation-types", testutil.AdminToken(), create(`["order"]`), mock, 422, refused},
		{"create, text key", "POST", "/relation-types", testutil.AdminToken(), create(`["note"]`), mock, 422, refused},
		{"update, disc", "PUT", path, testutil.AdminToken(), update(`["disc"]`), mock, 200, nil},
		{"update, four keys", "PUT", path, testutil.AdminToken(), update(`["disc","track","disc","track"]`), mock, 422, refused},
		{"update, not a list", "PUT", path, testutil.AdminToken(), update(`"disc"`), mock, 422, refused},
	})
	if stored != 2 {
		t.Errorf("the store was reached %d times, want 2 (refused types are not stored)", stored)
	}
}
