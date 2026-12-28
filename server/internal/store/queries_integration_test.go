//go:build integration

package store_test

import (
	"os"
	"testing"

	"github.com/jackc/pgx/v5"
)

// Version 1.0, lot 9: db/queries_test.sql kept the French keys the domain packages gave up long ago, and answered
// nothing. Every query runs on the seed and finds something: a key or a type renamed in a package fails here.
func TestDemonstrationQueries(t *testing.T) {
	sql, err := os.ReadFile("../../../db/queries_test.sql")
	if err != nil {
		t.Fatal(err)
	}
	conn, err := pgx.Connect(ctx, createDatabase(t, "colec_test_queries", seedDBName))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })
	results, err := conn.PgConn().Exec(ctx, string(sql)).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if len(results) != 10 {
		t.Errorf("%d queries ran, want 10", len(results))
	}
	for i, res := range results {
		if len(res.Rows) == 0 {
			t.Errorf("Q%d finds nothing", i+1)
		}
	}
}
