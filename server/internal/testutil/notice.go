package testutil

import (
	"context"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

func (m *MockStore) CreateNotice(ctx context.Context, in model.NoticeCreate, tokenHash string) error {
	if m.CreateNoticeFn != nil {
		return m.CreateNoticeFn(ctx, in, tokenHash)
	}
	return store.ErrNotFound
}

func (m *MockStore) NoticeStatusByToken(ctx context.Context, tokenHash string) (*model.NoticeStatus, error) {
	if m.NoticeStatusByTokenFn != nil {
		return m.NoticeStatusByTokenFn(ctx, tokenHash)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) ListNotices(ctx context.Context, status string, pg model.Pagination) ([]model.Notice, int, error) {
	if m.ListNoticesFn != nil {
		return m.ListNoticesFn(ctx, status, pg)
	}
	return nil, 0, store.ErrNotFound
}

// CountOpenNotices defaults to none waiting: the moderation count asks for it.
func (m *MockStore) CountOpenNotices(ctx context.Context) (int, error) {
	if m.CountOpenNoticesFn != nil {
		return m.CountOpenNoticesFn(ctx)
	}
	return 0, nil
}

func (m *MockStore) DecideNotice(ctx context.Context, id, by uuid.UUID, in model.NoticeDecision) (*model.Notice, error) {
	if m.DecideNoticeFn != nil {
		return m.DecideNoticeFn(ctx, id, by, in)
	}
	return nil, store.ErrNotFound
}
