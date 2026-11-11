package testutil

// Route recording for the guards of the handler tests (docs/tests.md § 4, G1 and
// G2): every request served by a test server is kept with the chi pattern it
// matched and the status it got.

import (
	"context"
	"net/http"
	"sort"
	"sync"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
)

var routeHits = struct {
	sync.Mutex
	statuses map[string]map[int]bool
}{statuses: map[string]map[int]bool{}}

// recordRoutes serves the router and records what each request matched.
func recordRoutes(router http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// chi fills a route context found in the request instead of taking its own:
		// the matched pattern is read from it once the request is served.
		rctx := chi.NewRouteContext()
		ww := chimiddleware.NewWrapResponseWriter(w, r.ProtoMajor)
		router.ServeHTTP(ww, r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx)))
		pattern := rctx.RoutePattern()
		if pattern == "" {
			return // no route: nothing to credit
		}
		status := ww.Status()
		if status == 0 {
			status = http.StatusOK
		}
		key := r.Method + " " + pattern
		routeHits.Lock()
		defer routeHits.Unlock()
		if routeHits.statuses[key] == nil {
			routeHits.statuses[key] = map[int]bool{}
		}
		routeHits.statuses[key][status] = true
	})
}

// RouteHits returns the statuses answered so far by each route of the test
// servers, keyed by method and chi pattern ("GET /api/v1/items/{id}").
func RouteHits() map[string][]int {
	routeHits.Lock()
	defer routeHits.Unlock()
	out := make(map[string][]int, len(routeHits.statuses))
	for key, statuses := range routeHits.statuses {
		for status := range statuses {
			out[key] = append(out[key], status)
		}
		sort.Ints(out[key])
	}
	return out
}
