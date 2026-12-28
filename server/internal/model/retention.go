package model

import (
	"time"

	"github.com/google/uuid"
)

// Retention and identification traces (Phase 8, lots 3 and 7, decisions 6 and
// 7; décret n° 2021-1362).

// Contents traced for the identification of their authors (LCEN): what a
// member makes public, their account, and the writes of the catalogue.
const (
	TraceAccount  = "account"
	TraceProfile  = "profile"
	TraceReview   = "review"
	TraceComment  = "comment"
	TraceArticle  = "article"
	TraceProposal = "proposal"
	// TraceProposalComment: a message in the discussion of a proposal (audit S-040).
	TraceProposalComment = "proposal_comment"
	TraceImage           = "image"
	TraceItem            = "item"
	TraceRelation        = "relation"
	// TraceImport: a catalogue import (file, external source, accepted
	// proposal), its history naming the entities it wrote.
	TraceImport = "import"
	// Changes of the identifiers of an account (audit C-026; décret
	// n° 2021-1362, art. 7), its id as content: a new email (the previous
	// one kept in the trace), a new password, a password set by a reset link.
	TraceEmail         = "email"
	TracePassword      = "password"
	TracePasswordReset = "password_reset"
)

// Nature of a traced operation (décret n° 2021-1362, art. 6 and 7).
const (
	TraceCreate = "create"
	TraceUpdate = "update"
	TraceDelete = "delete"
)

// Trace is an identification trace: kept a year, then purged.
type Trace struct {
	UserID     uuid.UUID
	Operation  string // the content: TraceReview…
	Action     string // TraceCreate, TraceUpdate or TraceDelete
	ContentRef string // id of the content, or name of the image
	IP         string // "" when unknown
	// PreviousEmail: the address a TraceEmail replaced, "" for any other
	// trace (decision of the maintainer, 2026-12-22).
	PreviousEmail string
}

// Durations of the decision 7 that the store applies (RunRetention). The
// access logs keep LOG_RETENTION_DAYS. A year counts 366 days, five 1,827: a
// duration the law sets is never cut short by a leap day.
const (
	RetainIdentification   = 366 * 24 * time.Hour  // content_traces, username of a closed account (décret, art. 3 and 5)
	RetainCivilIdentity    = 1827 * 24 * time.Hour // e-mail of a closed account (décret, art. 2)
	RetainReadNotification = 183 * 24 * time.Hour
	RetainNotification     = 365 * 24 * time.Hour
	RetainExpiredInvite    = 92 * 24 * time.Hour
	RetainUsedInvite       = 365 * 24 * time.Hour
	RetainSpentLink        = 30 * 24 * time.Hour // reset links, friend links, revoked share links
	RetainClosedReport     = 365 * 24 * time.Hour
	RetainModerationLog    = 730 * 24 * time.Hour
	// Username of a deleted account, kept from reuse (audit S-023, decision of the maintainer of 2026-12-22).
	RetainReservedName = 365 * 24 * time.Hour
)
