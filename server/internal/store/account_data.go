package store

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
)

// Rights of a member on their data (Phase 8, lot 2): changing
// the email, exporting the account, deleting it. What becomes of each column
// that names a member is declared in testdata/personal_data.txt (guard G16).

// ChangeEmail replaces the email of an account and returns the address it
// replaced, read under the lock of the row (audit C-026: the trace keeps it);
// ErrConflict when another account uses the new one.
func (s *PgStore) ChangeEmail(ctx context.Context, id uuid.UUID, email string) (*model.User, string, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var previous string
	err = tx.QueryRow(ctx, `SELECT email FROM users WHERE id = $1 AND NOT ghost FOR UPDATE`, id).Scan(&previous)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", ErrNotFound
	}
	if err != nil {
		return nil, "", err
	}
	u, err := scanUser(tx.QueryRow(ctx, `UPDATE users SET email = $2, updated_at = now()
		WHERE id = $1 RETURNING `+userColumns, id, email))
	if err != nil {
		if isUniqueViolation(err) {
			return nil, "", ErrConflict
		}
		return nil, "", err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, "", err
	}
	return u, previous, nil
}

// accountSection is a part of the export of an account: a query whose rows
// ($1 the account) become JSON objects, less the keys in secret.
type accountSection struct {
	name, query string
	secret      []string
}

// accountSections are the parts of GET /me/export, named after their table
// (the guard compares them to testdata/personal_data.txt). Never a token nor
// a hash; never what another member keeps to themselves: the note of a lender
// or of a giver, the reservations made on the member's own wish lists before
// they are handed over (P7-4), the blocks that target the member; never who
// moderated, reviewed or handled (audit S-017: the map declares these columns
// « ni à l'auteur », and TestAccountExportHidesModerators checks the secrets).
var accountSections = []accountSection{
	{"collections", `SELECT * FROM collections WHERE user_id = $1 ORDER BY created_at, id`, nil},
	{"collection_items", `SELECT ci.* FROM collection_items ci JOIN collections c ON c.id = ci.collection_id
		WHERE c.user_id = $1 ORDER BY ci.created_at, ci.id`, nil},
	{"loans", `SELECT l.* FROM loans l JOIN collection_items ci ON ci.id = l.lot_id
		JOIN collections c ON c.id = ci.collection_id WHERE c.user_id = $1 ORDER BY l.lent_at, l.id`, nil},
	{"borrowings", `SELECT * FROM loans WHERE borrower_id = $1 ORDER BY lent_at, id`, []string{"note", "reminded_at"}},
	{"share_links", `SELECT s.* FROM share_links s JOIN collections c ON c.id = s.collection_id
		WHERE c.user_id = $1 ORDER BY s.created_at, s.id`, []string{"token_hash"}},
	{"reviews", `SELECT * FROM reviews WHERE user_id = $1 ORDER BY created_at, id`, []string{"hidden_by"}},
	{"review_reactions", `SELECT * FROM review_reactions WHERE user_id = $1 ORDER BY created_at, review_id`, nil},
	{"comments", `SELECT * FROM comments WHERE author_id = $1 ORDER BY created_at, id`, []string{"hidden_by"}},
	{"item_articles", `SELECT * FROM item_articles WHERE author_id = $1 ORDER BY created_at, id`,
		[]string{"hidden_by", "reviewed_by"}},
	{"proposals", `SELECT * FROM proposals WHERE author_id = $1 ORDER BY created_at, id`, []string{"reviewer_id"}},
	{"proposal_comments", `SELECT * FROM proposal_comments WHERE author_id = $1 ORDER BY created_at, id`, nil},
	{"reports", `SELECT * FROM reports WHERE reporter_id = $1 ORDER BY created_at, id`, []string{"handled_by"}},
	// Ni le modérateur qui a masqué ni celui qui a décidé (lot 4b) ; un profil masqué (lot 4c) : sa copie mise à l'écart.
	{"moderation_appeals", `SELECT * FROM moderation_appeals WHERE author_id = $1 ORDER BY created_at, id`, []string{"decided_by"}},
	{"hidden_profiles", `SELECT * FROM hidden_profiles WHERE user_id = $1`, []string{"hidden_by"}},
	// Images envoyées depuis le lot 5 (plafond cumulé) : le nom du fichier et sa taille.
	{"uploads", `SELECT * FROM uploads WHERE user_id = $1 ORDER BY created_at, name`, nil},
	{"recommendations", `SELECT * FROM recommendations WHERE sender_id = $1 OR recipient_id = $1
		ORDER BY created_at, id`, nil},
	{"gift_reservations", `SELECT * FROM gift_reservations WHERE giver_id = $1 ORDER BY created_at, id`, nil},
	{"received_gifts", `SELECT * FROM gift_reservations WHERE owner_id = $1 AND status IN ('given', 'received')
		ORDER BY created_at, id`, []string{"note", "notified_at", "expiry_reminded_at"}},
	{"notifications", `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at, id`, nil},
	{"user_blocks", `SELECT * FROM user_blocks WHERE blocker_id = $1 ORDER BY created_at, id`, nil},
	{"friendships", `SELECT * FROM friendships WHERE requester_id = $1 OR addressee_id = $1
		ORDER BY created_at, id`, nil},
	{"friend_links", `SELECT * FROM friend_links WHERE user_id = $1 ORDER BY created_at, id`, []string{"token_hash"}},
	{"invitations", `SELECT * FROM invitations WHERE created_by = $1 ORDER BY created_at, id`, []string{"token_hash"}},
	// Ce qui nomme le membre : quelle fiche ou relation, quelle version, d'où, quand ; pas les instantanés complets de
	// chaque écriture (contenu du catalogue, lisible dans l'historique de la fiche), qui pèseraient des dizaines de
	// mégaoctets pour un contributeur (audit Q-028).
	{"item_history", `SELECT * FROM item_history WHERE user_id = $1 ORDER BY created_at, id`, []string{"before", "after"}},
	{"relation_history", `SELECT * FROM relation_history WHERE user_id = $1 ORDER BY created_at, id`,
		[]string{"before", "after"}},
	{"content_traces", `SELECT * FROM content_traces WHERE user_id = $1 ORDER BY created_at, id`, nil},
}

