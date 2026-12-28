package handler

import (
	"fmt"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
)

// Limits per account of the social writes (I-1, I-4): enough for an honest
// use, a brake on a flood. Admins are not limited, as for the uploads.
const (
	rateWindow       = time.Hour
	rateDay          = 24 * time.Hour
	rateReviews      = 60
	rateReports      = 20
	rateReactions    = 300
	rateSweepEntries = 10000
	// Checks of the current password per hour (PUT /me/email, PUT /me/password, DELETE /me), admins included: the
	// stolen token of an admin is the worst case (audit S-025).
	ratePasswordChecks = 10
	// Lots written per hour, one by one or in batches (audit S-032): a whole collection moved or reviewed, not a flood.
	rateLots = 10_000
	// Searches, previews and proposals from the external sources per hour (audit S-033), and how many run at once.
	rateExternal     = 300
	externalAtOnce   = 2
	rateImports      = 30 // imports of a collection per hour, simulations included (audit S-034)
	importsAtOnce    = 1
	importRetryAfter = 10 * time.Second
)

// hourlyLimit counts the writes of each (account, action) per window (an hour
// unless told otherwise).
type hourlyLimit struct {
	now func() time.Time

	mu      sync.Mutex
	windows map[string]*rateWindowCount
}

type rateWindowCount struct {
	start  time.Time
	window time.Duration
	n      int
}

func (l *hourlyLimit) clock() time.Time {
	if l.now != nil {
		return l.now()
	}
	return time.Now()
}

// allow counts one write of user for action in the window, or tells how long to wait.
func (l *hourlyLimit) allow(user uuid.UUID, action string, max int, window time.Duration) (bool, time.Duration) {
	return l.allowN(user, action, 1, max, window)
}

// allowN counts n writes at once: all of them, or none.
func (l *hourlyLimit) allowN(user uuid.UUID, action string, n, max int, window time.Duration) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.clock()
	if l.windows == nil || len(l.windows) > rateSweepEntries {
		for k, w := range l.windows {
			if now.Sub(w.start) >= w.window {
				delete(l.windows, k)
			}
		}
		if l.windows == nil {
			l.windows = map[string]*rateWindowCount{}
		}
	}
	key := action + ":" + user.String()
	w := l.windows[key]
	if w == nil || now.Sub(w.start) >= window {
		w = &rateWindowCount{start: now, window: window}
		l.windows[key] = w
	}
	if w.n+n > max {
		return false, window - now.Sub(w.start)
	}
	w.n += n
	return true, 0
}

// limited answers 429 rate_limited when the account exceeded its hourly limit.
func (h *Handler) limited(w http.ResponseWriter, r *http.Request, action string, max int) bool {
	return h.limitedIn(w, r, action, max, rateWindow, "hour")
}

// limitedLots: limited, for n lots written at once (audit S-032).
func (h *Handler) limitedLots(w http.ResponseWriter, r *http.Request, n int) bool {
	if middleware.GetRole(r.Context()) == model.RoleAdmin {
		return false
	}
	ok, retry := h.rates.allowN(middleware.GetUserID(r.Context()), "lots", n, rateLots, rateWindow)
	if !ok {
		respondRateLimited(w, "lots", rateLots, "hour", retry)
	}
	return !ok
}

// limitedIn: limited, over another window (per is its name in the message).
func (h *Handler) limitedIn(w http.ResponseWriter, r *http.Request, action string, max int, window time.Duration, per string) bool {
	if middleware.GetRole(r.Context()) == model.RoleAdmin {
		return false
	}
	ok, retry := h.rates.allow(middleware.GetUserID(r.Context()), action, max, window)
	if ok {
		return false
	}
	respondRateLimited(w, action, max, per, retry)
	return true
}

// respondRateLimited answers 429 rate_limited for action, limited to max per window (per names it), retry to wait.
func respondRateLimited(w http.ResponseWriter, action string, max int, per string, retry time.Duration) {
	seconds := int(retry.Seconds()) + 1
	w.Header().Set("Retry-After", strconv.Itoa(seconds))
	respondError(w, http.StatusTooManyRequests, "rate_limited",
		fmt.Sprintf("too many %s (%d per %s), retry in %d s", action, max, per, seconds))
}
