package store

import (
	"context"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Lot G, tranché le 2026-11-14: when the first ping failed, NewPgStore returned
// the error and left the pool open (its health-check goroutine running). The
// pool aims at a closed port: once pingOrClose fails, a second ping must find
// the pool closed, not try to connect again.
func TestPingOrClose_ClosesThePoolOnFailure(t *testing.T) {
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, "postgres://colec:colec@127.0.0.1:1/colec?connect_timeout=1")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err := pingOrClose(ctx, pool); err == nil {
		t.Fatal("ping of a closed port succeeded")
	}
	if err := pool.Ping(ctx); err == nil || !strings.Contains(err.Error(), "closed pool") {
		t.Errorf("pool still open after the failed ping: %v", err)
	}
}

// Audit S-034: pgx opened four connections on a small machine, all taken by four imports.
func TestPoolConfig_Size(t *testing.T) {
	for url, want := range map[string]int32{
		"postgres://colec:colec@localhost/colec":                   20,
		"postgres://colec:colec@localhost/colec?pool_max_conns=7":  7,
		"host=localhost dbname=colec user=colec pool_max_conns=50": 50,
	} {
		if cfg, err := poolConfig(url); err != nil || cfg.MaxConns != want {
			t.Errorf("%s: %+v %v, want %d", url, cfg, err, want)
		}
	}
	if _, err := poolConfig("postgres://%zz"); err == nil {
		t.Error("malformed URL accepted")
	}
}
