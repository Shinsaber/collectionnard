//go:build integration

package store_test

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Traces d'identification et durées de conservation (Phase 8, lot 3 : décisions 6 et 7).

func TestRecordTrace(t *testing.T) {
	url := createDatabase(t, "colec_test_traces", seedDBName)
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
	u := member(t, st, "trace", model.RoleUser)
	gone := member(t, st, "partie", model.RoleUser)
	if err := st.DeleteAccount(ctx, gone.ID, true, false); err != nil {
		t.Fatal(err)
	}

	for _, tr := range []model.Trace{
		{UserID: u.ID, Operation: model.TraceReview, Action: model.TraceCreate, ContentRef: "r1", IP: "192.0.2.7"},
		{UserID: u.ID, Operation: model.TraceImage, Action: model.TraceCreate, ContentRef: "abc.jpg", IP: "pas une adresse"},
		{UserID: uuid.New(), Operation: model.TraceComment, Action: model.TraceUpdate, ContentRef: "c1", IP: "192.0.2.8"},
		// Lot 7 : la suppression de son propre compte se trace après coup, sous le nom gardé par closed_accounts.
		{UserID: gone.ID, Operation: model.TraceAccount, Action: model.TraceDelete, ContentRef: gone.ID.String(), IP: "192.0.2.9"},
		// Audit C-026 : la trace d'un changement d'adresse garde l'adresse remplacée.
		{UserID: u.ID, Operation: model.TraceEmail, Action: model.TraceUpdate, ContentRef: u.ID.String(), IP: "192.0.2.7",
			PreviousEmail: "ancienne@example.org"},
	} {
		if err := st.RecordTrace(ctx, tr); err != nil {
			t.Fatal(err)
		}
	}
	rows, err := conn.Query(ctx, `SELECT username, operation, action, content_ref, COALESCE(host(ip), ''),
		COALESCE(previous_email, '-') FROM content_traces ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	got, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) ([6]string, error) {
		var v [6]string
		return v, r.Scan(&v[0], &v[1], &v[2], &v[3], &v[4], &v[5])
	})
	if err != nil {
		t.Fatal(err)
	}
	// Le nom du moment, l'adresse quand elle en est une ; rien pour un compte qui n'a jamais existé ; l'adresse
	// remplacée, NULL pour toute autre trace.
	want := [][6]string{
		{u.Username, "review", "create", "r1", "192.0.2.7", "-"},
		{u.Username, "image", "create", "abc.jpg", "", "-"},
		{gone.Username, "account", "delete", gone.ID.String(), "192.0.2.9", "-"},
		{u.Username, "email", "update", u.ID.String(), "192.0.2.7", "ancienne@example.org"},
	}
	if !slices.Equal(got, want) {
		t.Errorf("traces: %v, want %v", got, want)
	}
}

// Décision 14, revue le 2026-12-27 : l'empreinte du mot de passe part avec le compte, rien ne la garde.
func TestDeleteAccountKeepsNoPassword(t *testing.T) {
	url := createDatabase(t, "colec_test_closed_password", seedDBName)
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
	gone := member(t, st, "sansmotdepasse", model.RoleUser)
	const hash = "$2a$10$empreinte.reconnaissable"
	if _, err := conn.Exec(ctx, `UPDATE users SET password = $2 WHERE id = $1`, gone.ID, hash); err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteAccount(ctx, gone.ID, false, false); err != nil {
		t.Fatal(err)
	}
	var row string
	if err := conn.QueryRow(ctx, `SELECT to_jsonb(c)::text FROM closed_accounts c WHERE user_id = $1`, gone.ID).Scan(&row); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(row, hash) {
		t.Errorf("the closed account keeps the hash of the password: %s", row)
	}
	if !strings.Contains(row, gone.Username) || !strings.Contains(row, gone.Email) {
		t.Errorf("the closed account must keep the username and the e-mail: %s", row)
	}
}

// Each rule deletes what is older than its duration and keeps the rest, rows
// still in use included (an open report, a link not yet expired).
func TestPurgeExpired(t *testing.T) {
	url := createDatabase(t, "colec_test_retention", seedDBName)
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
	now := time.Date(2027, 6, 1, 12, 0, 0, 0, time.UTC)
	ago := func(days int) time.Time { return now.AddDate(0, 0, -days) }
	u := member(t, st, "retention", model.RoleUser)
	col, err := st.CreateCollection(ctx, u.ID, model.CollectionCreate{Name: "Gardée", CollectionTypeID: ownershipType})
	if err != nil {
		t.Fatal(err)
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := conn.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	// For each kind of row: one past its duration ("old"), one within it ("kept").
	for i, age := range map[string]int{"old": 400, "kept": 300} {
		tag := i
		exec(`INSERT INTO content_traces (user_id, username, operation, content_ref, created_at) VALUES ($1, 'x', 'review', $2, $3)`, u.ID, tag, ago(age))
		exec(`INSERT INTO notifications (user_id, kind, payload, created_at) VALUES ($1, $2, '{}', $3)`, u.ID, "unread_"+tag, ago(age))
		exec(`INSERT INTO invitations (token_hash, expires_at, used_at, created_by) VALUES ($1, $2, $2, $3)`, "used_"+tag, ago(age), u.ID)
		exec(`INSERT INTO reports (target_kind, target_id, reporter_id, reason, details, status, handled_at, created_at)
			VALUES ('review', gen_random_uuid(), $1, 'spam', $2, 'dismissed', $3, $3)`, u.ID, "closed_"+tag, ago(age))
	}
	// Décret n° 2021-1362 (décision 13, revue le 2026-12-27) : le nom d'utilisateur d'un compte fermé part au bout d'un
	// an (art. 3), la ligne et son adresse au bout de cinq (art. 2).
	for tag, age := range map[string]int{"old": 1900, "kept": 1800} {
		exec(`INSERT INTO closed_accounts (user_id, username, email, created_at, closed_at) VALUES (gen_random_uuid(), NULL, $1, $2, $2)`, tag, ago(age))
	}
	for tag, age := range map[string]int{"name_old": 400, "name_kept": 300} {
		exec(`INSERT INTO closed_accounts (user_id, username, email, created_at, closed_at) VALUES (gen_random_uuid(), $1, $1, $2, $2)`, tag, ago(age))
	}
	// Un an se compte en 366 jours (lot 7) : une trace d'un an moins un jour bissextile n'est pas encore échue.
	exec(`INSERT INTO content_traces (user_id, username, operation, content_ref, created_at) VALUES ($1, 'x', 'review', 'leap', $2)`,
		u.ID, now.Add(-365*24*time.Hour-12*time.Hour))
	for tag, age := range map[string]int{"old": 200, "kept": 150} {
		exec(`INSERT INTO notifications (user_id, kind, payload, created_at, read_at) VALUES ($1, $2, '{}', $3, $3)`, u.ID, "read_"+tag, ago(age))
	}
	for tag, age := range map[string]int{"old": 100, "kept": 80} {
		exec(`INSERT INTO invitations (token_hash, expires_at) VALUES ($1, $2)`, "expired_"+tag, ago(age))
	}
	for tag, age := range map[string]int{"old": 31, "kept": 29} {
		exec(`INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`, u.ID, "reset_"+tag, ago(age))
		exec(`INSERT INTO friend_links (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`, u.ID, "friend_"+tag, ago(age))
		exec(`INSERT INTO share_links (collection_id, token_hash, revoked_at) VALUES ($1, $2, $3)`, col.ID, "share_"+tag, ago(age))
	}
	for tag, age := range map[string]int{"old": 400, "kept": 300} {
		exec(`INSERT INTO notices (token_hash, url, category, explanation, status, decision, decided_at, created_at)
			VALUES ($1, 'https://example.org', 'other', 'x', 'dismissed', 'x', $2, $2)`, "notice_"+tag, ago(age))
	}
	exec(`INSERT INTO notices (token_hash, url, category, explanation, created_at) VALUES ('notice_open', 'https://example.org', 'other', 'x', $1)`, ago(900))
	// Le journal de modération ne se purge jamais en deçà de deux ans de la date réelle (audit S-021) :
	// l'entrée échue l'est aussi bien de la date du test que d'aujourd'hui.
	for tag, age := range map[string]int{"old": 1200, "kept": 700} {
		exec(`INSERT INTO moderation_log (action, target_kind, target_id, reason, created_at) VALUES ('hide', 'review', gen_random_uuid(), $1, $2)`, tag, ago(age))
		exec(`INSERT INTO moderation_appeals (target_kind, target_id, author_id, message, status, decision, decided_at, created_at)
			VALUES ('review', gen_random_uuid(), $1, $2, 'upheld', 'x', $3, $3)`, u.ID, "appeal_"+tag, ago(age))
	}
	// Still in use, whatever their age: an open report, a link that has not expired, an unused reset link not expired.
	exec(`INSERT INTO reports (target_kind, target_id, reporter_id, reason, details, status, created_at)
		VALUES ('review', gen_random_uuid(), $1, 'spam', 'open_old', 'open', $2)`, u.ID, ago(900))
	exec(`INSERT INTO friend_links (user_id, token_hash, expires_at, created_at) VALUES ($1, 'friend_live', $2, $3)`, u.ID, now.AddDate(0, 0, 5), ago(900))
	exec(`INSERT INTO share_links (collection_id, token_hash, created_at) VALUES ($1, 'share_live', $2)`, col.ID, ago(900))
	exec(`INSERT INTO moderation_appeals (target_kind, target_id, author_id, message, created_at)
		VALUES ('review', gen_random_uuid(), $1, 'appeal_open', $2)`, u.ID, ago(900))

	purged, err := st.PurgeExpired(ctx, now)
	if err != nil {
		t.Fatal(err)
	}
	for _, rule := range []string{"content_traces", "closed_accounts_username", "closed_accounts", "notifications_read", "notifications_unread",
		"invitations_expired", "invitations_used", "password_resets", "friend_links", "share_links", "reports", "moderation_log", "notices", "moderation_appeals"} {
		if purged[rule] != 1 {
			t.Errorf("%s: %d rows deleted, want 1 (%v)", rule, purged[rule], purged)
		}
	}
	left := func(sql string) int {
		t.Helper()
		var n int
		if err := conn.QueryRow(ctx, sql).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	for sql, want := range map[string]int{
		`SELECT count(*) FROM content_traces WHERE content_ref IN ('kept', 'leap')`:               2,
		`SELECT count(*) FROM closed_accounts`:                                                    3,
		`SELECT count(*) FROM closed_accounts WHERE email IN ('kept', 'name_old')`:                2,
		`SELECT count(*) FROM closed_accounts WHERE username = 'name_kept'`:                       1,
		`SELECT count(*) FROM closed_accounts WHERE username IS NOT NULL`:                         1,
		`SELECT count(*) FROM notifications WHERE kind IN ('read_kept', 'unread_kept')`:           2,
		`SELECT count(*) FROM invitations WHERE token_hash IN ('used_kept', 'expired_kept')`:      2,
		`SELECT count(*) FROM password_resets WHERE token_hash = 'reset_kept'`:                    1,
		`SELECT count(*) FROM friend_links WHERE token_hash IN ('friend_kept', 'friend_live')`:    2,
		`SELECT count(*) FROM share_links WHERE token_hash IN ('share_kept', 'share_live')`:       2,
		`SELECT count(*) FROM reports WHERE details IN ('closed_kept', 'open_old')`:               2,
		`SELECT count(*) FROM moderation_log WHERE reason = 'kept'`:                               1,
		`SELECT count(*) FROM notices WHERE token_hash IN ('notice_kept', 'notice_open')`:         2,
		`SELECT count(*) FROM moderation_appeals WHERE message IN ('appeal_kept', 'appeal_open')`: 2,
		`SELECT count(*) FROM notifications WHERE kind IN ('read_old', 'unread_old')`:             0,
	} {
		if got := left(sql); got != want {
			t.Errorf("%s: %d, want %d", sql, got, want)
		}
	}
	// A second pass finds nothing left to delete.
	if again, err := st.PurgeExpired(ctx, now); err != nil || len(again) != 0 {
		t.Errorf("second pass: %v %v", again, err)
	}
}
