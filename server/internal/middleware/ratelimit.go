package middleware

import (
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"sync"
	"time"
)

// RateLimiter is a small in-memory fixed-window limiter keyed by the address
// of the client (Handler, RateKey) or by any other key (Admit: a username).
// It is meant for a single instance (no shared state) and for low-volume
// endpoints such as /auth/login.
type RateLimiter struct {
	limit  int
	window time.Duration
	now    func() time.Time

	mu        sync.Mutex
	buckets   map[string]*bucket
	lastSweep time.Time
}

type bucket struct {
	count int
	start time.Time
}

// NewRateLimiter allows at most limit requests per key during each window.
func NewRateLimiter(limit int, window time.Duration) *RateLimiter {
	return &RateLimiter{
		limit:   limit,
		window:  window,
		now:     time.Now,
		buckets: make(map[string]*bucket),
	}
}

// Allow records one request for key and reports whether it is within the limit.
// When it is not, retryAfter tells how long the client should wait.
func (rl *RateLimiter) Allow(key string) (allowed bool, retryAfter time.Duration) {
	now := rl.now()

	rl.mu.Lock()
	defer rl.mu.Unlock()

	if now.Sub(rl.lastSweep) >= rl.window {
		for k, b := range rl.buckets {
			if now.Sub(b.start) >= rl.window {
				delete(rl.buckets, k)
			}
		}
		rl.lastSweep = now
	}

	b := rl.buckets[key]
	if b == nil || now.Sub(b.start) >= rl.window {
		b = &bucket{start: now}
		rl.buckets[key] = b
	}
	if b.count >= rl.limit {
		return false, rl.window - now.Sub(b.start)
	}
	b.count++
	return true, 0
}

// Admit records one request for key; over the limit, it answers 429 with a
// Retry-After header and returns false.
func (rl *RateLimiter) Admit(w http.ResponseWriter, key string) bool {
	ok, retryAfter := rl.Allow(key)
	if !ok {
		seconds := int(retryAfter.Seconds()) + 1
		w.Header().Set("Retry-After", strconv.Itoa(seconds))
		writeError(w, http.StatusTooManyRequests, "rate_limited",
			"too many attempts, retry in "+strconv.Itoa(seconds)+" s")
	}
	return ok
}

// Handler rejects requests over the limit of their address (RateKey) with 429
// and a Retry-After header.
func (rl *RateLimiter) Handler(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if rl.Admit(w, RateKey(r)) {
			next.ServeHTTP(w, r)
		}
	})
}

// ClientIP returns the host part of RemoteAddr (chi's RealIP middleware, when
// enabled, has already rewritten it from X-Forwarded-For / X-Real-IP).
func ClientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// RateKey is what the limiters count by address: an IPv4 address whole, an
// IPv6 one by its /64 prefix, which a client usually holds entire and could
// otherwise change at each request (audit S-016; nginx does the same for its
// zone public_reads). The logs and the identification traces keep the whole
// address (ClientIP).
func RateKey(r *http.Request) string {
	ip := ClientIP(r)
	addr, err := netip.ParseAddr(ip)
	if err != nil {
		return ip
	}
	addr = addr.Unmap().WithZone("")
	if addr.Is4() {
		return addr.String()
	}
	return netip.PrefixFrom(addr, 64).Masked().String()
}
