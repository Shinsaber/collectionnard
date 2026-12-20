package model

import "time"

// Reported and hidden profiles (Phase 8, lot 4c; the maintainer's decision of 2026-11-21: set aside, reversibly).
const (
	ReportTargetProfile = "profile"

	NotifyProfileHidden   = "profile_hidden"
	NotifyProfileRestored = "profile_restored"
)

// HiddenProfile is the public part of a profile set aside by the moderation: nobody else reads it; its holder still
// sees and edits it, and restoring the profile puts it back.
type HiddenProfile struct {
	DisplayName *string
	Bio         *string
	Avatar      *string
	Reason      string
	HiddenAt    time.Time
}

// ProfileHidden tells the holder of a hidden profile why (GET /auth/me, PUT /me/profile and sign-in answers).
type ProfileHidden struct {
	Reason   string    `json:"reason"`
	HiddenAt time.Time `json:"hidden_at"`
}

// Overlay shows the holder their profile as set aside, and why it is hidden.
func (h *HiddenProfile) Overlay(u *User) {
	u.DisplayName, u.Bio, u.Avatar = h.DisplayName, h.Bio, h.Avatar
	u.ProfileHidden = &ProfileHidden{Reason: h.Reason, HiddenAt: h.HiddenAt}
}
