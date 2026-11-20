package model

import (
	"slices"
	"time"
)

// Legal documents of the instance (Phase 8, lot 1): written by an admin,
// published without draft, one row per version (migration 031).
const (
	LegalNotice  = "legal_notice"
	LegalTerms   = "terms"
	LegalPrivacy = "privacy"
	// LegalSources: licence of the catalogue, open data sources, link to the code (lot 1b).
	LegalSources = "sources"
)

// LegalKinds are the kinds of legal documents.
var LegalKinds = []string{LegalNotice, LegalTerms, LegalPrivacy, LegalSources}

// IsLegalKind tells whether kind names a legal document.
func IsLegalKind(kind string) bool { return slices.Contains(LegalKinds, kind) }

// MaxLegalText is the longest text of a legal document in one language.
const MaxLegalText = 100000

// LegalDocument is a published version of a legal document.
type LegalDocument struct {
	Kind    string `json:"kind"`
	Version int    `json:"version"`
	// Body is the Markdown text by language of the interface.
	Body map[string]string `json:"body"`
	// RequiresAcceptance: terms only — the members must accept this version again.
	RequiresAcceptance bool      `json:"requires_acceptance"`
	PublishedAt        time.Time `json:"published_at"`
}

// LegalDocumentCreate is the body of POST /legal/{kind}.
type LegalDocumentCreate struct {
	Body               map[string]string `json:"body"`
	RequiresAcceptance bool              `json:"requires_acceptance"`
}

// TermsAcceptance is the body of POST /me/terms.
type TermsAcceptance struct {
	Version int `json:"version"`
}

// TermsStatus is what a registration or an acceptance is checked against:
// the last published version of the terms, and the last one that requires
// acceptance (0 when none).
type TermsStatus struct {
	Latest   int
	Required int
}
