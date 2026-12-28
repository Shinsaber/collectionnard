// Package external fetches the open data sources used to fill the catalogue
// (Wikidata, BnF, MusicBrainz). Subpackages hold one client per source; the
// connectors (package connectors) map their data onto the item types of a domain.
package external

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"sync"
	"time"
)

// ErrUnavailable wraps every failure to reach a source or to read its answer
// (network, timeout, HTTP status, oversized or malformed body).
var ErrUnavailable = errors.New("external source unavailable")

// ErrNotFound means the source answered but does not know the requested entity.
var ErrNotFound = errors.New("external entity not found")

// StatusError is an answer other than 200 or 404 (an ErrUnavailable).
type StatusError struct {
	Host string
	Code int
	// RetryAfter is the delay the source asks for before another try (0: none given).
	RetryAfter time.Duration
}

func (e *StatusError) Error() string {
	return fmt.Sprintf("%v: %s answered HTTP %d", ErrUnavailable, e.Host, e.Code)
}

func (e *StatusError) Unwrap() error { return ErrUnavailable }

const (
	defaultTimeout    = 20 * time.Second
	defaultMaxBody    = 20 << 20 // 20 MiB: a BnF page of 1000 UNIMARC records is about 7 MiB
	defaultTTL        = 15 * time.Minute
	defaultMaxEntries = 256
	// The answers kept weigh 64 MiB at most together, and one of more than 4 MiB (a full BnF page of 500 records is
	// about 3.5 MiB) is not kept (audit S-035).
	defaultMaxCache     = 64 << 20
	defaultMaxCacheBody = 4 << 20

	// maxRetryAfter bounds the delay GetRetry waits for: past it, the answer is an error at once
	// (a whole request to the server has two minutes).
	maxRetryAfter = 30 * time.Second
)

// Client performs GET requests with an identified User-Agent, a timeout, a
// body size cap and a small in-memory cache: the preview and the import of the
// same selection reuse the answers instead of querying the sources twice.
type Client struct {
	HTTP       *http.Client
	UserAgent  string
	MaxBody    int64
	TTL        time.Duration
	MaxEntries int
	// MaxCache bounds the bytes kept, MaxCacheBody those of one answer.
	MaxCache, MaxCacheBody int

	mu     sync.Mutex
	cache  map[string]cacheEntry
	cached int  // bytes kept
	sweeps bool // a sweep of the expired answers is scheduled
	now    func() time.Time
	// sweepDelay: how long after the TTL the sweep runs, for the entry that scheduled it to be expired.
	sweepDelay time.Duration

	// spacing: minimum delay between two requests to a host (rate limit of
	// the source, such as MusicBrainz: one request per second); next: when the
	// next request may leave; turns: who waits for it, one at a time.
	throttleMu sync.Mutex
	spacing    map[string]time.Duration
	next       map[string]time.Time
	turns      map[string]chan struct{}
	// single: hosts asked one request at a time; the slot is taken for the whole request.
	single map[string]chan struct{}
}

type cacheEntry struct {
	body    []byte
	expires time.Time
}

// NewClient returns a client with the default timeout, size cap and cache.
func NewClient(userAgent string) *Client {
	return &Client{
		HTTP:         &http.Client{Timeout: defaultTimeout},
		UserAgent:    userAgent,
		MaxBody:      defaultMaxBody,
		TTL:          defaultTTL,
		MaxEntries:   defaultMaxEntries,
		MaxCache:     defaultMaxCache,
		MaxCacheBody: defaultMaxCacheBody,
		cache:        map[string]cacheEntry{},
		now:          time.Now,
		sweepDelay:   time.Second,
	}
}

// Throttle spaces the requests to host by at least d (answers from the cache
// are not delayed).
func (c *Client) Throttle(host string, d time.Duration) {
	c.throttleMu.Lock()
	defer c.throttleMu.Unlock()
	if c.spacing == nil {
		c.spacing = map[string]time.Duration{}
	}
	if c.next == nil {
		c.next = map[string]time.Time{}
	}
	c.spacing[host] = d
}

// OneAtATime allows a single request to host at once, whatever the number of users.
func (c *Client) OneAtATime(host string) {
	c.throttleMu.Lock()
	defer c.throttleMu.Unlock()
	if c.single == nil {
		c.single = map[string]chan struct{}{}
	}
	if c.single[host] == nil {
		c.single[host] = make(chan struct{}, 1)
	}
}

// enter takes the slot of a host asked one request at a time; the function returned frees it.
func (c *Client) enter(ctx context.Context, host string) (func(), error) {
	c.throttleMu.Lock()
	slot := c.single[host]
	c.throttleMu.Unlock()
	if slot == nil {
		return func() {}, nil
	}
	select {
	case slot <- struct{}{}:
		return func() { <-slot }, nil
	case <-ctx.Done():
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, ctx.Err())
	}
}

// hold delays the next request to host, for every user, by at least d.
func (c *Client) hold(host string, d time.Duration) {
	c.throttleMu.Lock()
	defer c.throttleMu.Unlock()
	if c.next == nil {
		c.next = map[string]time.Time{}
	}
	if at := time.Now().Add(d); at.After(c.next[host]) {
		c.next[host] = at
	}
}

