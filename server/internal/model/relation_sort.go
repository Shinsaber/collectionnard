package model

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
)

// Rank of a relation (audit C-008): the root extension `x-sort` of a
// RelationType lists, in order, up to MaxSortKeys numeric properties of its
// schema. Its relations sort by these values, ascending, missing ones last,
// then by creation date (store/relation.go reads the keys in SQL).
const (
	SortKey     = "x-sort"
	MaxSortKeys = 3
)

// SortKeys reads `x-sort`: nil when it is absent or not a list of strings.
func SortKeys(schema json.RawMessage) []string {
	var root map[string]json.RawMessage
	if json.Unmarshal(schema, &root) != nil {
		return nil
	}
	var keys []string
	if json.Unmarshal(root[SortKey], &keys) != nil {
		return nil
	}
	return keys
}

// CheckSortKeys verifies `x-sort` before a RelationType is stored: absent, or
// a list of one to MaxSortKeys distinct properties of the schema, each of type
// integer or number.
func CheckSortKeys(schema json.RawMessage) error {
	var root struct {
		Sort       json.RawMessage `json:"x-sort"`
		Properties map[string]struct {
			Type any `json:"type"`
		} `json:"properties"`
	}
	if json.Unmarshal(schema, &root) != nil || root.Sort == nil {
		return nil // an unreadable schema is refused by validator.CheckSchema
	}
	keys := SortKeys(schema)
	if keys == nil {
		return errors.New(SortKey + ": a list of property names is expected")
	}
	if len(keys) == 0 || len(keys) > MaxSortKeys {
		return fmt.Errorf("%s: from 1 to %d properties", SortKey, MaxSortKeys)
	}
	for i, k := range keys {
		if slices.Contains(keys[:i], k) {
			return fmt.Errorf("%s: %q is listed twice", SortKey, k)
		}
		p, ok := root.Properties[k]
		if !ok {
			return fmt.Errorf("%s: %q is not a property of the schema", SortKey, k)
		}
		if p.Type != "integer" && p.Type != "number" {
			return fmt.Errorf("%s: %q is not numeric", SortKey, k)
		}
	}
	return nil
}

// IsComposition tells whether a RelationType is marked `x-completeness`: its
// target is a part of its source (volumes of an edition, episodes of a season).
func IsComposition(schema json.RawMessage) bool {
	var root struct {
		Completeness bool `json:"x-completeness"`
	}
	return json.Unmarshal(schema, &root) == nil && root.Completeness
}
