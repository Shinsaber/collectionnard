package store

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
)

// Statement of reasons and appeals of a hide (Phase 8, lot 4b; regulation (EU) 2022/2065, art. 17 and 20).

// ErrNotHidden: an appeal cannot be granted, the content is no longer hidden (restored, or deleted by its author).
var ErrNotHidden = errors.New("content not hidden")

// appealColumns: an appeal, its author and the last hide of its content with the moderator who decided it.
const appealColumns = `a.id, a.target_kind, a.target_id, a.author_id, a.message, a.status, a.decision, a.decided_at, a.created_at,
	u.username, u.display_name, u.avatar,
	h.id, h.reason, h.ground, h.excerpt, h.created_at, h.moderator_id, m.username, m.display_name, m.avatar,
	CASE a.target_kind
		WHEN 'review' THEN EXISTS (SELECT 1 FROM reviews r WHERE r.id = a.target_id AND r.hidden_at IS NOT NULL)
		WHEN 'comment' THEN EXISTS (SELECT 1 FROM comments c WHERE c.id = a.target_id AND c.hidden_at IS NOT NULL)
		WHEN 'profile' THEN EXISTS (SELECT 1 FROM hidden_profiles p WHERE p.user_id = a.target_id)
		ELSE EXISTS (SELECT 1 FROM item_articles i WHERE i.id = a.target_id AND i.hidden_at IS NOT NULL)
	END
	FROM moderation_appeals a JOIN users u ON u.id = a.author_id
	LEFT JOIN LATERAL (SELECT * FROM moderation_log l
		WHERE l.target_kind = a.target_kind AND l.target_id = a.target_id AND l.action = 'hide'
		ORDER BY l.created_at DESC LIMIT 1) h ON true
	LEFT JOIN users m ON m.id = h.moderator_id `

func scanAppeals(rows pgx.Rows) ([]model.Appeal, error) {
	defer rows.Close()
	out := []model.Appeal{}
	for rows.Next() {
		var a model.Appeal
		var author model.ReviewAuthor
		var hideID, hiddenBy *uuid.UUID
		var hideReason, hideExcerpt, mu *string
		var hideAt *time.Time
		var hide model.ModerationLogEntry
		var mod model.ReviewAuthor
		if err := rows.Scan(&a.ID, &a.TargetKind, &a.TargetID, &a.AuthorID, &a.Message, &a.Status, &a.Decision, &a.DecidedAt,
			&a.CreatedAt, &author.Username, &author.DisplayName, &author.Avatar,
			&hideID, &hideReason, &hide.Ground, &hideExcerpt, &hideAt, &hiddenBy, &mu, &mod.DisplayName, &mod.Avatar,
			&hide.StillHidden); err != nil {
			return nil, err
		}
		a.Author = &author
		if hideID != nil && hideReason != nil && hideExcerpt != nil && hideAt != nil {
			hide.ID, hide.Action, hide.TargetKind, hide.TargetID = *hideID, model.ModerationHide, a.TargetKind, a.TargetID
			hide.Reason, hide.Excerpt, hide.CreatedAt = *hideReason, *hideExcerpt, *hideAt
			hide.AuthorID = &a.AuthorID
			if mu != nil {
				mod.Username = *mu
				hide.Moderator = &mod
			}
			a.Hide = &hide
		}
		if hiddenBy != nil {
			a.HiddenBy = *hiddenBy
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *PgStore) appeals(ctx context.Context, where string, args ...any) ([]model.Appeal, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+appealColumns+where, args...)
	if err != nil {
		return nil, err
	}
	return scanAppeals(rows)
}

// GetAppeal returns an appeal with its author and the hide it contests.
func (s *PgStore) GetAppeal(ctx context.Context, id uuid.UUID) (*model.Appeal, error) {
	out, err := s.appeals(ctx, `WHERE a.id = $1`, id)
	if err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return nil, ErrNotFound
	}
	return &out[0], nil
}

