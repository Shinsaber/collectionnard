package store

import (
	"context"
	"errors"
	"fmt"
	"net"
	"strings"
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
	_, err := s.pool.Exec(ctx, `INSERT INTO content_traces (user_id, username, operation, action, content_ref, ip, previous_email)
		SELECT id, username, $2, $3, $4, $5::inet, NULLIF($6, '') FROM (
			SELECT id, username FROM users WHERE id = $1
			UNION ALL SELECT user_id, username FROM closed_accounts WHERE user_id = $1
			LIMIT 1) account`, tr.UserID, tr.Operation, tr.Action, tr.ContentRef, ip, tr.PreviousEmail)
	return err
}

// retentionRule deletes (or empties) what is older than its duration ($1: the oldest date kept). A rule that SELECTs
// a function reads the number of rows it deleted in its result.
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
	// The role of the server may not delete from the moderation log (audit S-021, migration 041): its purge runs with
	// the rights of the owner of the table, never more recent than two years.
	{"moderation_log", model.RetainModerationLog, `SELECT purge_moderation_log($1)`},
	{"notices", model.RetainClosedReport, `DELETE FROM notices WHERE status <> 'open' AND decided_at < $1`},
	{"moderation_appeals", model.RetainModerationLog, `DELETE FROM moderation_appeals WHERE status <> 'open' AND decided_at < $1`},
}

// PurgeExpired applies every rule at now and returns the rows deleted by rule
// (only the rules that deleted something).
func (s *PgStore) PurgeExpired(ctx context.Context, now time.Time) (map[string]int64, error) {
	return purgeRules(ctx, retentionRules, now, s.purge)
}

// purgeRules applies rules at now through run. A rule that fails does not hold
// back the following ones, or a lasting failure (a constraint, a lock) would
// keep every later kind of row past its duration day after day: the error
// names each failing rule and the rows purged by the others are returned
// (audit Q-029, as remindEach does for the reminders). The end of ctx (the
// server stopping) ends the run: the following rules would fail for the same
// reason.
func purgeRules(ctx context.Context, rules []retentionRule, now time.Time,
	run func(context.Context, retentionRule, time.Time) (int64, error)) (map[string]int64, error) {
	out := map[string]int64{}
	var errs []error
	for _, r := range rules {
		n, err := run(ctx, r, now.Add(-r.keep))
		if err != nil {
			if ctx.Err() != nil {
				return out, errors.Join(append(errs, err)...)
			}
			errs = append(errs, fmt.Errorf("retention rule %s: %w", r.name, err))
			continue
		}
		if n > 0 {
			out[r.name] = n
		}
	}
	return out, errors.Join(errs...)
}

// purge runs one retention rule.
func (s *PgStore) purge(ctx context.Context, r retentionRule, before time.Time) (int64, error) {
	if strings.HasPrefix(r.query, "SELECT ") {
		var n int64
		err := s.pool.QueryRow(ctx, r.query, before).Scan(&n)
		return n, err
	}
	tag, err := s.pool.Exec(ctx, r.query, before)
	return tag.RowsAffected(), err
}
