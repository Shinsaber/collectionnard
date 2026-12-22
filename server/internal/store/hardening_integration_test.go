//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Durcissement avant l'ouverture (audit 2026-11-11, Phase 8 lot 5).
func TestHardening(t *testing.T) {
	url := createDatabase(t, "colec_test_hardening", seedDBName)
	st, err := store.NewPgStore(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(st.Close)
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })
	author := member(t, st, "hd_author", model.RoleUser)
	mod := member(t, st, "hd_mod", model.RoleModerator)

	t.Run("journal de modération en ajout seul", func(t *testing.T) {
		if _, err := conn.Exec(ctx, `INSERT INTO moderation_log (action, target_kind, target_id, target_author_id, moderator_id,
			reason, excerpt, created_at) VALUES ('hide', 'review', gen_random_uuid(), $1, $2, 'Injure', 'texte', $3)`,
			author.ID, mod.ID, time.Now().AddDate(-3, 0, 0)); err != nil {
			t.Fatal(err)
		}
		for _, sql := range []string{
			`UPDATE moderation_log SET reason = 'réécrit' WHERE reason = 'Injure'`,
			`UPDATE moderation_log SET target_author_id = '` + mod.ID.String() + `' WHERE reason = 'Injure'`,
			`DELETE FROM moderation_log WHERE reason = 'Injure'`,
			`TRUNCATE moderation_log`,
		} {
			if _, err := conn.Exec(ctx, sql); err == nil || !strings.Contains(err.Error(), "append-only") {
				t.Errorf("%s: %v", sql, err)
			}
		}
		// Un compte supprimé : la clé étrangère efface son nom de l'entrée, qui reste.
		if err := st.DeleteAccount(ctx, mod.ID, true, true); err != nil {
			t.Fatal(err)
		}
		var moderator *string
		if err := conn.QueryRow(ctx, `SELECT moderator_id::text FROM moderation_log WHERE reason = 'Injure'`).Scan(&moderator); err != nil || moderator != nil {
			t.Errorf("entry after the deletion of its moderator: %v %v", moderator, err)
		}
		// La purge de RunRetention, elle, l'efface au bout de deux ans.
		if purged, err := st.PurgeExpired(ctx, time.Now()); err != nil || purged["moderation_log"] < 1 {
			t.Errorf("retention: %v %v", purged, err)
		}
	})

	t.Run("plafond des notifications", func(t *testing.T) {
		if _, err := conn.Exec(ctx, `INSERT INTO notifications (user_id, kind, payload, created_at)
			SELECT $1, 'old_' || n, '{}', now() - n * interval '1 minute' FROM generate_series(1, $2::int) n`,
			author.ID, model.MaxNotifications+3); err != nil {
			t.Fatal(err)
		}
		if err := st.CreateNotifications(ctx, []uuid.UUID{author.ID}, "newest", map[string]any{}); err != nil {
			t.Fatal(err)
		}
		var total int
		var newest, oldest bool
		if err := conn.QueryRow(ctx, `SELECT count(*), bool_or(kind = 'newest'), bool_or(kind = 'old_1') FROM notifications
			WHERE user_id = $1`, author.ID).Scan(&total, &newest, &oldest); err != nil {
			t.Fatal(err)
		}
		if total != model.MaxNotifications || !newest || !oldest {
			t.Errorf("%d notifications kept (newest %v, most recent old %v), want %d", total, newest, oldest, model.MaxNotifications)
		}
		var cut bool
		_ = conn.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM notifications WHERE user_id = $1 AND kind = $2)`,
			author.ID, "old_503").Scan(&cut)
		if cut {
			t.Error("the oldest notification is still there")
		}
	})

	t.Run("plafond cumulé des images", func(t *testing.T) {
		for _, f := range []struct {
			name string
			size int64
		}{{"a.png", 300}, {"b.png", 200}, {"a.png", 300}} {
			if fits, err := st.RecordUpload(ctx, author.ID, f.name, f.size, 1000); err != nil || !fits {
				t.Fatal(fits, err)
			}
		}
		if n, err := st.UploadUsage(ctx, author.ID); err != nil || n != 500 {
			t.Errorf("usage: %d %v", n, err)
		}
		export, err := exportAccount(st, author.ID)
		if err != nil {
			t.Fatal(err)
		}
		var uploads []struct {
			Name string `json:"name"`
			Size int64  `json:"size"`
		}
		if err := json.Unmarshal(export["uploads"], &uploads); err != nil || len(uploads) != 2 {
			t.Errorf("export: %s %v", export["uploads"], err)
		}
		if err := st.ForgetUploads(ctx, []string{"a.png"}); err != nil {
			t.Fatal(err)
		}
		if n, _ := st.UploadUsage(ctx, author.ID); n != 200 {
			t.Errorf("usage after the purge: %d", n)
		}
		if err := st.DeleteAccount(ctx, author.ID, true, false); err != nil {
			t.Fatal(err)
		}
		var left int
		if err := conn.QueryRow(ctx, `SELECT count(*) FROM uploads WHERE name = 'b.png'`).Scan(&left); err != nil || left != 0 {
			t.Errorf("uploads after the deletion of the account: %d %v", left, err)
		}
		if _, err := st.UploadUsage(ctx, author.ID); errors.Is(err, store.ErrNotFound) {
			t.Error("the usage of an unknown account is 0, not an error")
		}
	})
}
