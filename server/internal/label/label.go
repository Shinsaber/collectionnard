// Package label computes the human-readable label of an item from its
// ItemType schema (`x-label` extension) and its attributes. It is the Go
// counterpart of web/src/lib/schema.ts: both must stay in sync.
package label

import (
	"encoding/json"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/language"
	languagenames "golang.org/x/text/language/display"
)

// placeholder matches `{key}` in an x-label template.
var placeholder = regexp.MustCompile(`\{([A-Za-z0-9_.-]+)\}`)

// FallbackKeys are tried, in order, when the schema carries no `x-label`.
// English first (project convention), then the historical French keys.
var FallbackKeys = []string{"title", "name", "label", "titre", "nom", "number", "numero"}

// Langs is the preference order used to pick a value in an i18n object ({fr, en});
// Langs[0] is the default language. It must stay aligned with web/src/i18n/langs.ts and with the enums of
// api/openapi.yaml (TestLanguagesMatchEverywhere).
var Langs = []string{"fr", "en"}

// PropertyKeys lists the property keys of a schema in display order: those of
// `x-order` first (a key absent from `properties` or repeated is skipped), then
// the others sorted. It is the only reader of `x-order` on the Go side, like
// orderedKeys in web/src/lib/schema.ts; nil for a schema without properties.
func PropertyKeys(schema json.RawMessage) []string {
	var root struct {
		Order      []string                   `json:"x-order"`
		Properties map[string]json.RawMessage `json:"properties"`
	}
	if len(schema) == 0 || json.Unmarshal(schema, &root) != nil || len(root.Properties) == 0 {
		return nil
	}
	keys := make([]string, 0, len(root.Properties))
	seen := make(map[string]bool, len(root.Properties))
	for _, k := range root.Order {
		if _, ok := root.Properties[k]; ok && !seen[k] {
			keys = append(keys, k)
			seen[k] = true
		}
	}
	rest := make([]string, 0, len(root.Properties)-len(keys))
	for k := range root.Properties {
		if !seen[k] {
			rest = append(rest, k)
		}
	}
	sort.Strings(rest)
	return append(keys, rest...)
}

// Templates returns the `x-label` templates of a schema: one for a string,
// several for a list (blank ones skipped), none when absent or malformed.
// strict tells a list, whose templates apply only when all their keys are filled.
func Templates(schema json.RawMessage) (templates []string, strict bool) {
	if len(schema) == 0 {
		return nil, false
	}
	var root struct {
		XLabel json.RawMessage `json:"x-label"`
	}
	if json.Unmarshal(schema, &root) != nil || root.XLabel == nil {
		return nil, false
	}
	var one string
	list := []string{}
	if json.Unmarshal(root.XLabel, &one) == nil {
		list = append(list, one)
	} else if json.Unmarshal(root.XLabel, &list) == nil {
		strict = true
	} else {
		return nil, false
	}
	for _, t := range list {
		if t = strings.TrimSpace(t); t != "" {
			templates = append(templates, t)
		}
	}
	return templates, strict
}

// naming is how the raw value of a property reads: the `x-enum-labels` of an
// enum (language → value → label), or a language code (`x-widget: language`).
type naming struct {
	labels   map[string]map[string]string
	language bool
}

// namings returns the naming of each property that has one.
func namings(schema json.RawMessage) map[string]naming {
	var root struct {
		Properties map[string]json.RawMessage `json:"properties"`
	}
	if len(schema) == 0 || json.Unmarshal(schema, &root) != nil {
		return nil
	}
	out := map[string]naming{}
	for k, raw := range root.Properties {
		var p struct {
			Labels map[string]map[string]string `json:"x-enum-labels"`
			Widget string                       `json:"x-widget"`
		}
		if json.Unmarshal(raw, &p) == nil && (p.Labels != nil || p.Widget == "language") {
			out[k] = naming{labels: p.Labels, language: p.Widget == "language"}
		}
	}
	return out
}

