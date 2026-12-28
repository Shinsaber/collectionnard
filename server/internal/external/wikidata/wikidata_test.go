package wikidata

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/shinsaber/colec/internal/external"
)

// A 429 (rate limit) is tried once more, a second one is reported.
func TestRateLimit(t *testing.T) {
	for _, c := range []struct{ refused, calls int }{{1, 2}, {2, 2}} {
		calls := 0
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			calls++
			if calls <= c.refused {
				w.WriteHeader(http.StatusTooManyRequests)
				return
			}
			_, _ = w.Write([]byte(`{"entities":{"Q1":{"id":"Q1","labels":{"fr":{"language":"fr","value":"univers"}}}}}`))
		}))
		wd := New(external.NewClient("test"))
		wd.BaseURL, wd.RetryDelay = srv.URL, 0
		ents, err := wd.Entities(context.Background(), []string{"Q1"}, []string{"fr"}, false)
		var status *external.StatusError
		if calls != c.calls || (c.refused == 1) != (err == nil && ents["Q1"] != nil) || (c.refused == 2) != errors.As(err, &status) {
			t.Errorf("%d refusals: %d calls, %v", c.refused, calls, err)
		}
		srv.Close()
	}
}
