package wikidata

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/shinsaber/colec/internal/external"
)

// Relecture des règles de Wikimedia du 2026-12-26 (docs/sources-externes.md, « Accès aux sources ») : 200 requêtes par
// minute au plus sans compte ; l'écart de 0,2 s en permettait 300.
func TestSpacingKeepsUnderTheLimitOfWikimedia(t *testing.T) {
	if perMinute := time.Minute / Spacing; perMinute >= 200 {
		t.Errorf("%d requests a minute, want fewer than 200", perMinute)
	}
	if retryDelay < 5*time.Second {
		t.Errorf("pause without Retry-After = %v, want at least 5s", retryDelay)
	}
}

// Même relecture : un 503 porte la même consigne qu'un 429 ; il faisait échouer la requête aussitôt.
func TestOverloadedServerIsTriedAgain(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if calls++; calls == 1 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		_, _ = w.Write([]byte(`{"entities":{"Q1":{"id":"Q1"}}}`))
	}))
	defer srv.Close()
	wd := New(external.NewClient("test"))
	wd.BaseURL, wd.RetryDelay = srv.URL, 0
	ents, err := wd.Entities(context.Background(), []string{"Q1"}, []string{"fr"}, false)
	if err != nil || ents["Q1"] == nil || calls != 2 {
		t.Errorf("%d calls, %v, %v", calls, ents, err)
	}
}