// wait blocks until a request to host is allowed (or ctx ends). The requests
// take turns: only the one whose turn it is waits for the date, and it takes
// the slot when it leaves, so that an abandoned request costs the next ones
// nothing (audit S-033). A date past the deadline of ctx is refused at once.
func (c *Client) wait(ctx context.Context, host string) error {
	c.throttleMu.Lock()
	if c.turns == nil {
		c.turns = map[string]chan struct{}{}
	}
	turn := c.turns[host]
	if turn == nil {
		turn = make(chan struct{}, 1)
		c.turns[host] = turn
	}
	c.throttleMu.Unlock()
	select {
	case turn <- struct{}{}:
		defer func() { <-turn }()
	case <-ctx.Done():
		return fmt.Errorf("%w: %v", ErrUnavailable, ctx.Err())
	}
	for {
		delay := c.take(host)
		if delay <= 0 {
			return nil
		}
		if deadline, ok := ctx.Deadline(); ok && time.Now().Add(delay).After(deadline) {
			return fmt.Errorf("%w: %s asks to wait %s", ErrUnavailable, host, delay.Round(time.Second))
		}
		t := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			t.Stop()
			return fmt.Errorf("%w: %v", ErrUnavailable, ctx.Err())
		case <-t.C: // hold may have moved the date meanwhile: read it again
		}
	}
}

// take reserves the slot of a request to host when it may leave now (0), or tells how long to wait.
func (c *Client) take(host string) time.Duration {
	c.throttleMu.Lock()
	defer c.throttleMu.Unlock()
	now := time.Now()
	if delay := c.next[host].Sub(now); delay > 0 {
		return delay
	}
	if d := c.spacing[host]; d > 0 {
		c.next[host] = now.Add(d)
	}
	return 0
}

// Get returns the body of a 200 answer (from the cache when still fresh).
func (c *Client) Get(ctx context.Context, url string) ([]byte, error) {
	if body, ok := c.lookup(url); ok {
		return body, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	leave, err := c.enter(ctx, req.URL.Host)
	if err != nil {
		return nil, err
	}
	defer leave()
	if err := c.wait(ctx, req.URL.Host); err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", c.UserAgent)
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusNotFound {
		return nil, fmt.Errorf("%w: %s answered HTTP 404", ErrNotFound, req.URL.Host)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, &StatusError{
			Host: req.URL.Host, Code: resp.StatusCode, RetryAfter: retryAfter(resp.Header.Get("Retry-After"), time.Now()),
		}
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, c.MaxBody+1))
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	if int64(len(body)) > c.MaxBody {
		return nil, fmt.Errorf("%w: %s answer larger than %d bytes", ErrUnavailable, req.URL.Host, c.MaxBody)
	}
	c.store(url, body)
	return body, nil
}

// GetRetry is Get with a second try after a refusal (429, over the rate limit, or 503, overloaded): once the delay the
// source asks for (Retry-After) has passed, or pause when it gives none. The other requests to the host wait as well.
func (c *Client) GetRetry(ctx context.Context, url string, pause time.Duration) ([]byte, error) {
	body, err := c.Get(ctx, url)
	var status *StatusError
	if !errors.As(err, &status) ||
		(status.Code != http.StatusTooManyRequests && status.Code != http.StatusServiceUnavailable) {
		return body, err
	}
	if status.RetryAfter > 0 {
		pause = status.RetryAfter
	}
	if pause > maxRetryAfter {
		return nil, err
	}
	c.hold(status.Host, pause)
	return c.Get(ctx, url)
}

// retryAfter reads a Retry-After header: a number of seconds or an HTTP date; 0 when absent, past or malformed.
func retryAfter(header string, now time.Time) time.Duration {
	if s, err := strconv.Atoi(header); err == nil {
		return time.Duration(max(s, 0)) * time.Second
	}
	if at, err := http.ParseTime(header); err == nil {
		return max(at.Sub(now), 0)
	}
	return 0
}

func (c *Client) lookup(url string) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.cache[url]
	if !ok || c.clock().After(e.expires) {
		return nil, false
	}
	return e.body, true
}

// store keeps an answer within the budgets: what expires first leaves first.
func (c *Client) store(url string, body []byte) {
	if c.TTL <= 0 || c.MaxEntries <= 0 || len(body) > min(c.MaxCacheBody, c.MaxCache) {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.cache == nil {
		c.cache = map[string]cacheEntry{}
	}
	now := c.clock()
	c.drop(url)
	for len(c.cache) >= c.MaxEntries || c.cached+len(body) > c.MaxCache {
		oldest := ""
		for k, e := range c.cache {
			if oldest == "" || e.expires.Before(c.cache[oldest].expires) {
				oldest = k
			}
		}
		c.drop(oldest)
	}
	c.cache[url] = cacheEntry{body: body, expires: now.Add(c.TTL)}
	c.cached += len(body)
	c.schedule()
}

// drop forgets an answer; c.mu is held.
func (c *Client) drop(url string) {
	c.cached -= len(c.cache[url].body)
	delete(c.cache, url)
}

// schedule has the expired answers swept once the latest one is, without
// waiting for another request; c.mu is held.
func (c *Client) schedule() {
	if c.sweeps || len(c.cache) == 0 {
		return
	}
	c.sweeps = true
	time.AfterFunc(c.TTL+c.sweepDelay, func() {
		c.mu.Lock()
		defer c.mu.Unlock()
		c.sweeps = false
		c.sweep()
		c.schedule()
	})
}

// sweep forgets the expired answers; c.mu is held.
func (c *Client) sweep() {
	now := c.clock()
	for url, e := range c.cache {
		if now.After(e.expires) {
			c.drop(url)
		}
	}
}

func (c *Client) clock() time.Time {
	if c.now != nil {
		return c.now()
	}
	return time.Now()
}
