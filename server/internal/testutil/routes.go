package testutil

// Route recording for the guards of the handler tests (docs/tests.md § 4, G1 and
// G2): every request served by a test server is kept with the chi pattern it
// matched, the status it got and, for an error, the code of its body.

import (
	"context"
	"net/http"
	"regexp"
	"sort"
	"sync"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
)

// Answer is what a route answered to a test: its status and, for an error, the
// code of the body (model.APIError.Error; empty when the body carries none).
type Answer struct {
	Status int
	Code   string
}

var routeHits = struct {
	sync.Mutex
	answers map[string]map[Answer]bool
}{answers: map[string]map[Answer]bool{}}

// headSize is enough to read the code of an error, which opens its body.
const headSize = 128

// head keeps the first bytes of a response.
type head struct{ buf []byte }

func (h *head) Write(p []byte) (int, error) {
	if room := headSize - len(h.buf); room > 0 {
		h.buf = append(h.buf, p[:min(room, len(p))]...)
	}
	return len(p), nil
}

var errorCode = regexp.MustCompile(`^\s*\{"error":"([a-z_]+)"`)

// recordRoutes serves the router and records what each request matched.
func recordRoutes(router http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// chi fills a route context found in the request instead of taking its own:
		// the matched pattern is read from it once the request is served.
		rctx := chi.NewRouteContext()
		ww := chimiddleware.NewWrapResponseWriter(w, r.ProtoMajor)
		var body head
		ww.Tee(&body)
		router.ServeHTTP(ww, r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx)))
		pattern := rctx.RoutePattern()
		if pattern == "" {
			return // no route: nothing to credit
		}
		answer := Answer{Status: ww.Status()}
		if answer.Status == 0 {
			answer.Status = http.StatusOK
		}
		if answer.Status >= http.StatusBadRequest {
			if m := errorCode.FindSubmatch(body.buf); m != nil {
				answer.Code = string(m[1])
			}
		}
		key := r.Method + " " + pattern
		routeHits.Lock()
		defer routeHits.Unlock()
		if routeHits.answers[key] == nil {
			routeHits.answers[key] = map[Answer]bool{}
		}
		routeHits.answers[key][answer] = true
	})
}

// RouteHits returns what each route of the test servers answered so far, keyed
// by method and chi pattern ("GET /api/v1/items/{id}").
func RouteHits() map[string][]Answer {
	routeHits.Lock()
	defer routeHits.Unlock()
	out := make(map[string][]Answer, len(routeHits.answers))
	for key, answers := range routeHits.answers {
		for answer := range answers {
			out[key] = append(out[key], answer)
		}
		sort.Slice(out[key], func(i, j int) bool {
			a, b := out[key][i], out[key][j]
			if a.Status != b.Status {
				return a.Status < b.Status
			}
			return a.Code < b.Code
		})
	}
	return out
}
