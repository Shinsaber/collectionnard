package store

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
)

// maxExcerpt bounds the copy of a content kept by the journal.
const maxExcerpt = 2000

// GetReview returns a review by id, whatever its visibility or state, with its
// author: for the moderation and the reactions, never sent as is to a reader.
func (s *PgStore) GetReview(ctx context.Context, id uuid.UUID) (*model.Review, error) {
	r, err := scanReview(s.pool.QueryRow(ctx,
		`SELECT `+reviewColumns+` FROM reviews r JOIN users u ON u.id = r.user_id`+reviewContextJoin+`WHERE r.id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return r, err
}

// CreateReport records a report; a second open report of the same reporter on
// the same target is ErrConflict.
func (s *PgStore) CreateReport(ctx context.Context, reporterID uuid.UUID, in model.ReportCreate) (*model.Report, error) {
	var rep model.Report
	err := s.pool.QueryRow(ctx,
		`INSERT INTO reports (target_kind, target_id, reporter_id, reason, details) VALUES ($1, $2, $3, $4, $5)
		 RETURNING id, target_kind, target_id, reason, details, status, reporter_id, created_at`,
		in.TargetKind, in.TargetID, reporterID, in.Reason, in.Details,
	).Scan(&rep.ID, &rep.TargetKind, &rep.TargetID, &rep.Reason, &rep.Details, &rep.Status, &rep.ReporterID, &rep.CreatedAt)
	if isUniqueViolation(err) {
		return nil, ErrConflict
	}
	return &rep, err
}

// CountModerationQueue counts the targets with an open report.
func (s *PgStore) CountModerationQueue(ctx context.Context) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx,
		`SELECT count(DISTINCT (target_kind, target_id)) FROM reports WHERE status = 'open'`).Scan(&n)
	return n, err
}

// ListModerationQueue lists the targets with an open report, oldest first. A
// page is loaded in a bounded number of queries, whatever its size (audit
// Q-015): see fillModerationItems.
func (s *PgStore) ListModerationQueue(ctx context.Context, pg model.Pagination) ([]model.ModerationItem, int, error) {
	total, err := s.CountModerationQueue(ctx)
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.pool.Query(ctx,
		`SELECT target_kind, target_id FROM reports WHERE status = 'open'
		 GROUP BY target_kind, target_id ORDER BY bool_or(reason = 'illegal') DESC, min(created_at) LIMIT $1 OFFSET $2`, pg.PerPage, pg.Offset())
	if err != nil {
		return nil, 0, err
	}
	var out []model.ModerationItem
	for rows.Next() {
		var it model.ModerationItem
		if err := rows.Scan(&it.TargetKind, &it.TargetID); err != nil {
			rows.Close()
			return nil, 0, err
		}
		out = append(out, it)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	if err := s.fillModerationItems(ctx, out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

// fillModerationItems gives each target of a page what the moderator needs:
// the content (a comment brings the review or the article of its thread), the
// review type, the item, the open reports and the record of the author. Each
// kind is read for the whole page in one query (= ANY($1)), at most eight in
// all. A content gone since its report (or never known) leaves its entry with
// its reports only: no author, no record.
func (s *PgStore) fillModerationItems(ctx context.Context, out []model.ModerationItem) error {
	if len(out) == 0 {
		return nil
	}
	var reviewIDs, commentIDs, articleIDs, profileIDs []uuid.UUID
	for _, it := range out {
		switch it.TargetKind {
		case model.ReportTargetProfile:
			profileIDs = append(profileIDs, it.TargetID)
		case model.ReportTargetReview:
			reviewIDs = append(reviewIDs, it.TargetID)
		case model.ReportTargetComment:
			commentIDs = append(commentIDs, it.TargetID)
		case model.ReportTargetArticle:
			articleIDs = append(articleIDs, it.TargetID)
		}
	}
	comments, err := byID(ctx, s, `SELECT `+commentColumns+` FROM comments c JOIN users u ON u.id = c.author_id
		WHERE c.id = ANY($1)`, commentIDs, scanComment, func(c *model.Comment) uuid.UUID { return c.ID })
	if err != nil {
		return err
	}
	for _, c := range comments {
		if c.TargetKind == model.CommentTargetArticle {
			articleIDs = append(articleIDs, c.TargetID)
		} else {
			reviewIDs = append(reviewIDs, c.TargetID)
		}
	}
	articles, err := byID(ctx, s, `SELECT `+articleColumns+` FROM item_articles a JOIN users u ON u.id = a.author_id
		WHERE a.id = ANY($1)`, articleIDs, func(row pgx.Row) (*model.Article, error) { return scanArticle(row) },
		func(a *model.Article) uuid.UUID { return a.ID })
	if err != nil {
		return err
	}
	reviews, err := byID(ctx, s, `SELECT `+reviewColumns+` FROM reviews r JOIN users u ON u.id = r.user_id`+reviewContextJoin+
		`WHERE r.id = ANY($1)`, reviewIDs, scanReview, func(r *model.Review) uuid.UUID { return r.ID })
	if err != nil {
		return err
	}
	var itemIDs, reviewTypeIDs []uuid.UUID
	for _, a := range articles {
		itemIDs = append(itemIDs, a.ItemID)
	}
	for _, r := range reviews {
		itemIDs = append(itemIDs, r.ItemID)
		if r.ReviewTypeID != nil {
			reviewTypeIDs = append(reviewTypeIDs, *r.ReviewTypeID)
		}
	}
	reviewTypes, err := byID(ctx, s, `SELECT `+reviewTypeColumns+` FROM review_types t WHERE t.id = ANY($1)`,
		reviewTypeIDs, scanReviewType, func(t *model.ReviewType) uuid.UUID { return t.ID })
	if err != nil {
		return err
	}
	items, err := s.itemsByID(ctx, itemIDs)
	if err != nil {
		return err
	}
	// Reported profiles (lot 4c): their public part as their readers see it.
	profiles, err := byID(ctx, s, `SELECT id, username, display_name, bio, avatar, profile_visibility, created_at
		FROM users WHERE id = ANY($1) AND NOT ghost`, profileIDs, func(row pgx.Row) (*reportedProfile, error) {
		var p reportedProfile
		err := row.Scan(&p.id, &p.Username, &p.DisplayName, &p.Bio, &p.Avatar, &p.ProfileVisibility, &p.CreatedAt)
		return &p, err
	}, func(p *reportedProfile) uuid.UUID { return p.id })
	if err != nil {
		return err
	}

	var authorIDs []uuid.UUID
	for i := range out {
		it := &out[i]
		reviewID := uuid.Nil
		switch it.TargetKind {
		case model.ReportTargetProfile:
			if p := copyOf(profiles, it.TargetID); p != nil {
				it.Profile, it.AuthorID = &p.PublicProfile, it.TargetID
			}
		case model.ReportTargetReview:
			reviewID = it.TargetID
		case model.ReportTargetArticle:
			if a := copyOf(articles, it.TargetID); a != nil {
				it.Article, it.AuthorID, it.Item = a, a.AuthorID, copyOf(items, a.ItemID)
			}
		case model.ReportTargetComment:
			if c := copyOf(comments, it.TargetID); c != nil {
				it.Comment, it.AuthorID = c, c.AuthorID
				if c.TargetKind != model.CommentTargetArticle {
					reviewID = c.TargetID
				} else if a := copyOf(articles, c.TargetID); a != nil {
					it.Article, it.Item = a, copyOf(items, a.ItemID)
				}
			}
		}
		if r := copyOf(reviews, reviewID); r != nil { // absent: none, or deleted by its author since the report
			it.Review = r
			if it.TargetKind == model.ReportTargetReview {
				it.AuthorID = r.UserID
			}
			if r.ReviewTypeID != nil {
				it.ReviewType = copyOf(reviewTypes, *r.ReviewTypeID)
			}
			it.Item = copyOf(items, r.ItemID)
		}
		if it.AuthorID != uuid.Nil {
			authorIDs = append(authorIDs, it.AuthorID)
		}
	}

	reports, err := s.openReports(ctx, out)
	if err != nil {
		return err
	}
	recaps, err := s.moderationRecaps(ctx, authorIDs)
	if err != nil {
		return err
	}
	for i := range out {
		it := &out[i]
		it.Reports = reports[moderationKey{it.TargetKind, it.TargetID}]
		if it.Reports == nil {
			it.Reports = []model.Report{}
		}
		if it.AuthorID != uuid.Nil {
			it.AuthorRecap = recaps[it.AuthorID]
		}
	}
	return nil
}

// byID reads the rows query returns for ids (its parameter $1) into a map by
// key; no id, no query.
func byID[T any](ctx context.Context, s *PgStore, query string, ids []uuid.UUID,
	scan func(pgx.Row) (*T, error), key func(*T) uuid.UUID) (map[uuid.UUID]*T, error) {
	out := map[uuid.UUID]*T{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, query, distinct(ids))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		v, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out[key(v)] = v
	}
	return out, rows.Err()
}

// copyOf returns a copy of the value of id in m, nil when absent: each entry of
// the queue has its own, as when they were read one at a time.
func copyOf[T any](m map[uuid.UUID]*T, id uuid.UUID) *T {
	if v, ok := m[id]; ok {
		return new(*v)
	}
	return nil
}

// distinct returns ids without repetition, in their first order.
func distinct(ids []uuid.UUID) []uuid.UUID {
	seen := make(map[uuid.UUID]bool, len(ids))
	out := make([]uuid.UUID, 0, len(ids))
	for _, id := range ids {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

// itemsByID reads items as GetItem does, with their type and their tags, in
// two queries.
func (s *PgStore) itemsByID(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]*model.Item, error) {
	items, err := byID(ctx, s,
		`SELECT i.id, i.item_type_id, i.attributes, i.created_at, i.updated_at,
		        it.id, it.name, it.description, it.attributes_schema, it.display_order, it.created_at, it.updated_at
		 FROM items i JOIN item_types it ON it.id = i.item_type_id WHERE i.id = ANY($1)`, ids,
		func(row pgx.Row) (*model.Item, error) {
			var item model.Item
			var it model.ItemType
			if err := row.Scan(&item.ID, &item.ItemTypeID, &item.Attributes, &item.CreatedAt, &item.UpdatedAt,
				&it.ID, &it.Name, &it.Description, &it.AttributesSchema, &it.DisplayOrder, &it.CreatedAt, &it.UpdatedAt); err != nil {
				return nil, err
			}
			item.ItemType = &it
			return &item, nil
		}, func(i *model.Item) uuid.UUID { return i.ID })
	if err != nil {
		return nil, err
	}
	found := make([]uuid.UUID, 0, len(items))
	for id := range items {
		found = append(found, id)
	}
	tags, err := s.getItemsTags(ctx, found)
	if err != nil {
		return nil, err
	}
	for id, item := range items {
		item.Tags = tags[id]
	}
	return items, nil
}

// moderationKey names a moderated target.
type moderationKey struct {
	kind string
	id   uuid.UUID
}

// openReports returns the open reports of the targets of a page, by target:
// for each, the latest 100 first, as listReports gives them for one.
func (s *PgStore) openReports(ctx context.Context, targets []model.ModerationItem) (map[moderationKey][]model.Report, error) {
	kinds, ids := make([]string, len(targets)), make([]uuid.UUID, len(targets))
	for i, it := range targets {
		kinds[i], ids[i] = it.TargetKind, it.TargetID
	}
	list, err := collectReports(s.pool.Query(ctx,
		`SELECT r.* FROM unnest($1::text[], $2::uuid[]) AS t(kind, id)
		 CROSS JOIN LATERAL (SELECT `+reportColumns+` FROM reports p JOIN users u ON u.id = p.reporter_id
			WHERE p.target_kind = t.kind AND p.target_id = t.id AND p.status = 'open'
			ORDER BY p.created_at DESC LIMIT 100) r
		 ORDER BY r.created_at DESC`, kinds, ids))
	if err != nil {
		return nil, err
	}
	out := map[moderationKey][]model.Report{}
	for _, rep := range list {
		k := moderationKey{rep.TargetKind, rep.TargetID}
		out[k] = append(out[k], rep)
	}
	return out, nil
}

// reportColumns: a report with its reporter, and how many of the reporter's
// reports were dismissed in the last 90 days.
const reportColumns = `p.id, p.target_kind, p.target_id, p.reason, p.details, p.status, p.reporter_id, p.created_at,
	u.username, u.display_name, u.avatar,
	(SELECT count(*) FROM reports d WHERE d.reporter_id = p.reporter_id AND d.status = 'dismissed'
		AND d.handled_at > now() - interval '90 days')`

func collectReports(rows pgx.Rows, err error) ([]model.Report, error) {
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.Report{}
	for rows.Next() {
		var rep model.Report
		var a model.ReviewAuthor
		if err := rows.Scan(&rep.ID, &rep.TargetKind, &rep.TargetID, &rep.Reason, &rep.Details, &rep.Status,
			&rep.ReporterID, &rep.CreatedAt, &a.Username, &a.DisplayName, &a.Avatar, &rep.ReporterDismissed); err != nil {
			return nil, err
		}
		rep.Reporter = &a
		out = append(out, rep)
	}
	return out, rows.Err()
}

func (s *PgStore) listReports(ctx context.Context, where string, args ...any) ([]model.Report, error) {
	return collectReports(s.pool.Query(ctx,
		`SELECT `+reportColumns+` FROM reports p JOIN users u ON u.id = p.reporter_id `+where+` ORDER BY p.created_at DESC LIMIT 100`, args...))
}

// recapCounts: the counts of a ModerationRecap for the member whose id is the
// SQL expression id: reviews hidden by the moderation, and reports a moderator
// dismissed. A report closed with its target (no handler, migration 029) is
// not a decision against the reporter.
func recapCounts(id string) string {
	return `(SELECT count(*) FROM moderation_log WHERE target_author_id = ` + id + ` AND action = 'hide'
			AND created_at > now() - interval '90 days'),
		(SELECT count(*) FROM moderation_log WHERE target_author_id = ` + id + ` AND action = 'hide'),
		(SELECT count(*) FROM reports WHERE reporter_id = ` + id + ` AND status = 'dismissed' AND handled_by IS NOT NULL
			AND handled_at > now() - interval '90 days')`
}

// ModerationRecap counts the reviews of a member hidden by the moderation, and
// their reports a moderator dismissed (recapCounts).
func (s *PgStore) ModerationRecap(ctx context.Context, userID uuid.UUID) (*model.ModerationRecap, error) {
	var r model.ModerationRecap
	err := s.pool.QueryRow(ctx, `SELECT `+recapCounts("$1"), userID).Scan(&r.Hidden90d, &r.HiddenTotal, &r.Dismissed90d)
	return &r, err
}

// moderationRecaps returns the ModerationRecap of each member, in one query;
// no member, no query.
func (s *PgStore) moderationRecaps(ctx context.Context, userIDs []uuid.UUID) (map[uuid.UUID]model.ModerationRecap, error) {
	out := map[uuid.UUID]model.ModerationRecap{}
	if len(userIDs) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, `SELECT m.id, `+recapCounts("m.id")+` FROM unnest($1::uuid[]) AS m(id)`, distinct(userIDs))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		var r model.ModerationRecap
		if err := rows.Scan(&id, &r.Hidden90d, &r.HiddenTotal, &r.Dismissed90d); err != nil {
			return nil, err
		}
		out[id] = r
	}
	return out, rows.Err()
}

// excerptOf copies a content for the journal, bounded.
func excerptOf(text string) string {
	if utf8.RuneCountInString(text) > maxExcerpt {
		text = string([]rune(text)[:maxExcerpt]) + "…"
	}
	return text
}

// moderationTables: the table of each moderated kind (its name is part of the SQL); a profile is set aside in
// hidden_profiles (Phase 8, lot 4c).
var moderationTables = map[string]string{
	model.ReportTargetReview:  "reviews",
	model.ReportTargetComment: "comments",
	model.ReportTargetArticle: "item_articles",
	model.ReportTargetProfile: "hidden_profiles",
}

// hiddenNow is the SQL test that the content of kind whose id is idExpr is hidden now.
func hiddenNow(kind, idExpr string) string {
	if kind == model.ReportTargetProfile {
		return `EXISTS (SELECT 1 FROM hidden_profiles t WHERE t.user_id = ` + idExpr + `)`
	}
	return `EXISTS (SELECT 1 FROM ` + moderationTables[kind] + ` t WHERE t.id = ` + idExpr + ` AND t.hidden_at IS NOT NULL)`
}

// A profile is hidden by setting aside its public fields (lot 4c): moved to hidden_profiles, emptied in users;
// restored, they come back. Its holder's edits meanwhile go to the copy set aside (UpdateProfile).
const (
	hideProfileSQL = `WITH moved AS (
			INSERT INTO hidden_profiles (user_id, display_name, bio, avatar, hidden_by, hidden_reason)
			SELECT id, display_name, bio, avatar, $2, $3 FROM users WHERE id = $1
			ON CONFLICT (user_id) DO NOTHING RETURNING user_id)
		UPDATE users SET display_name = NULL, bio = NULL, avatar = NULL, updated_at = now()
		WHERE id IN (SELECT user_id FROM moved)`
	restoreProfileSQL = `WITH back AS (
			DELETE FROM hidden_profiles WHERE user_id = $1 RETURNING user_id, display_name, bio, avatar)
		UPDATE users u SET display_name = b.display_name, bio = b.bio, avatar = b.avatar, updated_at = now()
		FROM back b WHERE u.id = b.user_id`
)

// moderationTarget returns the author, the item and the copy of a moderated content.
func (s *PgStore) moderationTarget(ctx context.Context, kind string, id uuid.UUID) (author, item uuid.UUID, excerpt string, err error) {
	switch kind {
	case model.ReportTargetReview:
		r, err := s.GetReview(ctx, id)
		if err != nil {
			return uuid.Nil, uuid.Nil, "", err
		}
		return r.UserID, r.ItemID, excerptOf(r.Body), nil
	case model.ReportTargetComment:
		c, err := s.GetComment(ctx, id)
		if err != nil {
			return uuid.Nil, uuid.Nil, "", err
		}
		switch c.TargetKind {
		case model.CommentTargetReview:
			if r, err := s.GetReview(ctx, c.TargetID); err == nil {
				item = r.ItemID
			}
		case model.CommentTargetArticle:
			if a, err := s.GetArticle(ctx, c.TargetID); err == nil {
				item = a.ItemID
			}
		}
		return c.AuthorID, item, excerptOf(c.Body), nil
	case model.ReportTargetArticle:
		a, err := s.GetArticle(ctx, id)
		if err != nil {
			return uuid.Nil, uuid.Nil, "", err
		}
		return a.AuthorID, a.ItemID, excerptOf(a.Title + "\n" + a.URL + "\n" + a.Message), nil
	case model.ReportTargetProfile:
		// Its author is the account; the copy, its public fields, set aside or not.
		fields := make([]*string, 3)
		err := s.pool.QueryRow(ctx, `SELECT COALESCE(u.display_name, h.display_name), COALESCE(u.bio, h.bio),
				COALESCE(u.avatar, h.avatar)
			FROM users u LEFT JOIN hidden_profiles h ON h.user_id = u.id WHERE u.id = $1 AND NOT u.ghost`, id).
			Scan(&fields[0], &fields[1], &fields[2])
		if errors.Is(err, pgx.ErrNoRows) {
			return uuid.Nil, uuid.Nil, "", ErrNotFound
		}
		if err != nil {
			return uuid.Nil, uuid.Nil, "", err
		}
		var parts []string
		for _, f := range fields {
			if f != nil && *f != "" {
				parts = append(parts, *f)
			}
		}
		return id, uuid.Nil, excerptOf(strings.Join(parts, "\n")), nil
	}
	return uuid.Nil, uuid.Nil, "", ErrNotFound
}

// Moderate hides or restores a review or a comment, or dismisses its open
// reports, in one transaction with its journal entry. A hide or a dismiss closes
// the open reports, a restore the open appeal; an action that does not apply
// (hide a hidden content…) is ErrConflict.
func (s *PgStore) Moderate(ctx context.Context, kind string, targetID, moderatorID uuid.UUID, action, reason, ground string) (*model.ModerationResult, error) {
	step, err := s.moderationStepOf(ctx, kind, targetID)
	if err != nil {
		return nil, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }() // sans effet après Commit
	if err := step.apply(ctx, tx, moderatorID, action, reason, ground); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &model.ModerationResult{AuthorID: step.author, ItemID: step.item}, nil
}

// moderationStep is a moderated content, read before the transaction that acts on it.
type moderationStep struct {
	kind, table  string
	id           uuid.UUID
	author, item uuid.UUID
	excerpt      string
}

func (s *PgStore) moderationStepOf(ctx context.Context, kind string, id uuid.UUID) (*moderationStep, error) {
	table, ok := moderationTables[kind]
	if !ok {
		return nil, ErrNotFound
	}
	author, item, excerpt, err := s.moderationTarget(ctx, kind, id)
	if err != nil {
		return nil, err
	}
	return &moderationStep{kind: kind, table: table, id: id, author: author, item: item, excerpt: excerpt}, nil
}

// apply runs one moderation action and its journal entry in tx (Moderate, DecideAppeal).
func (m *moderationStep) apply(ctx context.Context, tx pgx.Tx, moderatorID uuid.UUID, action, reason, ground string) error {
	var sql, status string
	var args []any
	profile := m.kind == model.ReportTargetProfile
	switch action {
	case model.ModerationHide:
		sql, status = `UPDATE `+m.table+` SET hidden_at = now(), hidden_by = $2, hidden_reason = $3
			WHERE id = $1 AND hidden_at IS NULL`, model.ReportActioned
		if profile {
			sql = hideProfileSQL
		}
		args = []any{m.id, moderatorID, reason}
	case model.ModerationRestore:
		sql = `UPDATE ` + m.table + ` SET hidden_at = NULL, hidden_by = NULL, hidden_reason = NULL
			WHERE id = $1 AND hidden_at IS NOT NULL`
		if profile {
			sql = restoreProfileSQL
		}
		args = []any{m.id}
	case model.ModerationDismiss:
		status = model.ReportDismissed
	default:
		return ErrConflict
	}
	if sql != "" {
		ct, err := tx.Exec(ctx, sql, args...)
		if err != nil {
			return err
		}
		if ct.RowsAffected() == 0 {
			return ErrConflict
		}
	}
	if status != "" {
		ct, err := tx.Exec(ctx,
			`UPDATE reports SET status = $3, handled_by = $2, handled_at = now()
			 WHERE target_kind = $4 AND target_id = $1 AND status = 'open'`, m.id, moderatorID, status, m.kind)
		if err != nil {
			return err
		}
		if action == model.ModerationDismiss && ct.RowsAffected() == 0 {
			return ErrConflict
		}
	}
	if action == model.ModerationRestore {
		// Restored without an appeal decision (Phase 8, lot 4b): the open appeal has its answer.
		if _, err := tx.Exec(ctx,
			`UPDATE moderation_appeals SET status = 'overturned', decision = NULLIF($3, ''), decided_by = $4, decided_at = now()
			 WHERE target_kind = $1 AND target_id = $2 AND status = 'open'`, m.kind, m.id, reason, moderatorID); err != nil {
			return err
		}
	}
	_, err := tx.Exec(ctx,
		`INSERT INTO moderation_log (action, target_kind, target_id, target_author_id, moderator_id, reason, excerpt, ground)
		 VALUES ($1, $7, $2, $3, $4, $5, $6, NULLIF($8, ''))`,
		action, m.id, m.author, moderatorID, reason, m.excerpt, m.kind, ground)
	return err
}

const logColumns = `l.id, l.action, l.target_kind, l.target_id, l.target_author_id, l.reason, l.ground, l.excerpt, l.created_at,
	a.username, a.display_name, a.avatar, m.username, m.display_name, m.avatar,
	EXISTS (SELECT 1 FROM reviews r WHERE l.target_kind = 'review' AND r.id = l.target_id AND r.hidden_at IS NOT NULL)
		OR EXISTS (SELECT 1 FROM comments c WHERE l.target_kind = 'comment' AND c.id = l.target_id AND c.hidden_at IS NOT NULL)
		OR EXISTS (SELECT 1 FROM item_articles a WHERE l.target_kind = 'article' AND a.id = l.target_id AND a.hidden_at IS NOT NULL)
		OR EXISTS (SELECT 1 FROM hidden_profiles p WHERE l.target_kind = 'profile' AND p.user_id = l.target_id)
	FROM moderation_log l LEFT JOIN users a ON a.id = l.target_author_id LEFT JOIN users m ON m.id = l.moderator_id `

func scanLog(rows pgx.Rows) ([]model.ModerationLogEntry, error) {
	defer rows.Close()
	out := []model.ModerationLogEntry{}
	for rows.Next() {
		var e model.ModerationLogEntry
		var au, mu *string
		var a, m model.ReviewAuthor
		if err := rows.Scan(&e.ID, &e.Action, &e.TargetKind, &e.TargetID, &e.AuthorID, &e.Reason, &e.Ground, &e.Excerpt, &e.CreatedAt,
			&au, &a.DisplayName, &a.Avatar, &mu, &m.DisplayName, &m.Avatar, &e.StillHidden); err != nil {
			return nil, err
		}
		if au != nil {
			a.Username = *au
			e.TargetAuthor = &a
		}
		if mu != nil {
			m.Username = *mu
			e.Moderator = &m
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// ListModerationLog returns the journal, latest first.
func (s *PgStore) ListModerationLog(ctx context.Context, pg model.Pagination) ([]model.ModerationLogEntry, int, error) {
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM moderation_log`).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.pool.Query(ctx, `SELECT `+logColumns+`ORDER BY l.created_at DESC LIMIT $1 OFFSET $2`, pg.PerPage, pg.Offset())
	if err != nil {
		return nil, 0, err
	}
	out, err := scanLog(rows)
	return out, total, err
}

// ModerationHistory returns the record of a member (ErrNotFound if unknown).
func (s *PgStore) ModerationHistory(ctx context.Context, userID uuid.UUID) (*model.ModerationHistory, error) {
	var h model.ModerationHistory
	err := s.pool.QueryRow(ctx, `SELECT username, display_name, avatar FROM users WHERE id = $1`, userID).
		Scan(&h.User.Username, &h.User.DisplayName, &h.User.Avatar)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	recap, err := s.ModerationRecap(ctx, userID)
	if err != nil {
		return nil, err
	}
	h.Recap = *recap
	rows, err := s.pool.Query(ctx, `SELECT `+logColumns+`WHERE l.target_author_id = $1 ORDER BY l.created_at DESC LIMIT 100`, userID)
	if err != nil {
		return nil, err
	}
	if h.Entries, err = scanLog(rows); err != nil {
		return nil, err
	}
	if h.Dismissed, err = s.listReports(ctx, `WHERE p.reporter_id = $1 AND p.status = 'dismissed'`, userID); err != nil {
		return nil, err
	}
	return &h, nil
}

// SetReaction adds (on) or removes a reaction of a user to a review.
func (s *PgStore) SetReaction(ctx context.Context, reviewID, userID uuid.UUID, kind string, on bool) error {
	sql := `DELETE FROM review_reactions WHERE review_id = $1 AND user_id = $2 AND kind = $3`
	if on {
		sql = `INSERT INTO review_reactions (review_id, user_id, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`
	}
	_, err := s.pool.Exec(ctx, sql, reviewID, userID, kind)
	if isForeignKeyViolation(err) {
		return ErrNotFound
	}
	return err
}

// ReactionsOf returns the counts of each reaction of the given reviews, and those of viewer.
func (s *PgStore) ReactionsOf(ctx context.Context, reviewIDs []uuid.UUID, viewer uuid.UUID) (map[uuid.UUID]map[string]int, map[uuid.UUID][]string, error) {
	counts, mine := map[uuid.UUID]map[string]int{}, map[uuid.UUID][]string{}
	if len(reviewIDs) == 0 {
		return counts, mine, nil
	}
	rows, err := s.pool.Query(ctx,
		`SELECT review_id, kind, count(*), bool_or(user_id = $2) FROM review_reactions
		 WHERE review_id = ANY($1) GROUP BY review_id, kind`, reviewIDs, viewer)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		var kind string
		var n int
		var me bool
		if err := rows.Scan(&id, &kind, &n, &me); err != nil {
			return nil, nil, err
		}
		if counts[id] == nil {
			counts[id] = map[string]int{}
		}
		counts[id][kind] = n
		if me {
			mine[id] = append(mine[id], kind)
		}
	}
	return counts, mine, rows.Err()
}

// reportedProfile is a reported profile with its account, for the queue (lot 4c).
type reportedProfile struct {
	id uuid.UUID
	model.PublicProfile
}
