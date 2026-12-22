//go:build integration

package store_test

import (
	"net/url"
	"strings"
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

// G16 — every column that names a member (a foreign key to users, the columns of users itself, of closed_accounts,
// content_traces and reserved_usernames, which outlive the account) is declared in testdata/personal_data.txt with
// what becomes of it when the account is deleted and whether the account export carries it (Phase 8,
// docs/phases/ouverture-publique.md, lots 0 and 2). A table added with a reference to a member fails here until its
// fate is written; the declared ON DELETE rule is read from the schema, so changing it changes the line. A target
// without foreign key (target_id beside a target_kind), which may name an account (a reported profile, lot 4c), is
// declared as well (audit C-024).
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
		UNION ALL
		SELECT c.table_name || '.target_id (cible : target_kind)' FROM information_schema.columns c
		WHERE c.table_schema = 'public' AND c.column_name = 'target_id' AND EXISTS (
			SELECT 1 FROM information_schema.columns k
			WHERE k.table_schema = 'public' AND k.table_name = c.table_name AND k.column_name = 'target_kind')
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

// A column of users that DeleteAccount copies into closed_accounts outlives the account there, for that table's
// durations: its declaration sends the reader to closed_accounts instead of stating a duration of its own, which the
// map got wrong once (audit C-024: « gardé un an » for a name and an e-mail kept five years).
func TestClosedAccountColumnsReferToClosedAccounts(t *testing.T) {
	conn := schemaConn(t)
	// Same name in both tables, plus the two the copy renames.
	rows, err := conn.Query(ctx, `
		SELECT 'users.' || u.column_name FROM information_schema.columns u
		JOIN information_schema.columns c ON c.table_schema = 'public' AND c.table_name = 'closed_accounts'
			AND c.column_name = CASE u.column_name WHEN 'id' THEN 'user_id' WHEN 'password' THEN 'password_hash'
				ELSE u.column_name END
		WHERE u.table_schema = 'public' AND u.table_name = 'users'
		ORDER BY 1`)
	if err != nil {
		t.Fatal(err)
	}
	copied, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	if len(copied) < 6 {
		t.Fatalf("only %d columns of users found in closed_accounts: %v", len(copied), copied)
	}
	declared, err := guard.Load("testdata/personal_data.txt")
	if err != nil {
		t.Fatal(err)
	}
	for _, column := range copied {
		if reason := declared.Reason(column); !strings.Contains(reason, "closed_accounts") {
			t.Errorf("%s : la déclaration doit renvoyer à closed_accounts, qui la garde : %q", column, reason)
		}
	}
}