// AccountSections names the parts of the export, for the guard of the tests.
func AccountSections() []string {
	names := []string{"users"}
	for _, s := range accountSections {
		names = append(names, s.name)
	}
	return names
}

// AccountWriter receives the export of an account as the store reads it (GET
// /me/export): the account, then each section by its name and its rows one at a
// time, so that neither side holds the whole export in memory (audit Q-028).
type AccountWriter interface {
	Account(account json.RawMessage) error
	Section(name string) error
	Row(row json.RawMessage) error
}

// ExportAccount gives out everything that names the account (GET /me/export):
// the account itself (an object, without its password), then one list per
// section, read in one snapshot. ErrNotFound, before anything is given out, when
// there is no such account; an error of out ends the export.
func (s *PgStore) ExportAccount(ctx context.Context, id uuid.UUID, out AccountWriter) error {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var account json.RawMessage
	err = tx.QueryRow(ctx, `SELECT to_jsonb(u) - '{password,ghost}'::text[] FROM users u WHERE id = $1 AND NOT ghost`,
		id).Scan(&account)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if err := out.Account(account); err != nil {
		return err
	}
	for _, sec := range accountSections {
		if err := out.Section(sec.name); err != nil {
			return err
		}
		if err := exportSection(ctx, tx, sec, id, out); err != nil {
			return err
		}
	}
	return nil
}

// exportSection gives out the rows of one section, less its secret keys. A
// section without secret passes an empty list, never NULL: `jsonb - NULL` is
// NULL, and fourteen sections came out as lists of null (found with audit Q-028).
func exportSection(ctx context.Context, tx pgx.Tx, sec accountSection, id uuid.UUID, out AccountWriter) error {
	rows, err := tx.Query(ctx, `SELECT to_jsonb(t) - COALESCE($2::text[], '{}') FROM (`+sec.query+`) t`, id, sec.secret)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var row json.RawMessage
		if err := rows.Scan(&row); err != nil {
			return err
		}
		if err := out.Row(row); err != nil {
			return err
		}
	}
	return rows.Err()
}

// ghostUsername is the « membre supprimé » account: outside the
// format of a username, it cannot be registered; without a usable password, it
// cannot sign in.
const ghostUsername = "~deleted"

// ensureGhost returns the « membre supprimé » account, created on first need.
// Two deletions at once: the unique index on ghost makes the second wait for
// the first, then find its account.
func ensureGhost(ctx context.Context, tx pgx.Tx) (uuid.UUID, error) {
	if _, err := tx.Exec(ctx, `INSERT INTO users (username, email, password, role, profile_visibility,
			accepts_recommendations, ghost)
		VALUES ($1::text, $1::text || '@' || gen_random_uuid() || '.invalid', '!', 'user', 'private', false, true)
		ON CONFLICT DO NOTHING`, ghostUsername); err != nil {
		return uuid.Nil, err
	}
	var id uuid.UUID
	err := tx.QueryRow(ctx, `SELECT id FROM users WHERE ghost`).Scan(&id)
	return id, err
}

