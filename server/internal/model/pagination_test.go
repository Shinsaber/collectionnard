package model_test

import (
	"encoding/json"
	"testing"

	"github.com/shinsaber/colec/internal/model"
)

// Audit U-004: the spec types `data` as an array. A store that found nothing
// returns a nil slice, which encoding/json writes as null: the add dialog and
// the scan page of the front read `.length` and `.map` on it and broke.
func TestNewPaginatedResponse_DataIsAlwaysAnArray(t *testing.T) {
	pg := model.Pagination{Page: 1, PerPage: 20}
	for name, tc := range map[string]struct {
		data any
		want string
	}{
		"nil slice":   {[]model.Item(nil), `[]`},
		"empty slice": {[]model.Item{}, `[]`},
		"one element": {[]model.Tag{{Name: "drame"}}, `[{"id":"00000000-0000-0000-0000-000000000000","name":"drame"}]`},
	} {
		t.Run(name, func(t *testing.T) {
			b, err := json.Marshal(model.NewPaginatedResponse(tc.data, 0, pg))
			if err != nil {
				t.Fatal(err)
			}
			var got map[string]json.RawMessage
			if err := json.Unmarshal(b, &got); err != nil {
				t.Fatal(err)
			}
			if string(got["data"]) != tc.want {
				t.Errorf("data = %s, want %s", got["data"], tc.want)
			}
		})
	}
}
