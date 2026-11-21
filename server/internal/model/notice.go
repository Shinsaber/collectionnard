package model

import (
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/pow"
)

// Notices of illegal content from anyone, signed in or not (Phase 8, lot 4,
// decision 9; Regulation (EU) 2022/2065, art. 16).

// NoticeCategories are the kinds of illegal content a notice may name.
var NoticeCategories = []string{"hate", "harassment", "defamation", "child_abuse", "terrorism",
	"intellectual_property", "privacy", "other"}

// NoticeChildAbuse: the notifier need not give their name nor email (art. 16.2.c).
const NoticeChildAbuse = "child_abuse"

// IsNoticeCategory tells whether c names a kind of illegal content.
func IsNoticeCategory(c string) bool { return slices.Contains(NoticeCategories, c) }

// Bounds of a notice.
const (
	MaxNoticeURL         = 2000
	MinNoticeExplanation = 10
	MaxNoticeExplanation = 5000
	MaxNoticeName        = 200
)

// NoticeCreate is the body of POST /notices.
type NoticeCreate struct {
	URL         string       `json:"url"`
	Category    string       `json:"category"`
	Explanation string       `json:"explanation"`
	Name        string       `json:"name"`
	Email       string       `json:"email"`
	GoodFaith   bool         `json:"good_faith"`
	Challenge   pow.Solution `json:"challenge"`
}

// NoticeReceipt acknowledges a notice: the token of its follow-up link, shown once.
type NoticeReceipt struct {
	Token string `json:"token"`
}

// NoticeStatus is what the notifier reads by the follow-up link.
type NoticeStatus struct {
	Category  string     `json:"category"`
	Status    string     `json:"status"`
	Decision  *string    `json:"decision,omitempty"`
	CreatedAt time.Time  `json:"created_at"`
	DecidedAt *time.Time `json:"decided_at,omitempty"`
}

// Notice is a notice as the moderators see it.
type Notice struct {
	ID          uuid.UUID  `json:"id"`
	URL         string     `json:"url"`
	Category    string     `json:"category"`
	Explanation string     `json:"explanation"`
	Name        *string    `json:"name,omitempty"`
	Email       *string    `json:"email,omitempty"`
	Status      string     `json:"status"`
	Decision    *string    `json:"decision,omitempty"`
	DecidedAt   *time.Time `json:"decided_at,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
}

// NoticeDecision is the body of POST /moderation/notices/{id}/decide: actioned
// (the content is removed or hidden) or dismissed, with the reasons given to
// the notifier.
type NoticeDecision struct {
	Status   string `json:"status"`
	Decision string `json:"decision"`
}

// MaxNoticeDecision bounds the reasons of a decision.
const MaxNoticeDecision = 2000
