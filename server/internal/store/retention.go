package store

import (
	"context"
	"net"
	"time"

	"github.com/shinsaber/colec/internal/model"
)

// Retention (Phase 8, lot 3, decisions 6 and 7): identification traces, and
// the purge of what is kept no longer than its duration.

// RecordTrace keeps the identification trace of a content (LCEN): the account
// and its name at that moment, the content and the nature of the operation,
// the IP address. The account may just have been closed (its own deletion):
// its name is then read in closed_accounts. An account that never existed
// records nothing.
func (s *PgStore) RecordTrace(ctx context.Context, tr model.Trace) error {
	var ip *string
	if parsed := net.ParseIP(tr.IP); parsed != nil {
		v := parsed.String()
		ip = &v
	}
	_, err := s.pool.Exec(ctx, `INSERT INTO content_traces (user_id, username, operation, action, content_ref, ip)
		SELECT id, username, $2, $3, $4, $5::inet FROM (
			SELECT id, username FROM users WHERE id = $1
			UNION ALL SELECT user_id, username FROM closed_accounts WHERE user_id = $1
			LIMIT 1) account`, tr.UserID, tr.Operation, tr.Action, tr.ContentRef, ip)
	return err
}

// retentionRule deletes (or empties) what is older than its duration ($1: the oldest date kept).
type retentionRule struct {
	name  string
	keep  time.Duration
	query string
}

// retentionRules are the durations of the decision 7 (docs/phases/ouverture-publique.md § 3), one rule per kind of
// row; a row still in use (an open report, a link not yet expired) is never touched.
var retentionRules = []retentionRule{
	{"content_traces", model.RetainIdentification, `DELETE FROM content_traces WHERE created_at < $1`},
	// Décret n° 2021-1362 (lot 7): the password a year, the username and e-mail five.
	{"closed_accounts_password", model.RetainIdentification,
		`UPDATE closed_accounts SET password_hash = NULL WHERE password_hash IS NOT NULL AND closed_at < $1`},
	{"closed_accounts", model.RetainCivilIdentity, `DELETE FROM closed_accounts WHERE closed_at < $1`},
	{"reserved_usernames", model.RetainReservedName, `DELETE FROM reserved_usernames WHERE reserved_at < $1`},
	{"notifications_read", model.RetainReadNotification, `DELETE FROM notifications WHERE read_at < $1`},
	{"notifications_unread", model.RetainNotification, `DELETE FROM notifications WHERE read_at IS NULL AND created_at < $1`},
	{"invitations_expired", model.RetainExpiredInvite, `DELETE FROM invitations WHERE used_at IS NULL AND expires_at < $1`},
	{"invitations_used", model.RetainUsedInvite, `DELETE FROM invitations WHERE used_at < $1`},
	{"password_resets", model.RetainSpentLink, `DELETE FROM password_resets WHERE COALESCE(used_at, expires_at) < $1`},
	{"friend_links", model.RetainSpentLink, `DELETE FROM friend_links WHERE expires_at < $1`},
	{"share_links", model.RetainSpentLink, `DELETE FROM share_links WHERE revoked_at < $1`},
	{"reports", model.RetainClosedReport, `DELETE FROM reports WHERE status <> 'open' AND COALESCE(handled_at, created_at) < $1`},
	{"moderation_log", model.RetainModerationLog, `DELETE FROM moderation_log WHERE created_at < $1`},
	{"notices", model.RetainClosedReport, `DELETE FROM notices WHERE status <> 'open' AND decided_at < $1`},
	{"moderation_appeals", model.RetainModerationLog, `DELETE FROM moderation_appeals WHERE status <> 'open' AND decided_at < $1`},
}

// PurgeExpired applies every rule at now and returns the rows deleted by rule
// (only the rules that deleted something).
func (s *PgStore) PurgeExpired(ctx context.Context, now time.Time) (map[string]int64, error) {
	out := map[string]int64{}
	for _, r := range retentionRules {
		n, err := s.purge(ctx, r.query, now.Add(-r.keep))
		if err != nil {
			return out, err
		}
		if n > 0 {
			out[r.name] = n
		}
	}
	return out, nil
}

// purge runs one retention rule in a transaction that says it is the retention: the moderation log refuses any other
// deletion (migration 038).
func (s *PgStore) purge(ctx context.Context, query string, before time.Time) (int64, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }() // sans effet après Commit
	if _, err := tx.Exec(ctx, `SELECT set_config('colec.retention', 'on', true)`); err != nil {
		return 0, err
	}
	tag, err := tx.Exec(ctx, query, before)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), tx.Commit(ctx)
}