// enumLabel is the label of an enum value: in lang, else in Langs, else in any
// other language (sorted), else the raw value.
func enumLabel(labels map[string]map[string]string, value, lang string) string {
	order := append([]string{lang}, Langs...)
	for _, l := range append(order, slices.Sorted(maps.Keys(labels))...) {
		if s := labels[l][value]; s != "" {
			return s
		}
	}
	return value
}

// LanguageName is the name of a language from its ISO 639 code, in lang and with
// a capital letter (« Français »); the raw code when it has none. Counterpart of
// languageName in web/src/lib/schema.ts, whose names come from the browser: a few
// rare languages are spelled differently there.
func LanguageName(code, lang string) string {
	base, err := language.ParseBase(code)
	namer := languagenames.Languages(language.Make(lang))
	if err != nil || namer == nil {
		return code
	}
	name := namer.Name(base)
	if name == "" {
		return code
	}
	first, size := utf8.DecodeRuneInString(name)
	return string(unicode.ToUpper(first)) + name[size:]
}

// name is what a raw value reads as.
func (n naming) name(value, lang string) string {
	if n.language {
		return LanguageName(value, lang)
	}
	return enumLabel(n.labels, value, lang)
}

// display is Stringify with the names of the enum values and languages, alone or in a list.
func display(v any, n naming, lang string) string {
	if n.labels == nil && !n.language {
		return Stringify(v, lang)
	}
	switch t := v.(type) {
	case string:
		return n.name(t, lang)
	case []any:
		out := make([]any, len(t))
		for i, e := range t {
			out[i] = e
			if s, ok := e.(string); ok {
				out[i] = n.name(s, lang)
			}
		}
		return Stringify(out, lang)
	}
	return Stringify(v, lang)
}

// fill replaces the placeholders of tpl; complete is false when one is empty.
func fill(tpl string, values map[string]any, names map[string]naming, lang string) (out string, complete bool) {
	complete = true
	out = placeholder.ReplaceAllStringFunc(tpl, func(m string) string {
		key := m[1 : len(m)-1]
		s := display(values[key], names[key], lang)
		complete = complete && s != ""
		return s
	})
	return strings.Join(strings.Fields(out), " "), complete
}

// Render returns the label of an item: the `x-label` template of schema with
// its placeholders replaced by the attribute values (lang chooses the variant
// of i18n objects, an enum value reads by its label, a language by its name); with a list of templates, the first one whose keys are all
// filled. Otherwise the first fallback key found, or "" when nothing usable
// exists (callers then fall back to the id).
func Render(schema, attrs json.RawMessage, lang string) string {
	var values map[string]any
	if err := json.Unmarshal(attrs, &values); err != nil || values == nil {
		return ""
	}
	templates, strict := Templates(schema)
	names := namings(schema)
	for _, tpl := range templates {
		if out, complete := fill(tpl, values, names, lang); complete || !strict {
			return out
		}
	}
	for _, key := range FallbackKeys {
		if v, ok := values[key]; ok {
			if s := Stringify(v, lang); s != "" {
				return s
			}
		}
	}
	return ""
}

// Stringify renders an attribute value for display: strings as is, numbers
// without trailing zeros, booleans, i18n objects by preferred language, arrays
// joined by ", ". An i18n object tries lang, then Langs, then its remaining
// keys sorted alphabetically.
func Stringify(v any, lang string) string {
	switch t := v.(type) {
	case nil:
		return ""
	case string:
		return t
	case bool:
		return strconv.FormatBool(t)
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64)
	case json.Number:
		return t.String()
	case []any:
		parts := make([]string, 0, len(t))
		for _, e := range t {
			if s := Stringify(e, lang); s != "" {
				parts = append(parts, s)
			}
		}
		return strings.Join(parts, ", ")
	case map[string]any:
		if s, ok := t[lang].(string); ok && s != "" {
			return s
		}
		for _, l := range Langs {
			if s, ok := t[l].(string); ok && s != "" {
				return s
			}
		}
		// Last resort: any other key, in alphabetical order (same order as the front).
		keys := make([]string, 0, len(t))
		for k := range t {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			if s, ok := t[k].(string); ok && s != "" {
				return s
			}
		}
		return ""
	default:
		return fmt.Sprintf("%v", t)
	}
}
