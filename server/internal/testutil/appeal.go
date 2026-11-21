package testutil

import (
	"context"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

func (m *MockStore) ModerationDecisionOf(ctx context.Context, kind string, targetID, authorID uuid.UUID) (*model.ModerationDecision, error) {
	if m.ModerationDecisionOfFn != nil {
		return m.ModerationDecisionOfFn(ctx, kind, targetID, authorID)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) CreateAppeal(ctx context.Context, kind string, targetID, authorID uuid.UUID, message string) (*model.Appeal, error) {
	if m.CreateAppealFn != nil {
		return m.CreateAppealFn(ctx, kind, targetID, authorID, message)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) GetAppeal(ctx context.Context, id uuid.UUID) (*model.Appeal, error) {
	if m.GetAppealFn != nil {
		return m.GetAppealFn(ctx, id)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) ListAppeals(ctx context.Context, status string, pg model.Pagination) ([]model.Appeal, int, error) {
	if m.ListAppealsFn != nil {
		return m.ListAppealsFn(ctx, status, pg)
	}
	return nil, 0, store.ErrNotFound
}

// CountOpenAppeals defaults to none waiting: the moderation count asks for it.
func (m *MockStore) CountOpenAppeals(ctx context.Context) (int, error) {
	if m.CountOpenAppealsFn != nil {
		return m.CountOpenAppealsFn(ctx)
	}
	return 0, nil
}

func (m *MockStore) DecideAppeal(ctx context.Context, id, moderatorID uuid.UUID, in model.AppealDecision) (*model.Appeal, error) {
	if m.DecideAppealFn != nil {
		return m.DecideAppealFn(ctx, id, moderatorID, in)
	}
	return nil, store.ErrNotFound
}

// HiddenProfile defaults to a profile not hidden: the current user's answers ask for it.
func (m *MockStore) HiddenProfile(ctx context.Context, userID uuid.UUID) (*model.HiddenProfile, error) {
	if m.HiddenProfileFn != nil {
		return m.HiddenProfileFn(ctx, userID)
	}
	return nil, store.ErrNotFound
}
