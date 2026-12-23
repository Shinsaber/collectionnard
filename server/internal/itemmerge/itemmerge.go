// Package itemmerge decides what the record kept by a merge of duplicates says
// (version 1.0, lot 7): its own values, completed by those of the retired one.
package itemmerge

import (
	"encoding/json"
	"reflect"
	"slices"

	"github.com/shinsaber/colec/internal/label"
)

const defaultImage = "default_image"

// Attributes completes kept with what only retired knows, property by property:
// empty fields, missing languages of a text and missing keys of an object,
// photos of a gallery and links of a list. A value both have and disagree on
// stays the one of kept; its property is listed in conflicts, in the display
// order of the schema, for an admin to choose.
func Attributes(schema, kept, retired json.RawMessage) (merged json.RawMessage, conflicts []string, err error) {
	var dst, src map[string]any
	if err := json.Unmarshal(kept, &dst); err != nil {
		return nil, nil, err
	}
	if err := json.Unmarshal(retired, &src); err != nil {
		return nil, nil, err
	}
	if dst == nil {
		dst = map[string]any{}
	}
	conflicts = []string{}
	widgets := widgets(schema)
	for _, key := range keysOf(schema, src) {
		value := src[key]
		switch {
		case empty(value):
			continue
		case empty(dst[key]):
			dst[key] = value
			continue
		}
		in, isObject := value.(map[string]any)
		out, wasObject := dst[key].(map[string]any)
		switch {
		case isObject && wasObject && widgets[key] == "image-gallery":
			Gallery(out, in)
		case isObject && wasObject:
			if complete(out, in) {
				conflicts = append(conflicts, key)
			}
		case widgets[key] == "links":
			dst[key] = Links(dst[key], value)
		case !reflect.DeepEqual(dst[key], value):
			conflicts = append(conflicts, key)
		}
	}
	merged, err = json.Marshal(dst)
	return merged, conflicts, err
}

// complete adds to out the keys it lacks and reports whether both disagree on one.
func complete(out, in map[string]any) (conflict bool) {
	for k, v := range in {
		switch {
		case empty(v):
		case empty(out[k]):
			out[k] = v
		case !reflect.DeepEqual(out[k], v):
			conflict = true
		}
	}
	return conflict
}

// Gallery adds the photos of in to out, category by category, without
// duplicates; out keeps its default image (in's when it has none). Values that
// are not photo URLs are ignored. It reports whether out changed.
func Gallery(out, in map[string]any) (changed bool) {
	for cat, v := range in {
		if cat == defaultImage {
			if img, ok := v.(string); ok && img != "" && out[cat] == nil {
				out[cat], changed = img, true
			}
			continue
		}
		urls, ok := v.([]any)
		if !ok {
			continue
		}
		have, _ := out[cat].([]any)
		for _, u := range urls {
			if url, ok := u.(string); ok && !slices.Contains(have, any(url)) {
				have, changed = append(have, url), true
			}
		}
		out[cat] = have
	}
	return changed
}

// Links adds to existing the links (`{label?, url}`) whose URL it does not have yet.
func Links(existing, added any) any {
	have, _ := existing.([]any)
	more, ok := added.([]any)
	if !ok {
		return existing
	}
	seen := map[any]bool{}
	for _, e := range have {
		if m, ok := e.(map[string]any); ok {
			seen[m["url"]] = true
		}
	}
	out := slices.Clone(have)
	for _, l := range more {
		if m, ok := l.(map[string]any); ok && !seen[m["url"]] {
			out = append(out, l)
			seen[m["url"]] = true
		}
	}
	return out
}

func empty(v any) bool {
	switch v := v.(type) {
	case nil:
		return true
	case string:
		return v == ""
	case []any:
		return len(v) == 0
	case map[string]any:
		return len(v) == 0
	}
	return false
}

// keysOf lists the keys of attrs: those of the schema in display order, then the others sorted.
func keysOf(schema json.RawMessage, attrs map[string]any) []string {
	keys := make([]string, 0, len(attrs))
	for _, k := range label.PropertyKeys(schema) {
		if _, ok := attrs[k]; ok {
			keys = append(keys, k)
		}
	}
	known := len(keys)
	for k := range attrs {
		if !slices.Contains(keys[:known], k) {
			keys = append(keys, k)
		}
	}
	slices.Sort(keys[known:])
	return keys
}

func widgets(schema json.RawMessage) map[string]string {
	var root struct {
		Properties map[string]struct {
			Widget string `json:"x-widget"`
		} `json:"properties"`
	}
	_ = json.Unmarshal(schema, &root) // an unreadable schema has no widget
	out := make(map[string]string, len(root.Properties))
	for k, p := range root.Properties {
		out[k] = p.Widget
	}
	return out
}
