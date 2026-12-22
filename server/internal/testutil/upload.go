package testutil

import (
	"context"

	"github.com/google/uuid"
)

// RecordUpload, UploadUsage and ForgetUploads default to an empty account: the upload and the purge ask for them.
func (m *MockStore) RecordUpload(ctx context.Context, userID uuid.UUID, name string, size, limit int64) (bool, error) {
	if m.RecordUploadFn != nil {
		return m.RecordUploadFn(ctx, userID, name, size, limit)
	}
	return true, nil
}

func (m *MockStore) UploadUsage(ctx context.Context, userID uuid.UUID) (int64, error) {
	if m.UploadUsageFn != nil {
		return m.UploadUsageFn(ctx, userID)
	}
	return 0, nil
}

func (m *MockStore) ForgetUploads(ctx context.Context, names []string) error {
	if m.ForgetUploadsFn != nil {
		return m.ForgetUploadsFn(ctx, names)
	}
	return nil
}
