package external

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestClient(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Header.Get("User-Agent") != "test-agent" {
			t.Errorf("User-Agent = %q", r.Header.Get("User-Agent"))
		}
		switch r.URL.Path {
		case "/big":
			_, _ = w.Write([]byte(strings.Repeat("x", 20)))
		case "/fail":
			w.WriteHeader(http.StatusTooManyRequests)
		default:
			_, _ = w.Write([]byte("ok"))
		}
	}))
	defer srv.Close()

	c := NewClient("test-agent")
	now := time.Date(2026, 10, 11, 12, 0, 0, 0, time.UTC)
	c.now = func() time.Time { return now }
	c.MaxBody = 10
	ctx := context.Background()

	for range 2 {
		if b, err := c.Get(ctx, srv.URL+"/ok"); err != nil || string(b) != "ok" {
			t.Fatalf("Get = %q, %v", b, err)
		}
	}
	if calls != 1 {
		t.Errorf("calls = %d, want 1 (cached)", calls)
	}
	now = now.Add(c.TTL + time.Second)
	if _, err := c.Get(ctx, srv.URL+"/ok"); err != nil || calls != 2 {
		t.Errorf("expired entry: calls = %d, err = %v", calls, err)
	}
	for _, path := range []string{"/big", "/fail"} {
		if _, err := c.Get(ctx, srv.URL+path); !errors.Is(err, ErrUnavailable) {
			t.Errorf("%s: err = %v, want ErrUnavailable", path, err)
		}
	}

	c.MaxEntries = 2
	for _, p := range []string{"/a", "/b", "/c"} {
		_, _ = c.Get(ctx, srv.URL+p)
	}
	if len(c.cache) > 2 {
		t.Errorf("cache size = %d, want ≤ 2", len(c.cache))
	}
}

func TestClient_Throttle(t *testing.T) {
	var times []time.Time
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		times = append(times, time.Now())
		_, _ = w.Write([]byte("ok"))
	}))
	defer srv.Close()

	c := NewClient("test-agent")
	host := strings.TrimPrefix(srv.URL, "http://")
	c.Throttle(host, 50*time.Millisecond)
	ctx := context.Background()
	for _, p := range []string{"/a", "/b", "/a"} { // the second /a comes from the cache
		if _, err := c.Get(ctx, srv.URL+p); err != nil {
			t.Fatal(err)
		}
	}
	if len(times) != 2 {
		t.Fatalf("calls = %d, want 2", len(times))
	}
	if gap := times[1].Sub(times[0]); gap < 45*time.Millisecond {
		t.Errorf("gap = %v, want ≥ 50ms", gap)
	}

	c.Throttle(host, time.Hour)
	_, _ = c.Get(ctx, srv.URL+"/c") // takes the free slot
	short, cancel := context.WithTimeout(ctx, 20*time.Millisecond)
	defer cancel()
	if _, err := c.Get(short, srv.URL+"/d"); !errors.Is(err, ErrUnavailable) {
		t.Errorf("Get past the deadline = %v, want ErrUnavailable", err)
	}
}

// Relecture des règles de Wikimedia du 2026-12-26 : Retry-After n'était pas lu.
func TestClient_GetRetry(t *testing.T) {
	for _, c := range []struct {
		name, header   string
		code           int
		pause, waited  time.Duration // waited: at least
		refused, calls int
		ok             bool
	}{
		{"delay asked by the source", "1", http.StatusTooManyRequests, 0, 950 * time.Millisecond, 1, 2, true},
		{"no delay asked: the pause", "", http.StatusServiceUnavailable, 40 * time.Millisecond, 35 * time.Millisecond, 1, 2, true},
		{"refused twice", "", http.StatusTooManyRequests, 0, 0, 2, 2, false},
		{"delay too long: no second try", "3600", http.StatusTooManyRequests, 0, 0, 1, 1, false},
		{"another failure: no second try", "", http.StatusInternalServerError, 0, 0, 1, 1, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			calls := 0
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				if calls++; calls <= c.refused {
					if c.header != "" {
						w.Header().Set("Retry-After", c.header)
					}
					w.WriteHeader(c.code)
					return
				}
				_, _ = w.Write([]byte("ok"))
			}))
			defer srv.Close()
			start := time.Now()
			_, err := NewClient("test").GetRetry(context.Background(), srv.URL, c.pause)
			if (err == nil) != c.ok || calls != c.calls {
				t.Errorf("%d calls, %v", calls, err)
			}
			if waited := time.Since(start); waited < c.waited {
				t.Errorf("waited %v, want at least %v", waited, c.waited)
			}
		})
	}
}

