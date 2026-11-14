//go:build integration

package store_test

import (
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/dbmigrate"
)

// Migration 030 (audit C-008): a relation type whose numeric `order` property
// ranked its relations, with no `x-sort`, gets ["order"]; the reference copy of
// its package gets it too, so that the next package version replaces the value
// instead of merging both lists. The other types are left as they are.
func TestMigration030_SortByOrder(t *testing.T) {
	dbURL := createDatabase(t, "colec_test_migration_030", "")
	if err := dbmigrate.Migrate(ctx, dbURL, migrationsBefore(t, "030")); err != nil {
		t.Fatal(err)
	}
	conn, err := pgx.Connect(ctx, dbURL)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()

	schemas := map[string]string{
		"ranked":    `{"type":"object","properties":{"order":{"type":"integer"}}}`,
		"decimal":   `{"type":"object","properties":{"order":{"type":"number"}}}`,
		"own":       `{"type":"object","properties":{"order":{"type":"integer"},"disc":{"type":"integer"}},"x-sort":["disc"]}`,
		"text":      `{"type":"object","properties":{"order":{"type":"string"}}}`,
		"unranked":  `{"type":"object","properties":{"disc":{"type":"integer"}}}`,
		"no_schema": `{}`,
	}
	ids := map[string]uuid.UUID{}
	for name, schema := range schemas {
		ids[name] = uuid.New()
		if _, err := conn.Exec(ctx, `INSERT INTO relation_types (id, name, attributes_schema) VALUES ($1, $2, $3)`,
			ids[name], "m30_"+name, schema); err != nil {
			t.Fatal(err)
		}
	}
	// Installed from a package: the reference copy holds the schema as the package applied it.
	for _, name := range []string{"ranked", "text"} {
		if _, err := conn.Exec(ctx, `INSERT INTO meta_type_origins (kind, meta_type_id, domain, package_version, base)
			VALUES ('relation_types', $1, 'm30', 1, jsonb_build_object('name', $2::text, 'attributes_schema', $3::jsonb))`,
			ids[name], "m30_"+name, schemas[name]); err != nil {
			t.Fatal(err)
		}
	}

	if err := dbmigrate.Migrate(ctx, dbURL, migrationsDir); err != nil {
		t.Fatal(err)
	}
	sortOf := func(query string, id uuid.UUID) string {
		t.Helper()
		var raw json.RawMessage
		if err := conn.QueryRow(ctx, query, id).Scan(&raw); err != nil {
			t.Fatal(err)
		}
		return string(raw)
	}
	typeSort := `SELECT coalesce(attributes_schema -> 'x-sort', 'null') FROM relation_types WHERE id = $1`
	for name, want := range map[string]string{
		"ranked": `["order"]`, "decimal": `["order"]`, "own": `["disc"]`,
		"text": `null`, "unranked": `null`, "no_schema": `null`,
	} {
		if got := sortOf(typeSort, ids[name]); got != want {
			t.Errorf("%s: x-sort %s, want %s", name, got, want)
		}
	}
	baseSort := `SELECT coalesce(base -> 'attributes_schema' -> 'x-sort', 'null') FROM meta_type_origins
		WHERE kind = 'relation_types' AND meta_type_id = $1`
	if got := sortOf(baseSort, ids["ranked"]); got != `["order"]` {
		t.Errorf("reference copy of ranked: x-sort %s, want [\"order\"]", got)
	}
	if got := sortOf(baseSort, ids["text"]); got != `null` {
		t.Errorf("reference copy of text: x-sort %s, want none", got)
	}
}
