package model_test

import (
	"encoding/json"
	"slices"
	"testing"

	"github.com/shinsaber/colec/internal/model"
)

// Audit C-008: the rank of a relation is named by the root extension `x-sort`
// of its type, not by a key the socle knows.
const trackSchema = `{"type":"object","properties":{
	"disc":{"type":"integer"},"track":{"type":"integer"},"length":{"type":"number"},
	"note":{"type":"string"}}`

func withSort(sort string) json.RawMessage {
	return json.RawMessage(trackSchema + `,"x-sort":` + sort + `}`)
}

func TestSortKeys(t *testing.T) {
	for name, tc := range map[string]struct {
		schema json.RawMessage
		want   []string
	}{
		"two keys, in order": {withSort(`["disc","track"]`), []string{"disc", "track"}},
		"absent":             {json.RawMessage(trackSchema + `}`), nil},
		"not a list":         {withSort(`"disc"`), nil},
		"not strings":        {withSort(`[1,2]`), nil},
		"empty schema":       {nil, nil},
	} {
		if got := model.SortKeys(tc.schema); !slices.Equal(got, tc.want) {
			t.Errorf("%s: %v, want %v", name, got, tc.want)
		}
	}
}

func TestCheckSortKeys(t *testing.T) {
	for name, tc := range map[string]struct {
		schema json.RawMessage
		ok     bool
	}{
		"absent":                {json.RawMessage(trackSchema + `}`), true},
		"empty schema":          {json.RawMessage(`{}`), true},
		"one integer":           {withSort(`["track"]`), true},
		"integer then number":   {withSort(`["disc","track","length"]`), true},
		"empty list":            {withSort(`[]`), false},
		"four keys":             {withSort(`["disc","track","length","disc"]`), false},
		"twice the same key":    {withSort(`["disc","disc"]`), false},
		"unknown property":      {withSort(`["order"]`), false},
		"text property":         {withSort(`["note"]`), false},
		"not a list":            {withSort(`"disc"`), false},
		"not strings":           {withSort(`[1]`), false},
		"schema without fields": {json.RawMessage(`{"type":"object","x-sort":["disc"]}`), false},
	} {
		if err := model.CheckSortKeys(tc.schema); (err == nil) != tc.ok {
			t.Errorf("%s: err = %v", name, err)
		}
	}
}