func TestRetryAfter(t *testing.T) {
	now := time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC)
	for header, want := range map[string]time.Duration{
		"": 0, "7": 7 * time.Second, "-1": 0, "soon": 0,
		"Sat, 26 Dec 2026 12:00:10 GMT": 10 * time.Second, "Sat, 26 Dec 2026 11:00:00 GMT": 0,
	} {
		if got := retryAfter(header, now); got != want {
			t.Errorf("Retry-After %q = %v, want %v", header, got, want)
		}
	}
}

// Même relecture : l'écart n'empêchait pas deux personnes d'avoir chacune une requête en cours.
func TestClient_OneAtATime(t *testing.T) {
	var running, most atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		most.Store(max(most.Load(), running.Add(1)))
		time.Sleep(10 * time.Millisecond)
		running.Add(-1)
		_, _ = w.Write([]byte("ok"))
	}))
	defer srv.Close()
	c := NewClient("test")
	host := strings.TrimPrefix(srv.URL, "http://")
	c.OneAtATime(host)
	var wg sync.WaitGroup
	for i := range 5 {
		wg.Go(func() {
			if _, err := c.Get(context.Background(), srv.URL+"/"+strconv.Itoa(i)); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if most.Load() != 1 {
		t.Errorf("%d requests at once, want 1", most.Load())
	}

	leave, err := c.enter(context.Background(), host)
	if err != nil {
		t.Fatal(err)
	}
	defer leave()
	short, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer cancel()
	if _, err := c.Get(short, srv.URL+"/late"); !errors.Is(err, ErrUnavailable) {
		t.Errorf("Get while the slot is taken = %v, want ErrUnavailable", err)
	}
}

// Audit S-033: each abandoned request kept its slot, and pushed the next ones back by as much.
func TestClient_AbandonedRequestsCostNothing(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok")) }))
	defer srv.Close()
	c := NewClient("test-agent")
	c.Throttle(strings.TrimPrefix(srv.URL, "http://"), 200*time.Millisecond)
	ctx := context.Background()
	start := time.Now()
	if _, err := c.Get(ctx, srv.URL+"/first"); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := range 20 {
		wg.Go(func() {
			gone, cancel := context.WithCancel(ctx)
			time.AfterFunc(20*time.Millisecond, cancel)
			if _, err := c.Get(gone, srv.URL+"/gone"+strconv.Itoa(i)); !errors.Is(err, ErrUnavailable) {
				t.Errorf("abandoned request: %v", err)
			}
		})
	}
	wg.Wait()
	if _, err := c.Get(ctx, srv.URL+"/next"); err != nil {
		t.Fatal(err)
	}
	if d := time.Since(start); d > 2*time.Second { // 200 ms expected, more than 4 s when each one keeps its slot
		t.Errorf("the next request left after %s", d)
	}
}

// Audit S-035: 256 answers of 20 MiB each fitted in the cache.
func TestClient_CacheBudget(t *testing.T) {
	calls := map[string]int{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls[r.URL.Path]++
		n, _ := strconv.Atoi(r.URL.Query().Get("n"))
		_, _ = w.Write([]byte(strings.Repeat("x", n)))
	}))
	defer srv.Close()
	c := NewClient("test-agent")
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	c.now = func() time.Time { return now }
	c.MaxCache, c.MaxCacheBody = 100, 40
	get := func(path string, n int) {
		t.Helper()
		now = now.Add(time.Second)
		if b, err := c.Get(context.Background(), srv.URL+path+"?n="+strconv.Itoa(n)); err != nil || len(b) != n {
			t.Fatalf("%s: %d bytes, %v", path, len(b), err)
		}
	}
	get("/big", 41)
	get("/big", 41)
	if calls["/big"] != 2 || c.cached != 0 {
		t.Errorf("answer over MaxCacheBody: %d calls, %d bytes kept", calls["/big"], c.cached)
	}
	for _, p := range []string{"/a", "/b", "/c"} {
		get(p, 40)
		if c.cached > c.MaxCache {
			t.Errorf("%d bytes kept, %d at most", c.cached, c.MaxCache)
		}
	}
	get("/c", 40)
	get("/a", 40) // the oldest one made room for /c
	if calls["/c"] != 1 || calls["/a"] != 2 || c.cached != 80 {
		t.Errorf("calls %v, %d bytes", calls, c.cached)
	}
	// The expired answers leave without another request.
	now = now.Add(c.TTL + time.Second)
	c.mu.Lock()
	c.sweep()
	c.mu.Unlock()
	if len(c.cache) != 0 || c.cached != 0 {
		t.Errorf("after the sweep: %d answers, %d bytes", len(c.cache), c.cached)
	}
}

func TestClient_SweepIsScheduled(t *testing.T) {
	c := NewClient("test-agent")
	c.TTL = time.Nanosecond
	c.sweepDelay = time.Millisecond
	c.store("u", []byte("body"))
	for range 200 {
		c.mu.Lock()
		n := len(c.cache)
		c.mu.Unlock()
		if n == 0 {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Error("an expired answer is still there")
}
