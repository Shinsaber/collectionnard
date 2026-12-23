package handler

import (
	"net/http"
	"slices"
	"strings"

	"github.com/shinsaber/colec/internal/label"
)

// readerLang is the language of the interface of the reader, which the front
// sends as Accept-Language: the first one of the header the interface has, else
// the default. It only sorts the texts by language; every language is returned.
func readerLang(r *http.Request) string {
	for _, part := range strings.Split(r.Header.Get("Accept-Language"), ",") {
		tag, _, _ := strings.Cut(strings.TrimSpace(part), ";")
		tag, _, _ = strings.Cut(strings.ToLower(tag), "-")
		if slices.Contains(label.Langs, tag) {
			return tag
		}
	}
	return label.Langs[0]
}
