package store

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
)

// Legal documents (Phase 8, lot 1, migration 031): one row per published
// version, numbered from 1 for each kind; the terms record their acceptance
// on users (terms_version, terms_accepted_at).

const legalColumns = `kind, version, body, requires_acceptance, published_at`

func scanLegal(row pgx.Row) (*model.LegalDocument, error) {
	var d model.LegalDocument
	if err := row.Scan(&d.Kind, &d.Version, &d.Body, &d.RequiresAcceptance, &d.PublishedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &d, nil
}

// GetLegalDocument returns a version of a legal document, the last one when
// version is 0; ErrNotFound when there is none.
func (s *PgStore) GetLegalDocument(ctx context.Context, kind string, version int) (*model.LegalDocument, error) {
	return scanLegal(s.pool.QueryRow(ctx, `SELECT `+legalColumns+` FROM legal_documents
		WHERE kind = $1 AND ($2 = 0 OR version = $2) ORDER BY version DESC LIMIT 1`, kind, version))
}

// PublishLegalDocument adds the next version of a legal document. Of two
// publications at the same time, the second gets ErrConflict (UNIQUE (kind, version)).
func (s *PgStore) PublishLegalDocument(ctx context.Context, kind string, in model.LegalDocumentCreate, by uuid.UUID) (*model.LegalDocument, error) {
	d, err := scanLegal(s.pool.QueryRow(ctx, `INSERT INTO legal_documents (kind, version, body, requires_acceptance, published_by)
		SELECT $1::text, COALESCE(max(version), 0) + 1, $2, $3, $4 FROM legal_documents WHERE kind = $1::text
		RETURNING `+legalColumns, kind, in.Body, in.RequiresAcceptance, by))
	if err != nil && isUniqueViolation(err) {
		return nil, ErrConflict
	}
	return d, err
}

// TermsStatus returns the last published version of the terms and the last one
// that requires acceptance (0 when none).
func (s *PgStore) TermsStatus(ctx context.Context) (model.TermsStatus, error) {
	var st model.TermsStatus
	err := s.pool.QueryRow(ctx, `SELECT COALESCE(max(version), 0), COALESCE(max(version) FILTER (WHERE requires_acceptance), 0)
		FROM legal_documents WHERE kind = $1`, model.LegalTerms).Scan(&st.Latest, &st.Required)
	return st, err
}

// PendingTermsVersion returns the version of the terms the member must accept
// (the last published one), nil when the last version that requires
// acceptance is not newer than the one they accepted.
func (s *PgStore) PendingTermsVersion(ctx context.Context, userID uuid.UUID) (*int, error) {
	var pending *int
	err := s.pool.QueryRow(ctx, `SELECT CASE WHEN st.required > COALESCE(u.terms_version, 0) THEN st.latest END
		FROM users u, (SELECT max(version) AS latest, max(version) FILTER (WHERE requires_acceptance) AS required
			FROM legal_documents WHERE kind = $2) st
		WHERE u.id = $1`, userID, model.LegalTerms).Scan(&pending)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return pending, err
}

// AcceptTerms records that a member accepts a version of the terms, with the
// date. The version must exist and not be older than the last one that
// requires acceptance: ErrConflict otherwise. An older acceptance never
// replaces a newer one.
func (s *PgStore) AcceptTerms(ctx context.Context, userID uuid.UUID, version int) error {
	tag, err := s.pool.Exec(ctx, `UPDATE users SET terms_version = GREATEST(COALESCE(terms_version, 0), $2), terms_accepted_at = now()
		WHERE id = $1
			AND EXISTS (SELECT 1 FROM legal_documents WHERE kind = $3 AND version = $2)
			AND $2 >= (SELECT COALESCE(max(version), 0) FROM legal_documents WHERE kind = $3 AND requires_acceptance)`,
		userID, version, model.LegalTerms)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrConflict
	}
	return nil
}
