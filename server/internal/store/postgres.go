package store

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

// PgStore implements Store backed by PostgreSQL.
type PgStore struct {
	pool *pgxpool.Pool
}

// statementTimeout bounds every statement server-side so that a pathological
// query cannot hold a connection indefinitely.
const statementTimeout = "10000" // ms

// maxConns is the size of the pool unless the URL sets pool_max_conns: the
// default of pgx (four, or one per core) is taken whole by a few long
// transactions (audit S-034). PostgreSQL accepts a hundred by default.
const maxConns = 20

// NewPgStore connects to databaseURL (see NewPgStoreFromConfig).
func NewPgStore(ctx context.Context, databaseURL string) (*PgStore, error) {
	cfg, err := poolConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	return NewPgStoreFromConfig(ctx, cfg)
}

func poolConfig(databaseURL string) (*pgxpool.Config, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err == nil && !strings.Contains(databaseURL, "pool_max_conns") {
		cfg.MaxConns = maxConns
	}
	return cfg, err
}

// NewPgStoreFromConfig connects with a pool configuration the caller has
// prepared from pgxpool.ParseConfig: a tracer on its ConnConfig, for a test
// that counts the queries of a call (audit Q-015). Every statement is bounded
// by statementTimeout unless the configuration sets statement_timeout.
func NewPgStoreFromConfig(ctx context.Context, cfg *pgxpool.Config) (*PgStore, error) {
	if _, set := cfg.ConnConfig.RuntimeParams["statement_timeout"]; !set {
		cfg.ConnConfig.RuntimeParams["statement_timeout"] = statementTimeout
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("connect to database: %w", err)
	}
	if err := pingOrClose(ctx, pool); err != nil {
		return nil, err
	}
	return &PgStore{pool: pool}, nil
}

// pingOrClose checks the first connection; on failure the pool is closed, its
// background goroutines with it, since nobody else holds it.
func pingOrClose(ctx context.Context, pool *pgxpool.Pool) error {
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return fmt.Errorf("ping database: %w", err)
	}
	return nil
}

func (s *PgStore) Close() {
	s.pool.Close()
}

// Ping checks the database connection (used by GET /healthz).
func (s *PgStore) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}
