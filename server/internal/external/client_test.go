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
