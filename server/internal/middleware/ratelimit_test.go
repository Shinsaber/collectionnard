package middleware_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/shinsaber/colec/internal/middleware"
)

func TestRateLimiter_Allow(t *testing.T) {
	rl := middleware.NewRateLimiter(3, time.Minute)

	for i := 0; i < 3; i++ {
		if ok, _ := rl.Allow("a"); !ok {
			t.Fatalf("request %d should be allowed", i+1)
		}
	}
	ok, retry := rl.Allow("a")
	if ok {
		t.Fatal("4th request should be rejected")
	}
	if retry <= 0 || retry > time.Minute {
		t.Errorf("unexpected retryAfter %s", retry)
	}
	// Another key is independent.
	if ok, _ := rl.Allow("b"); !ok {
		t.Error("other key should be allowed")
	}
}

func TestRateLimiter_Handler(t *testing.T) {
	rl := middleware.NewRateLimiter(2, time.Minute)
	h := rl.Handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	codes := []int{}
	for i := 0; i < 3; i++ {
		req := httptest.NewRequest("POST", "/login", nil)
		req.RemoteAddr = "10.0.0.1:1234"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		codes = append(codes, w.Code)
		if i == 2 {
			if w.Header().Get("Retry-After") == "" {
				t.Error("expected Retry-After header")
			}
			if ct := w.Header().Get("Content-Type"); ct != "application/json" {
				t.Errorf("expected JSON body, got %q", ct)
			}
		}
	}
	want := []int{200, 200, 429}
	for i := range want {
		if codes[i] != want[i] {
			t.Errorf("request %d: expected %d, got %d", i+1, want[i], codes[i])
		}
	}

	// A different IP is not affected.
	req := httptest.NewRequest("POST", "/login", nil)
	req.RemoteAddr = "10.0.0.2:1234"
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("other IP: expected 200, got %d", w.Code)
	}
}

// Audit S-016 : une adresse IPv6 compte pour son préfixe /64, qu'un client détient en entier ; une IPv4 compte
// entière, même écrite en IPv6 ; les journaux et les traces gardent l'adresse entière (ClientIP).
func TestRateKey(t *testing.T) {
	for remote, want := range map[string]string{
		"192.0.2.7:1234":                         "192.0.2.7",
		"[::ffff:192.0.2.7]:1234":                "192.0.2.7",
		"[2001:db8:1:2:3:4:5:6]:1234":            "2001:db8:1:2::/64",
		"[2001:db8:1:2:ffff:ffff:ffff:ffff]:443": "2001:db8:1:2::/64",
		"[fe80::1%eth0]:80":                      "fe80::/64",
		"pas-une-adresse":                        "pas-une-adresse",
	} {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.RemoteAddr = remote
		if got := middleware.RateKey(r); got != want {
			t.Errorf("RateKey(%s) = %q, want %q", remote, got, want)
		}
	}
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.RemoteAddr = "[2001:db8:1:2:3:4:5:6]:1234"
	if got := middleware.ClientIP(r); got != "2001:db8:1:2:3:4:5:6" {
		t.Errorf("ClientIP must keep the whole address: %q", got)
	}
}

// Audit S-016 : deux adresses d'un même /64 partagent leur compteur ; un autre /64 garde le sien.
func TestRateLimiter_HandlerCountsAnIPv6PrefixOnce(t *testing.T) {
	rl := middleware.NewRateLimiter(1, time.Minute)
	h := rl.Handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	call := func(remote string) int {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		r.RemoteAddr = remote
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	if code := call("[2001:db8::1]:1000"); code != http.StatusOK {
		t.Fatalf("first address: %d", code)
	}
	if code := call("[2001:db8::2]:1000"); code != http.StatusTooManyRequests {
		t.Errorf("same /64, another address: %d, want 429", code)
	}
	if code := call("[2001:db8:0:1::1]:1000"); code != http.StatusOK {
		t.Errorf("another /64: %d, want 200", code)
	}
}

// Admit answers the 429 itself, for a key that is not an address (the login per username, audit S-016).
func TestRateLimiter_Admit(t *testing.T) {
	rl := middleware.NewRateLimiter(1, time.Minute)
	if !rl.Admit(httptest.NewRecorder(), "alice") {
		t.Fatal("first attempt refused")
	}
	w := httptest.NewRecorder()
	if rl.Admit(w, "alice") {
		t.Fatal("second attempt admitted")
	}
	if w.Code != http.StatusTooManyRequests || w.Header().Get("Retry-After") == "" ||
		!strings.Contains(w.Body.String(), `"rate_limited"`) {
		t.Errorf("refusal: %d %q %s", w.Code, w.Header().Get("Retry-After"), w.Body.String())
	}
}
