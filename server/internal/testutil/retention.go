package testutil

import (
	"context"
	"time"

	"github.com/shinsaber/colec/internal/model"
)

// RecordTrace defaults to keeping nothing: every content written in the tests
// records a trace, and most tests do not care.
func (m *MockStore) RecordTrace(ctx context.Context, tr model.Trace) error {
	if m.RecordTraceFn != nil {
		return m.RecordTraceFn(ctx, tr)
	}
	return nil
}

func (m *MockStore) PurgeExpired(ctx context.Context, now time.Time) (map[string]int64, error) {
	if m.PurgeExpiredFn != nil {
		return m.PurgeExpiredFn(ctx, now)
	}
	return map[string]int64{}, nil
}
