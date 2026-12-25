package domains

// G17, the shared vocabulary of the packages (docs/tests.md § 4,
// docs/phases/version-1.md « Vocabulaire commun »): a notion has the same key
// and the same shape in every package.

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/shinsaber/colec/internal/guard"
)

// Keys a package no longer uses, with the one of the shared vocabulary.
var replacedKeys = map[string]string{
	"synopsis":               "description",
	"ean":                    "barcode",
	"publication_date":       "release_date",
	"first_publication_year": "release_year",
	"first_release_year":     "release_year",
	"publisher":              "la relation published_by",
	"collection":             "la relation contains_publication",
	"collection_number":      "la relation contains_publication",
}

const (
	languagePattern = "^[a-z]{2,3}$"
	countryPattern  = "^[A-Z]{2}$"
)

// Values of a publication status, whatever the domain.
var statusValues = []string{"ongoing", "completed", "on_hold", "cancelled", "out_of_print"}

// vocabularyProperty is what G17 reads of a property.
type vocabularyProperty struct {
	Type       string              `json:"type"`
	Format     string              `json:"format"`
	Pattern    string              `json:"pattern"`
	Widget     string              `json:"x-widget"`
	Identifier bool                `json:"x-identifier"`
	Enum       []string            `json:"enum"`
	Items      *vocabularyProperty `json:"items"`
}

// vocabularyGap says how a property departs from the shared vocabulary, "" when it does not.
func vocabularyGap(key string, p vocabularyProperty) string {
	if use, ok := replacedKeys[key]; ok {
		return "remplacée par " + use
	}
	is := func(ok bool, want string) string {
		if ok {
			return ""
		}
		return "attendu " + want
	}
	list := func(pattern string) bool {
		return p.Type == "array" && p.Items != nil && p.Items.Pattern == pattern
	}
	switch {
	case key == "title", key == "description":
		return is(p.Widget == "i18n-text", "un i18n-text")
	case key == "name":
		return is(p.Type == "string", "un texte simple")
	case key == "barcode", key == "isbn":
		return is(p.Type == "array" && p.Items != nil && p.Items.Type == "string" && p.Identifier, "une liste de textes x-identifier")
	case key == "release_date":
		return is(p.Type == "string" && p.Format == "date", "une date")
	case strings.HasSuffix(key, "_year"):
		return is(p.Type == "integer", "un entier")
	case key == "language", strings.HasSuffix(key, "_language"):
		return is(p.Type == "string" && p.Pattern == languagePattern && p.Widget == "language", "un code de langue "+languagePattern+", x-widget language")
	case key == "languages", strings.HasSuffix(key, "_languages"):
		return is(list(languagePattern) && p.Widget == "language", "une liste de codes de langue "+languagePattern+", x-widget language")
	case key == "country":
		return is(p.Type == "string" && p.Pattern == countryPattern, "un code de pays "+countryPattern)
	case key == "countries":
		return is(list(countryPattern), "une liste de codes de pays "+countryPattern)
	case key == "genres":
		return is(p.Type == "array" && p.Items != nil && len(p.Items.Enum) > 0, "une liste d'enum")
	case key == "status":
		for _, v := range p.Enum {
			if !slices.Contains(statusValues, v) {
				return fmt.Sprintf("valeur %q hors de l'état de parution", v)
			}
		}
		return is(len(p.Enum) > 0, "un enum")
	}
	return ""
}

func TestPackageVocabulary(t *testing.T) {
	var found []string
	for _, pt := range packagedTypes(t) {
		if pt.kind != "item_type" && pt.kind != "relation_type" {
			continue
		}
		var schema struct {
			Properties map[string]json.RawMessage `json:"properties"`
		}
		if err := json.Unmarshal(pt.schema, &schema); err != nil {
			t.Fatal(err)
		}
		for _, key := range sortedKeys(schema.Properties) {
			var p vocabularyProperty
			if err := json.Unmarshal(schema.Properties[key], &p); err != nil {
				// Un enum de nombres (PEGI) n'a pas de règle ici.
				continue
			}
			if gap := vocabularyGap(key, p); gap != "" {
				found = append(found, fmt.Sprintf("%s/%s.%s : %s", pt.pkg, pt.name, key, gap))
			}
		}
	}
	guard.Check(t, "testdata/vocabulary.txt", found)
}

// Each rule finds its misuse, so that G17 can be trusted.
func TestVocabularyGapFindsMisuses(t *testing.T) {
	cases := []struct {
		key, prop string
		gap       bool
	}{
		{"synopsis", `{"type":"object","x-widget":"i18n-text"}`, true},
		{"title", `{"type":"string"}`, true},
		{"title", `{"type":"object","x-widget":"i18n-text"}`, false},
		{"name", `{"type":"object","x-widget":"i18n-text"}`, true},
		{"barcode", `{"type":"string"}`, true},
		{"barcode", `{"type":"string","x-identifier":true}`, true},
		{"barcode", `{"type":"array","x-identifier":true,"items":{"type":"string"}}`, false},
		{"release_date", `{"type":"string"}`, true},
		{"start_year", `{"type":"string"}`, true},
		{"original_language", `{"type":"string","enum":["fr"]}`, true},
		{"original_language", `{"type":"string","pattern":"^[a-z]{2,3}$"}`, true},
		{"original_language", `{"type":"string","pattern":"^[a-z]{2,3}$","x-widget":"language"}`, false},
		{"audio_languages", `{"type":"array","items":{"type":"string","pattern":"^[a-z]{2,3}$"}}`, true},
		{"audio_languages", `{"type":"array","items":{"type":"string","pattern":"^[a-z]{2,3}$"},"x-widget":"language"}`, false},
		{"languages", `{"type":"array","items":{"type":"string"}}`, true},
		{"country", `{"type":"string"}`, true},
		{"countries", `{"type":"array"}`, true},
		{"genres", `{"type":"array","items":{"type":"string"}}`, true},
		{"status", `{"type":"string","enum":["ongoing","bootleg"]}`, true},
		{"status", `{"type":"string"}`, true},
		{"status", `{"type":"string","enum":["ongoing","out_of_print"]}`, false},
		{"page_count", `{"type":"integer"}`, false},
	}
	for _, c := range cases {
		var p vocabularyProperty
		if err := json.Unmarshal([]byte(c.prop), &p); err != nil {
			t.Fatal(err)
		}
		if got := vocabularyGap(c.key, p); (got != "") != c.gap {
			t.Errorf("%s %s : écart %q", c.key, c.prop, got)
		}
	}
}
