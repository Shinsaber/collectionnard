//go:build integration

package store_test

import (
	"errors"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/shinsaber/colec/internal/dbmigrate"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Audit S-021 : le serveur se connecte avec un rôle ni superutilisateur ni propriétaire des tables (migration 041). Il
// lit et écrit les données, mais ne peut ni effacer ni réécrire le journal de modération hors de sa purge à deux ans,
// ni toucher au schéma, ni lancer un programme sur le serveur de la base.

// appRole is the role of the server (migration 041, dbmigrate.AppRole).
const appRole = "colec_app"

// asAppRole gives the URL of the same database, the session taking the role of the server from its start (a
// superuser may take any role: the tests need no password).
func asAppRole(t *testing.T, raw string) string {
	t.Helper()
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	q.Set("options", "-crole="+appRole)
	u.RawQuery = q.Encode()
	return u.String()
}

// refused tells whether err is PostgreSQL's « permission denied » (or « must be owner »): SQLSTATE 42501.
func refused(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "42501"
}

// Every table of the schema is open to the server for its rows, except what it only adds to (the moderation log) or
// never writes (the version of the migrations); nothing more (no TRUNCATE, no trigger, no table of its own).
func TestAppRoleGrants(t *testing.T) {
	conn, err := pgx.Connect(ctx, createDatabase(t, "colec_test_app_grants", seedDBName))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })

	var super, createSchema bool
	if err := conn.QueryRow(ctx, `SELECT rolsuper, has_schema_privilege($1, 'public', 'CREATE')
		FROM pg_roles WHERE rolname = $1`, appRole).Scan(&super, &createSchema); err != nil {
		t.Fatalf("role %s: %v", appRole, err)
	}
	if super || createSchema {
		t.Errorf("role %s: superuser %v, may create in public %v", appRole, super, createSchema)
	}

	only := map[string]string{"moderation_log": "SELECT,INSERT", "schema_version": "SELECT"}
	rows, err := conn.Query(ctx, `SELECT c.relname, pg_get_userbyid(c.relowner),
		concat_ws(',',
			CASE WHEN has_table_privilege($1, c.oid, 'SELECT') THEN 'SELECT' END,
			CASE WHEN has_table_privilege($1, c.oid, 'INSERT') THEN 'INSERT' END,
			CASE WHEN has_table_privilege($1, c.oid, 'UPDATE') THEN 'UPDATE' END,
			CASE WHEN has_table_privilege($1, c.oid, 'DELETE') THEN 'DELETE' END,
			CASE WHEN has_table_privilege($1, c.oid, 'TRUNCATE') THEN 'TRUNCATE' END,
			CASE WHEN has_table_privilege($1, c.oid, 'REFERENCES') THEN 'REFERENCES' END,
			CASE WHEN has_table_privilege($1, c.oid, 'TRIGGER') THEN 'TRIGGER' END)
		FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm') ORDER BY c.relname`, appRole)
	if err != nil {
		t.Fatal(err)
	}
	tables := 0
	for rows.Next() {
		var table, owner, granted string
		if err := rows.Scan(&table, &owner, &granted); err != nil {
			t.Fatal(err)
		}
		tables++
		want := "SELECT,INSERT,UPDATE,DELETE"
		if w, ok := only[table]; ok {
			want = w
			delete(only, table)
		}
		if granted != want || owner == appRole {
			t.Errorf("%s: %s may %q (owner %s), want %q", table, appRole, granted, owner, want)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if tables < 40 || len(only) > 0 {
		t.Errorf("%d tables read; exceptions not found: %v", tables, only)
	}
	var sequences int
	if err := conn.QueryRow(ctx, `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND CASE WHEN c.relkind = 'S' THEN NOT has_sequence_privilege($1, c.oid, 'USAGE') END`,
		appRole).Scan(&sequences); err != nil || sequences != 0 {
		t.Errorf("%d sequences closed to %s: %v", sequences, appRole, err)
	}
}

// The server, under its role, works: accounts, deletion, retention; what it may not do is refused by the base.
func TestAppRoleLimits(t *testing.T) {
	owner := createDatabase(t, "colec_test_app_limits", seedDBName)
	st, err := store.NewPgStore(ctx, asAppRole(t, owner))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(st.Close)
	conn, err := pgx.Connect(ctx, owner)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })
	app, err := pgx.Connect(ctx, asAppRole(t, owner))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.Close(ctx) })
	var who string
	if err := app.QueryRow(ctx, `SELECT current_user`).Scan(&who); err != nil || who != appRole {
		t.Fatalf("session as %q (%v), want %s", who, err, appRole)
	}

	author := member(t, st, "ar_author", model.RoleUser)
	mod := member(t, st, "ar_mod", model.RoleModerator)
	for reason, age := range map[string]time.Duration{"old": 3 * 365 * 24 * time.Hour, "young": 700 * 24 * time.Hour} {
		if _, err := conn.Exec(ctx, `INSERT INTO moderation_log (action, target_kind, target_id, target_author_id, moderator_id,
			reason, excerpt, created_at) VALUES ('hide', 'review', gen_random_uuid(), $1, $2, $3, 'texte', $4)`,
			author.ID, mod.ID, "ar_"+reason, time.Now().Add(-age)); err != nil {
			t.Fatal(err)
		}
	}

	t.Run("le journal de modération ne s'efface ni ne se réécrit", func(t *testing.T) {
		for _, sql := range []string{
			`DELETE FROM moderation_log WHERE reason = 'ar_young'`,
			`UPDATE moderation_log SET reason = 'réécrit' WHERE reason = 'ar_young'`,
			`TRUNCATE moderation_log`,
			`ALTER TABLE moderation_log DISABLE TRIGGER ALL`,
			// Le réglage qui annonce la purge ne donne aucun droit.
			`WITH r AS (SELECT set_config('colec.retention', 'on', false)) DELETE FROM moderation_log WHERE reason = 'ar_young'`,
		} {
			if _, err := app.Exec(ctx, sql); !refused(err) {
				t.Errorf("%s: %v, want permission denied", sql, err)
			}
		}
		// La purge passe par sa fonction, qui ne remonte jamais en deçà de deux ans, quelle que soit la date donnée.
		var purged int64
		if err := app.QueryRow(ctx, `SELECT purge_moderation_log(now() + interval '10 years')`).Scan(&purged); err != nil {
			t.Fatal(err)
		}
		var young int
		if err := conn.QueryRow(ctx, `SELECT count(*) FROM moderation_log WHERE reason = 'ar_young'`).Scan(&young); err != nil || young != 1 {
			t.Errorf("an entry of 700 days after a purge asked for any date: %d (%v), want 1", young, err)
		}
	})

	t.Run("ni schéma, ni programme, ni version des migrations", func(t *testing.T) {
		for _, sql := range []string{
			`CREATE TABLE ar_mine (id int)`,
			`ALTER TABLE users ADD COLUMN ar_extra int`,
			`DROP TABLE notifications`,
			`COPY (SELECT 1) TO PROGRAM 'true'`,
			`UPDATE schema_version SET version = version`,
			`ALTER ROLE ` + appRole + ` SUPERUSER`,
		} {
			if _, err := app.Exec(ctx, sql); !refused(err) {
				t.Errorf("%s: %v, want permission denied", sql, err)
			}
		}
	})

	t.Run("le serveur fait son travail sous ce rôle", func(t *testing.T) {
		// Purge de RunRetention : le journal au-delà de deux ans part, le reste demeure.
		if _, err := conn.Exec(ctx, `INSERT INTO moderation_log (action, target_kind, target_id, reason, created_at)
			VALUES ('hide', 'review', gen_random_uuid(), 'ar_old_again', now() - interval '3 years')`); err != nil {
			t.Fatal(err)
		}
		purged, err := st.PurgeExpired(ctx, time.Now())
		if err != nil || purged["moderation_log"] < 1 {
			t.Errorf("retention under %s: %v %v", appRole, purged, err)
		}
		// Suppression d'un compte : la clé étrangère efface son nom du journal (droits du propriétaire de la table).
		if err := st.DeleteAccount(ctx, mod.ID, true, true); err != nil {
			t.Fatalf("delete account under %s: %v", appRole, err)
		}
		var left int
		if err := conn.QueryRow(ctx, `SELECT count(*) FROM moderation_log WHERE reason LIKE 'ar_%' AND moderator_id IS NULL`).Scan(&left); err != nil || left != 1 {
			t.Errorf("entries kept without their moderator: %d (%v), want 1", left, err)
		}
		if err := st.CreateNotifications(ctx, nil, "ar_kind", map[string]any{}); err != nil {
			t.Error(err)
		}
	})
}

