package store

import (
	"context"

	"github.com/google/uuid"
)

// ReferencedUploads returns the file names of /api/v1/uploads/ URLs found in
// any string attribute, at any depth, of items, relations and collection items,
// and the avatars of the users.
func (s *PgStore) ReferencedUploads(ctx context.Context) ([]string, error) {
	const path = `strict $.** ? (@.type() == "string" && @ like_regex "/api/v1/uploads/")`
	rows, err := s.pool.Query(ctx, `
		SELECT DISTINCT regexp_replace(v #>> '{}', '^.*/api/v1/uploads/', '')
		FROM (
			SELECT jsonb_path_query(attributes, $1::jsonpath) AS v FROM items
			UNION ALL
			SELECT jsonb_path_query(attributes, $1::jsonpath) FROM item_relations
			UNION ALL
			SELECT jsonb_path_query(attributes, $1::jsonpath) FROM collection_items
			UNION ALL
			SELECT to_jsonb(avatar) FROM users WHERE avatar LIKE '%/api/v1/uploads/%'
			UNION ALL
			SELECT to_jsonb(avatar) FROM hidden_profiles WHERE avatar LIKE '%/api/v1/uploads/%'
			UNION ALL
			-- Images d'une proposition non décidée (P4-3b) ; un refus ou un retrait les libère.
			SELECT jsonb_path_query(payload, $1::jsonpath) FROM proposals
			WHERE payload IS NOT NULL AND status IN ('draft', 'pending', 'changes_requested')
		) refs`, path)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var names []string
	for rows.Next() {
		var n string
		if err := rows.Scan(&n); err != nil {
			return nil, err
		}
		names = append(names, n)
	}
	return names, rows.Err()
}

// RecordUpload counts a newly stored image against its sender's cumulated
// quota (Phase 8, lot 5), if it fits within limit: false, and nothing
// recorded, when it would go beyond. A name the account has already recorded
// costs nothing more. The row of the account is locked for the time of the
// check, or uploads in flight at once would each read the bytes of before the
// others and pass together (audit Q-030).
func (s *PgStore) RecordUpload(ctx context.Context, userID uuid.UUID, name string, size, limit int64) (bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE`, userID); err != nil {
		return false, err
	}
	var used int64
	var known bool
	if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(size), 0), COALESCE(bool_or(name = $2), false)
		FROM uploads WHERE user_id = $1`, userID, name).Scan(&used, &known); err != nil {
		return false, err
	}
	if !known && used+size > limit {
		return false, nil
	}
	if _, err := tx.Exec(ctx, `INSERT INTO uploads (user_id, name, size) VALUES ($1, $2, $3)
		ON CONFLICT (user_id, name) DO NOTHING`, userID, name, size); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}

// UploadUsage returns the bytes an account has stored (UPLOAD_STORAGE_QUOTA).
func (s *PgStore) UploadUsage(ctx context.Context, userID uuid.UUID) (int64, error) {
	var n int64
	err := s.pool.QueryRow(ctx, `SELECT COALESCE(sum(size), 0) FROM uploads WHERE user_id = $1`, userID).Scan(&n)
	return n, err
}

// ForgetUploads drops the accounting of purged images: their bytes no longer count.
func (s *PgStore) ForgetUploads(ctx context.Context, names []string) error {
	if len(names) == 0 {
		return nil
	}
	_, err := s.pool.Exec(ctx, `DELETE FROM uploads WHERE name = ANY($1)`, names)
	return err
}