// DeleteAccount deletes an account (docs/decisions.md § 11, decision 5). Its identifiers stay in
// closed_accounts (decision 6, LCEN): e-mail five years, username one (décret
// n° 2021-1362, decision 13); never its password (decision 14). Its reviews, comments, articles and
// reactions are anonymised — given to the « membre supprimé » account, still
// counted — or erased, a comment then keeping its empty place in its thread as
// when its author deletes it. Its reports stay with the moderation, under the
// same account (decision 7). Everything else goes with the account, by the
// rules of the schema (CASCADE, SET NULL). ErrNotFound: no such account;
// ErrLastAdmin: the last active admin.
func (s *PgStore) DeleteAccount(ctx context.Context, id uuid.UUID, erase, byAdmin bool) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Same lock as UpdateUser: two admins deleting each other cannot both pass the check.
	if _, err := tx.Exec(ctx, `SELECT id FROM users WHERE role = 'admin' FOR UPDATE`); err != nil {
		return err
	}
	var role string
	var disabled bool
	err = tx.QueryRow(ctx, `SELECT role, disabled_at IS NOT NULL FROM users WHERE id = $1 AND NOT ghost FOR UPDATE`,
		id).Scan(&role, &disabled)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if role == model.RoleAdmin && !disabled {
		var others int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM users WHERE role = 'admin' AND disabled_at IS NULL AND id <> $1`,
			id).Scan(&others); err != nil {
			return err
		}
		if others == 0 {
			return ErrLastAdmin
		}
	}
	ghost, err := ensureGhost(ctx, tx)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO closed_accounts (user_id, username, email, created_at,
			terms_version, terms_accepted_at, closed_by_admin)
		SELECT id, username, email, created_at, terms_version, terms_accepted_at, $2 FROM users WHERE id = $1
		ON CONFLICT (user_id) DO NOTHING`, id, byAdmin); err != nil {
		return err
	}
	// Audit S-023: nobody takes the name for a year, its former holder included (an admin frees it).
	if _, err := tx.Exec(ctx, `INSERT INTO reserved_usernames (username) SELECT lower(username) FROM users WHERE id = $1
		ON CONFLICT (username) DO UPDATE SET reserved_at = now()`, id); err != nil {
		return err
	}
	// Each step takes the account ($1) and the « membre supprimé » one ($2).
	steps := []string{
		// An open report counts once per reporter and target (reports_open_once).
		`UPDATE reports r SET reporter_id = $2 WHERE reporter_id = $1 AND (status <> 'open' OR NOT EXISTS (
			SELECT 1 FROM reports g WHERE g.reporter_id = $2 AND g.status = 'open'
				AND g.target_kind = r.target_kind AND g.target_id = r.target_id))`,
	}
	if erase {
		steps = append(steps,
			`UPDATE comments SET author_id = $2, body = '', deleted_at = COALESCE(deleted_at, now()) WHERE author_id = $1`)
	} else {
		steps = append(steps,
			`UPDATE reviews SET user_id = $2, anonymized = true WHERE user_id = $1`,
			`UPDATE comments SET author_id = $2 WHERE author_id = $1`,
			`UPDATE item_articles SET author_id = $2 WHERE author_id = $1`,
			// A reaction the account already holds on the same review is merged with it.
			`UPDATE review_reactions r SET user_id = $2 WHERE user_id = $1 AND NOT EXISTS (
				SELECT 1 FROM review_reactions g WHERE g.review_id = r.review_id AND g.kind = r.kind AND g.user_id = $2)`)
	}
	for _, q := range steps {
		if _, err := tx.Exec(ctx, q, id, ghost); err != nil {
			return err
		}
	}
	if err := withdrawGrants(ctx, tx, id); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM users WHERE id = $1`, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// Reserved usernames (audit S-023; decision of the maintainer of 2026-12-22): the username of a
// deleted account stays out of reach for model.RetainReservedName, its former holder included, whom nothing
// recognises (no address is ever verified). An admin frees it (ReleaseUsername). Compared without case, like the
// uniqueness of the accounts.

// refuseReservedName gives ErrConflict when username is reserved. Called after the INSERT into users, in its
// transaction: a deletion of the same name running at that moment has committed before the INSERT went through (the
// unique index waited for it), so this read, a later statement, sees its reservation.
func refuseReservedName(ctx context.Context, tx pgx.Tx, username string) error {
	var reserved bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM reserved_usernames WHERE username = lower($1))`,
		username).Scan(&reserved); err != nil {
		return err
	}
	if reserved {
		return ErrConflict
	}
	return nil
}

// ReleaseUsername frees a reserved username (DELETE /reserved-usernames/{username}); ErrNotFound when it is not
// reserved.
func (s *PgStore) ReleaseUsername(ctx context.Context, username string) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM reserved_usernames WHERE username = lower($1)`, username)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
