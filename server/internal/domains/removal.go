package domains

import (
	"encoding/json"
	"fmt"
	"slices"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/privacy"
)

// checkRemovals verifies the removals a package declares: a type of the
// package, a property its schema no longer has, a version it has reached.
func checkRemovals(p *model.DomainPackage) error {
	if len(p.Removals) == 0 {
		return nil
	}
	schemas := map[uuid.UUID]json.RawMessage{}
	for _, t := range p.ItemTypes {
		schemas[t.ID] = t.AttributesSchema
	}
	for _, t := range p.CollectionTypes {
		schemas[t.ID] = t.AttributesSchema
	}
	for _, t := range p.RelationTypes {
		schemas[t.ID] = t.AttributesSchema
	}
	for _, t := range p.ReviewTypes {
		schemas[t.ID] = t.AttributesSchema
	}
	for _, r := range p.Removals {
		raw, ok := schemas[r.Type]
		if !ok {
			return fmt.Errorf("removal of %q: type %s is not in the package", r.Property, r.Type)
		}
		var schema struct {
			Properties map[string]json.RawMessage `json:"properties"`
		}
		if err := json.Unmarshal(raw, &schema); err != nil {
			return err
		}
		if _, still := schema.Properties[r.Property]; still || r.Property == "" {
			return fmt.Errorf("removal of %q from %s: empty, or still a property of the type", r.Property, r.Type)
		}
		if r.Since < 2 || r.Since > p.PackageVersion {
			return fmt.Errorf("removal of %q from %s: since %d is not a version from 2 to %d", r.Property, r.Type, r.Since, p.PackageVersion)
		}
	}
	return nil
}

// pendingRemovals lists the removals of a type made after the installed
// version. Each applies once: a property an admin adds back later stays.
func pendingRemovals(pkg *model.DomainPackage, id uuid.UUID, installed int) []model.DomainRemoval {
	var out []model.DomainRemoval
	for _, r := range pkg.Removals {
		if r.Type == id && r.Since > installed {
			out = append(out, r)
		}
	}
	return out
}

// dropProperty removes a property from the schema of a snapshot, and its key
// from the lists and labels at the root that name it.
func dropProperty(s Snapshot, key string) {
	raw, err := json.Marshal(s["attributes_schema"])
	if err != nil {
		return
	}
	var schema map[string]any
	if json.Unmarshal(privacy.StripSchema(raw, []string{key}), &schema) != nil || schema == nil {
		return
	}
	if rank, ok := schema[model.SortKey].([]any); ok {
		schema[model.SortKey] = slices.DeleteFunc(rank, func(k any) bool { return k == key })
	}
	for _, list := range []string{"required", model.SortKey} {
		if keys, ok := schema[list].([]any); ok && len(keys) == 0 {
			delete(schema, list) // an empty list is not a valid x-sort
		}
	}
	s["attributes_schema"] = schema
}
