package store

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
)

// HiddenProfile returns the public part of a profile set aside by the moderation (Phase 8, lot 4c), for its holder
// alone; ErrNotFound when the profile is not hidden.
func (s *PgStore) HiddenProfile(ctx context.Context, userID uuid.UUID) (*model.HiddenProfile, error) {
	var h model.HiddenProfile
	err := s.pool.QueryRow(ctx, `SELECT display_name, bio, avatar, hidden_reason, hidden_at FROM hidden_profiles
		WHERE user_id = $1`, userID).Scan(&h.DisplayName, &h.Bio, &h.Avatar, &h.Reason, &h.HiddenAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &h, nil
}
