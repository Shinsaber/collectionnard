package store

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
)

// Notices of illegal content from anyone (Phase 8, lot 4, migration 035).

// CreateNotice stores a notice; only the hash of its follow-up token is kept.
func (s *PgStore) CreateNotice(ctx context.Context, in model.NoticeCreate, tokenHash string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO notices (token_hash, url, category, explanation, notifier_name, notifier_email)
		VALUES ($1, $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''))`,
		tokenHash, in.URL, in.Category, in.Explanation, in.Name, in.Email)
	return err
}

// NoticeStatusByToken returns what the notifier may read of their notice.
func (s *PgStore) NoticeStatusByToken(ctx context.Context, tokenHash string) (*model.NoticeStatus, error) {
	var st model.NoticeStatus
	err := s.pool.QueryRow(ctx, `SELECT category, status, decision, created_at, decided_at FROM notices
		WHERE token_hash = $1`, tokenHash).Scan(&st.Category, &st.Status, &st.Decision, &st.CreatedAt, &st.DecidedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return &st, err
}

const noticeColumns = `id, url, category, explanation, notifier_name, notifier_email, status, decision, decided_at, created_at`

func scanNotice(row pgx.Row) (*model.Notice, error) {
	var n model.Notice
	if err := row.Scan(&n.ID, &n.URL, &n.Category, &n.Explanation, &n.Name, &n.Email, &n.Status, &n.Decision,
		&n.DecidedAt, &n.CreatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &n, nil
}

// ListNotices lists the notices of a status (all when empty): the open ones
// oldest first, the decided ones newest first.
func (s *PgStore) ListNotices(ctx context.Context, status string, pg model.Pagination) ([]model.Notice, int, error) {
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM notices WHERE $1 = '' OR status = $1`, status).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.pool.Query(ctx, `SELECT `+noticeColumns+` FROM notices WHERE $1 = '' OR status = $1
		ORDER BY status <> 'open', CASE WHEN status = 'open' THEN created_at END, created_at DESC, id
		LIMIT $2 OFFSET $3`, status, pg.PerPage, pg.Offset())
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	out := []model.Notice{}
	for rows.Next() {
		n, err := scanNotice(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, *n)
	}
	return out, total, rows.Err()
}

// CountOpenNotices counts the notices waiting for a decision.
func (s *PgStore) CountOpenNotices(ctx context.Context) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `SELECT count(*) FROM notices WHERE status = 'open'`).Scan(&n)
	return n, err
}

// DecideNotice records the decision on an open notice: ErrNotFound when there
// is no such notice, ErrConflict when it is already decided.
func (s *PgStore) DecideNotice(ctx context.Context, id, by uuid.UUID, in model.NoticeDecision) (*model.Notice, error) {
	n, err := scanNotice(s.pool.QueryRow(ctx, `UPDATE notices SET status = $3, decision = $4, decided_by = $2,
			decided_at = now()
		WHERE id = $1 AND status = 'open' RETURNING `+noticeColumns, id, by, in.Status, in.Decision))
	if !errors.Is(err, ErrNotFound) {
		return n, err
	}
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM notices WHERE id = $1)`, id).Scan(&exists); err != nil {
		return nil, err
	}
	if exists {
		return nil, ErrConflict
	}
	return nil, ErrNotFound
}
