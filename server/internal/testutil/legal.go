package testutil

import (
	"context"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

func (m *MockStore) GetLegalDocument(ctx context.Context, kind string, version int) (*model.LegalDocument, error) {
	if m.GetLegalDocumentFn != nil {
		return m.GetLegalDocumentFn(ctx, kind, version)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) PublishLegalDocument(ctx context.Context, kind string, in model.LegalDocumentCreate, by uuid.UUID) (*model.LegalDocument, error) {
	if m.PublishLegalDocumentFn != nil {
		return m.PublishLegalDocumentFn(ctx, kind, in, by)
	}
	return nil, store.ErrNotFound
}

// TermsStatus defaults to an instance without terms, so that the tests of the
// sign-up need not set it.
func (m *MockStore) TermsStatus(ctx context.Context) (model.TermsStatus, error) {
	if m.TermsStatusFn != nil {
		return m.TermsStatusFn(ctx)
	}
	return model.TermsStatus{}, nil
}

// PendingTermsVersion defaults to nothing to accept: every sign-in answer asks
// for it, and most tests do not care.
func (m *MockStore) PendingTermsVersion(ctx context.Context, userID uuid.UUID) (*int, error) {
	if m.PendingTermsVersionFn != nil {
		return m.PendingTermsVersionFn(ctx, userID)
	}
	return nil, nil
}

func (m *MockStore) AcceptTerms(ctx context.Context, userID uuid.UUID, version int) error {
	if m.AcceptTermsFn != nil {
		return m.AcceptTermsFn(ctx, userID, version)
	}
	return store.ErrNotFound
}
