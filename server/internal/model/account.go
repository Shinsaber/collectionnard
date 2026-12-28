package model

import (
	"time"

	"github.com/google/uuid"
)

// MinPasswordLength is the minimum length of a password (create-user, register, reset, change).
const MinPasswordLength = 8

// Roles of an account.
const (
	RoleAdmin = "admin"
	RoleUser  = "user"
)

// SessionState is what the server reads of an account at each authenticated
// request, rather than trusting the access token until it expires (audits S-022
// and S-026, decisions of the maintainer of 2026-12-22): the role, whether the
// account is disabled, the date before which its tokens are refused (a new
// password), and whether it has terms to accept before it writes again.
type SessionState struct {
	Role         string
	Disabled     bool
	ValidAfter   *time.Time
	TermsPending bool
}

// UserUpdate is the change of an account by an admin (PUT /users/{id}); nil = unchanged.
type UserUpdate struct {
	Role     *string `json:"role,omitempty"`
	Disabled *bool   `json:"disabled,omitempty"`
	// DisabledReason: required to disable (Phase 8, lot 4b), shown to the holder at login.
	DisabledReason *string `json:"disabled_reason,omitempty"`
}

// ProfileUpdate replaces the profile of the current user (PUT /me/profile); "" clears a field.
type ProfileUpdate struct {
	DisplayName string `json:"display_name"`
	Bio         string `json:"bio"`
	Avatar      string `json:"avatar"`
	// ProfileVisibility: empty = private.
	ProfileVisibility string `json:"profile_visibility"`
	// AcceptsRecommendations: absent = true.
	AcceptsRecommendations *bool `json:"accepts_recommendations,omitempty"`
}

// PasswordChange is the body of PUT /me/password.
type PasswordChange struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

// Invitation states (Invitation.Status).
const (
	InvitationPending = "pending"
	InvitationUsed    = "used"
	InvitationExpired = "expired"
)

// Invitation lets someone create an account (docs/decisions.md § 5, P4-0). Its token is
// only returned once, at creation (InvitationCreated).
type Invitation struct {
	ID                uuid.UUID  `json:"id"`
	Role              string     `json:"role"`
	Note              *string    `json:"note,omitempty"`
	CreatedBy         *uuid.UUID `json:"created_by,omitempty"`
	CreatedByUsername string     `json:"created_by_username,omitempty"`
	ExpiresAt         time.Time  `json:"expires_at"`
	Status            string     `json:"status"`
	UsedAt            *time.Time `json:"used_at,omitempty"`
	UsedByUsername    string     `json:"used_by_username,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
}

// InvitationCreate is the body of POST /invitations.
type InvitationCreate struct {
	Role          string `json:"role"`
	Note          string `json:"note"`
	ExpiresInDays int    `json:"expires_in_days"`
}

// InvitationCreated answers POST /invitations: the token is shown this once.
type InvitationCreated struct {
	Invitation Invitation `json:"invitation"`
	Token      string     `json:"token"`
}

// InvitationCheck answers GET /auth/invitation.
type InvitationCheck struct {
	Valid     bool       `json:"valid"`
	ExpiresAt *time.Time `json:"expires_at,omitempty"`
}

// RegisterRequest is the body of POST /auth/register.
type RegisterRequest struct {
	Token    string `json:"token"`
	Username string `json:"username"`
	Email    string `json:"email"`
	Password string `json:"password"`
	// TermsVersion accepts the terms of use; required once a version is published.
	TermsVersion *int `json:"terms_version,omitempty"`
	// OfflineCopy asks for the offline copy of the collections (audit C-029).
	OfflineCopy bool `json:"offline_copy,omitempty"`
}

// OfflineCopySetting is the body of PUT /me/offline.
type OfflineCopySetting struct {
	Enabled *bool `json:"enabled"`
}

// ResetLink answers POST /users/{id}/reset-link: the token is shown this once.
type ResetLink struct {
	Token     string    `json:"token"`
	ExpiresAt time.Time `json:"expires_at"`
}

// ResetPasswordRequest is the body of POST /auth/reset-password.
type ResetPasswordRequest struct {
	Token    string `json:"token"`
	Password string `json:"password"`
}

// AccountFormat is the format of the export of an account (GET /me/export, Phase 8).
const AccountFormat = "collectionnard.account"

// EmailChange is the body of PUT /me/email.
type EmailChange struct {
	Email           string `json:"email"`
	CurrentPassword string `json:"current_password"`
}

// AccountDeletion is the body of DELETE /me: the password, and whether the
// reviews, comments and articles are erased (true) or anonymised (false).
type AccountDeletion struct {
	Password           string `json:"password"`
	EraseContributions bool   `json:"erase_contributions"`
}
