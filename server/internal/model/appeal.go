package model

import (
	"time"

	"github.com/google/uuid"
)

// Statement of reasons and appeals of a hide (Phase 8, lot 4b; regulation (EU) 2022/2065, art. 17 and 20).
const (
	AppealOpen       = "open"
	AppealUpheld     = "upheld"
	AppealOverturned = "overturned"

	NotifyAppealUpheld     = "appeal_upheld"
	NotifyAppealOverturned = "appeal_overturned"

	MinAppealMessage  = 10
	MaxAppealMessage  = 2000
	MaxAppealDecision = 2000
	// MaxDisabledReason bounds the reason of a disabled account, shown at login.
	MaxDisabledReason = 1000
)

// AppealOutcomes are the decisions on an appeal.
var AppealOutcomes = []string{AppealUpheld, AppealOverturned}

// AppealCreate is the body of POST /me/moderation/{kind}/{id}/appeal.
type AppealCreate struct {
	Message string `json:"message"`
}

// Appeal is the contest of a hide by the author of the content.
type Appeal struct {
	ID         uuid.UUID  `json:"id"`
	TargetKind string     `json:"target_kind"`
	TargetID   uuid.UUID  `json:"target_id"`
	Message    string     `json:"message"`
	Status     string     `json:"status"`
	Decision   *string    `json:"decision,omitempty"`
	DecidedAt  *time.Time `json:"decided_at,omitempty"`
	CreatedAt  time.Time  `json:"created_at"`
	// Author and Hide: for the moderators only (the last hide of the content, with its moderator).
	Author *ReviewAuthor       `json:"author,omitempty"`
	Hide   *ModerationLogEntry `json:"hide,omitempty"`
	// AuthorID and HiddenBy: nobody decides on their own content nor on their own hide.
	AuthorID uuid.UUID `json:"-"`
	HiddenBy uuid.UUID `json:"-"`
}

// AppealDecision is the body of POST /moderation/appeals/{id}/decide.
type AppealDecision struct {
	Outcome  string `json:"outcome"`
	Decision string `json:"decision"`
}

// ModerationDecision is the statement of reasons of the last hide of a content, as its author reads it.
type ModerationDecision struct {
	TargetKind string     `json:"target_kind"`
	TargetID   uuid.UUID  `json:"target_id"`
	ItemID     *uuid.UUID `json:"item_id,omitempty"`
	// Hidden: the content is still hidden; only then can it be contested.
	Hidden    bool      `json:"hidden"`
	Reason    string    `json:"reason"`
	Ground    *string   `json:"ground,omitempty"`
	Excerpt   string    `json:"excerpt"`
	DecidedAt time.Time `json:"decided_at"`
	// Appeal: the latest appeal of the author on this content.
	Appeal *Appeal `json:"appeal,omitempty"`
}