// `colec-server migrate` ouvre le rôle quand POSTGRES_APP_PASSWORD est posée : il se connecte avec ce mot de passe, que
// la base ne garde qu'en empreinte.
func TestEnableAppRole(t *testing.T) {
	owner := createDatabase(t, "colec_test_app_login", seedDBName)
	const password = "essai0role0du0serveur"
	if err := dbmigrate.EnableAppRole(ctx, owner, password); err != nil {
		t.Fatal(err)
	}
	conn, err := pgx.Connect(ctx, owner)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })
	var login bool
	var stored string
	if err := conn.QueryRow(ctx, `SELECT rolcanlogin, rolpassword FROM pg_authid WHERE rolname = $1`, dbmigrate.AppRole).
		Scan(&login, &stored); err != nil {
		t.Fatal(err)
	}
	if !login || !strings.HasPrefix(stored, "SCRAM-SHA-256$4096:") || strings.Contains(stored, password) {
		t.Errorf("role after EnableAppRole: login %v, password stored as %q", login, stored)
	}
	u, err := url.Parse(owner)
	if err != nil {
		t.Fatal(err)
	}
	u.User = url.UserPassword(dbmigrate.AppRole, password)
	app, err := pgx.Connect(ctx, u.String())
	if err != nil {
		t.Fatalf("login as %s: %v", dbmigrate.AppRole, err)
	}
	t.Cleanup(func() { _ = app.Close(ctx) })
	var who string
	if err := app.QueryRow(ctx, `SELECT current_user`).Scan(&who); err != nil || who != appRole {
		t.Errorf("session as %q (%v), want %s", who, err, appRole)
	}
}