// ListAppeals returns the appeals in a state ("" = all), the open ones first, oldest first.
func (s *PgStore) ListAppeals(ctx context.Context, status string, pg model.Pagination) ([]model.Appeal, int, error) {
	where, args := ` WHERE ($1 = '' OR a.status = $1)`, []any{status}
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM moderation_appeals a`+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	out, err := s.appeals(ctx, where+` ORDER BY (a.status = 'open') DESC, a.created_at, a.id LIMIT $2 OFFSET $3`,
		status, pg.PerPage, pg.Offset())
	return out, total, err
}

// CountOpenAppeals counts the appeals waiting for a decision (moderation count).
func (s *PgStore) CountOpenAppeals(ctx context.Context) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `SELECT count(*) FROM moderation_appeals WHERE status = 'open'`).Scan(&n)
	return n, err
}

// ModerationDecisionOf returns the last hide of a content of authorID, whether it is still hidden, and the latest
// appeal of its author; ErrNotFound when that content of theirs was never hidden.
func (s *PgStore) ModerationDecisionOf(ctx context.Context, kind string, targetID, authorID uuid.UUID) (*model.ModerationDecision, error) {
	if _, ok := moderationTables[kind]; !ok {
		return nil, ErrNotFound
	}
	d := model.ModerationDecision{TargetKind: kind, TargetID: targetID}
	err := s.pool.QueryRow(ctx, `SELECT l.reason, l.ground, l.excerpt, l.created_at, `+hiddenNow(kind, "l.target_id")+`
		FROM moderation_log l
		WHERE l.target_kind = $1 AND l.target_id = $2 AND l.target_author_id = $3 AND l.action = 'hide'
		ORDER BY l.created_at DESC LIMIT 1`, kind, targetID, authorID).
		Scan(&d.Reason, &d.Ground, &d.Excerpt, &d.DecidedAt, &d.Hidden)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	switch _, item, _, err := s.moderationTarget(ctx, kind, targetID); {
	case err == nil && item != uuid.Nil:
		d.ItemID = &item
	case err != nil && !errors.Is(err, ErrNotFound):
		return nil, err
	}
	appeals, err := s.appeals(ctx, `WHERE a.target_kind = $1 AND a.target_id = $2 AND a.author_id = $3
		ORDER BY a.created_at DESC LIMIT 1`, kind, targetID, authorID)
	if err != nil {
		return nil, err
	}
	if len(appeals) > 0 {
		a := appeals[0]
		// The author reads the answer, never who hid nor who decided.
		a.Author, a.Hide = nil, nil
		d.Appeal = &a
	}
	return &d, nil
}

// CreateAppeal records the contest of a hide by its author; ErrConflict when one is already open on the content.
func (s *PgStore) CreateAppeal(ctx context.Context, kind string, targetID, authorID uuid.UUID, message string) (*model.Appeal, error) {
	a := model.Appeal{TargetKind: kind, TargetID: targetID, AuthorID: authorID, Message: message}
	err := s.pool.QueryRow(ctx,
		`INSERT INTO moderation_appeals (target_kind, target_id, author_id, message) VALUES ($1, $2, $3, $4)
		 RETURNING id, status, created_at`, kind, targetID, authorID, message).Scan(&a.ID, &a.Status, &a.CreatedAt)
	if isUniqueViolation(err) {
		return nil, ErrConflict
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

// DecideAppeal answers an open appeal (ErrConflict otherwise); overturned, the content is restored in the same
// transaction, with its journal entry (ErrNotHidden when it no longer is hidden).
func (s *PgStore) DecideAppeal(ctx context.Context, id, moderatorID uuid.UUID, in model.AppealDecision) (*model.Appeal, error) {
	a, err := s.GetAppeal(ctx, id)
	if err != nil {
		return nil, err
	}
	var step *moderationStep
	if in.Outcome == model.AppealOverturned {
		if step, err = s.moderationStepOf(ctx, a.TargetKind, a.TargetID); errors.Is(err, ErrNotFound) {
			return nil, ErrNotHidden
		} else if err != nil {
			return nil, err
		}
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }() // sans effet après Commit
	ct, err := tx.Exec(ctx, `UPDATE moderation_appeals SET status = $2, decision = $3, decided_by = $4, decided_at = now()
		WHERE id = $1 AND status = 'open'`, id, in.Outcome, in.Decision, moderatorID)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, ErrConflict
	}
	if step != nil {
		if err := step.apply(ctx, tx, moderatorID, model.ModerationRestore, in.Decision, ""); errors.Is(err, ErrConflict) {
			return nil, ErrNotHidden
		} else if err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.GetAppeal(ctx, id)
}
