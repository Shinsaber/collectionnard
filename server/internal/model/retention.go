package model

import (
	"time"

	"github.com/google/uuid"
)

// Retention and identification traces (Phase 8, lot 3, decisions 6 and 7).

// Operations traced for the identification of content authors (LCEN): what a
// member makes public, or the creation of their account.
const (
	TraceAccount  = "account"
	TraceProfile  = "profile"
	TraceReview   = "review"
	TraceComment  = "comment"
	TraceArticle  = "article"
	TraceProposal = "proposal"
	TraceImage    = "image"
)

// Trace is an identification trace: kept a year, then purged.
type Trace struct {
	UserID     uuid.UUID
	Operation  string
	ContentRef string // id of the content, or name of the image
	IP         string // "" when unknown
}

// Durations of the decision 7 that the store applies (RunRetention). The
// access logs keep LOG_RETENTION_DAYS.
const (
	RetainIdentification   = 365 * 24 * time.Hour // content_traces, closed_accounts (LCEN)
	RetainReadNotification = 183 * 24 * time.Hour
	RetainNotification     = 365 * 24 * time.Hour
	RetainExpiredInvite    = 92 * 24 * time.Hour
	RetainUsedInvite       = 365 * 24 * time.Hour
	RetainSpentLink        = 30 * 24 * time.Hour // reset links, friend links, revoked share links
	RetainClosedReport     = 365 * 24 * time.Hour
	RetainModerationLog    = 730 * 24 * time.Hour
)
