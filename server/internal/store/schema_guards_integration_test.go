//go:build integration

package store_test

import (
	"net/url"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/guard"
)

// schemaConn opens a connection to the test database, to read its catalogue.
func schemaConn(t *testing.T) *pgx.Conn {
	t.Helper()
	u, err := url.Parse(baseURL)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + testDBName
	conn, err := pgx.Connect(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })
	return conn
}

// Every foreign key has an index that starts with its column: deleting or
// updating the referenced row looks the referencing rows up (ON DELETE CASCADE
// or SET NULL), and most of these columns are filtered on by a query. A table
// added without such an index fails here; the known deviations are listed with
// their reason in testdata/unindexed_foreign_keys.txt (docs/tests.md § 4).
// Audit Q-019
func TestForeignKeysAreIndexed(t *testing.T) {
	// An index counts when the key is its first column and it is not partial, or
	// partial on that column being set only (the lookups of a key never ask for NULL).
	conn := schemaConn(t)
	rows, err := conn.Query(ctx, `
		SELECT c.conrelid::regclass::text || '.' || a.attname || ' → ' || c.confrelid::regclass::text
		FROM pg_constraint c
		JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
		WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
			AND NOT EXISTS (
				SELECT 1 FROM pg_index i
				WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]
					AND (i.indpred IS NULL OR pg_get_expr(i.indpred, i.indrelid) = '(' || a.attname || ' IS NOT NULL)'))
		ORDER BY 1`)
	if err != nil {
		t.Fatal(err)
	}
	missing, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	var total int
	if err := conn.QueryRow(ctx, `SELECT count(*) FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`).Scan(&total); err != nil || total < 40 {
		t.Fatalf("only %d foreign keys read (%v): the guard no longer sees the schema", total, err)
	}
	guard.Check(t, "testdata/unindexed_foreign_keys.txt", missing)
}

// G16 — every column that names a member (a foreign key to users, the columns
// of users itself, of closed_accounts and content_traces, which keep them a year) is declared in testdata/personal_data.txt with what
// becomes of it when the account is deleted and whether the account export
// carries it (Phase 8, docs/phases/ouverture-publique.md, lots 0 and 2). A table
// added with a reference to a member fails here until its fate is written; the
// declared ON DELETE rule is read from the schema, so changing it changes the line.
func TestPersonalDataIsMapped(t *testing.T) {
	conn := schemaConn(t)
	rows, err := conn.Query(ctx, `
		SELECT c.conrelid::regclass::text || '.' || a.attname || ' → users ' ||
			CASE c.confdeltype WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'r' THEN 'RESTRICT'
				WHEN 'd' THEN 'SET DEFAULT' ELSE 'NO ACTION' END
		FROM pg_constraint c
		JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
		WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass
		UNION ALL
		SELECT table_name || '.' || column_name FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name IN ('users', 'closed_accounts', 'content_traces', 'reserved_usernames')
		ORDER BY 1`)
	if err != nil {
		t.Fatal(err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	if len(found) < 40 {
		t.Fatalf("only %d columns read: the guard no longer sees the schema", len(found))
	}
	guard.CheckDeclared(t, "testdata/personal_data.txt", found)
}
