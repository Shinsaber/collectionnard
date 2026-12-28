//go:build integration

package store_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/dbmigrate"
)

// Version 1.0, lot 9: the 45 migrations of the 0.x versions became one. A database they built is refused, by the
// migrations and by the server, with a message that says what to do; it is left as it was. A database of the 1.0
// passes, before its migrations (empty) and after them.
func TestBaseBefore1IsRefused(t *testing.T) {
	oldURL := createDatabase(t, "colec_test_old_base", "")
	conn, err := pgx.Connect(ctx, oldURL)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()
	// What tern left in a 0.x database, stopped at a version the 1.0 may reach one day.
	if _, err := conn.Exec(ctx, `CREATE TABLE schema_version (version int PRIMARY KEY);
		INSERT INTO schema_version VALUES (1)`); err != nil {
		t.Fatal(err)
	}
	for name, err := range map[string]error{
		"migrate": dbmigrate.Migrate(ctx, oldURL, migrationsDir),
		"serve":   dbmigrate.CheckBase(ctx, oldURL),
	} {
		if !errors.Is(err, dbmigrate.ErrBaseBefore1) {
			t.Errorf("%s: %v, want ErrBaseBefore1", name, err)
		} else if !strings.Contains(err.Error(), "empty database") {
			t.Errorf("%s: the message does not say what to do: %v", name, err)
		}
	}
	var tables int
	if err := conn.QueryRow(ctx, `SELECT count(*) FROM pg_tables WHERE schemaname = 'public'`).Scan(&tables); err != nil || tables != 1 {
		t.Errorf("tables of the refused base: %d %v, want schema_version alone", tables, err)
	}

	newURL := createDatabase(t, "colec_test_new_base", "")
	if err := dbmigrate.CheckBase(ctx, newURL); err != nil {
		t.Errorf("empty base: %v", err)
	}
	for range 2 { // the second time, nothing is left to apply
		if err := dbmigrate.Migrate(ctx, newURL, migrationsDir); err != nil {
			t.Fatal(err)
		}
	}
	// The server checks with its own role.
	if err := dbmigrate.CheckBase(ctx, asAppRole(t, newURL)); err != nil {
		t.Errorf("base of the 1.0: %v", err)
	}
}
