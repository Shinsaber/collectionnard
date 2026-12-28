package store

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
)

// CreateRefreshToken stores the hash of a refresh token for a user.
func (s *PgStore) CreateRefreshToken(ctx context.Context, userID uuid.UUID, tokenHash string, expiresAt time.Time) error {
	_, err := s.pool.Exec(ctx,
		`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
		userID, tokenHash, expiresAt)
	return err
}

// RotateRefreshToken replaces a still-valid refresh token by a new one and
// returns its account, read in the same transaction: a deleted account or a
// changed role takes effect at the next refresh at the latest. The account is
// locked first, in the order of SetPassword: a password changed at the same time
// revokes both tokens, never the old one alone (audit S-041). Unknown, already
// consumed or expired tokens yield ErrNotFound; the token of a disabled account
// is consumed without a successor, and the account returned as it is.
func (s *PgStore) RotateRefreshToken(ctx context.Context, tokenHash, newHash string, expiresAt time.Time) (*model.User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	u, err := scanUser(tx.QueryRow(ctx, `SELECT `+userColumns+` FROM users
		WHERE id = (SELECT user_id FROM refresh_tokens WHERE token_hash = $1) FOR NO KEY UPDATE`, tokenHash))
	if err != nil {
		return nil, err
	}
	tag, err := tx.Exec(ctx, `DELETE FROM refresh_tokens WHERE token_hash = $1 AND expires_at > now()`, tokenHash)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrNotFound
	}
	if u.DisabledAt == nil {
		if _, err := tx.Exec(ctx, `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
			u.ID, newHash, expiresAt); err != nil {
			return nil, err
		}
	}
	return u, tx.Commit(ctx)
}

// DeleteRefreshToken revokes a refresh token. Deleting an unknown token is not an error.
func (s *PgStore) DeleteRefreshToken(ctx context.Context, tokenHash string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM refresh_tokens WHERE token_hash = $1`, tokenHash)
	return err
}

// DeleteExpiredRefreshTokens purges expired tokens and returns how many were removed.
func (s *PgStore) DeleteExpiredRefreshTokens(ctx context.Context) (int64, error) {
	tag, err := s.pool.Exec(ctx, `DELETE FROM refresh_tokens WHERE expires_at <= now()`)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}
