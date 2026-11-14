package handler

import (
	"reflect"
	"strings"
	"testing"

	"github.com/shinsaber/colec/internal/model"
)

// Every field of the catalogue export says what a proposal may do with it:
// review_types was added to the export without being refused in a proposal, and
// a member could write a meta-type through a contributor. A field added later
// fails here until it is classified in payloadRules.
// Audit S-009
func TestPayloadRulesCoverCatalogExport(t *testing.T) {
	typ := reflect.TypeOf(model.CatalogExport{})
	fields := map[string]bool{}
	for i := range typ.NumField() {
		name, _, _ := strings.Cut(typ.Field(i).Tag.Get("json"), ",")
		fields[name] = true
		if _, ok := payloadRules[name]; !ok {
			t.Errorf("champ %s (%s) de model.CatalogExport non classé dans payloadRules : dire si une proposition peut le porter",
				typ.Field(i).Name, name)
		}
	}
	for name, rule := range payloadRules {
		if !fields[name] {
			t.Errorf("payloadRules classe %q, qui n'est plus un champ de model.CatalogExport : retirer la ligne", name)
		}
		// Only what an item or a relation needs is kept.
		if rule == payloadKept && !map[string]bool{"format": true, "version": true, "items": true, "relations": true}[name] {
			t.Errorf("payloadRules garde %q : une proposition ne porte que des items et des relations", name)
		}
	}
}
