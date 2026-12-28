package testutil

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// MockStore methods of the accounts (P4-0); an unset XxxFn answers store.ErrNotFound.

// fixtureRoles are the roles of the accounts of the fixtures; any other account is a member.
var fixtureRoles = map[uuid.UUID]string{
	AdminID:       model.RoleAdmin,
	ContributorID: model.RoleContributor,
	ModeratorID:   model.RoleModerator,
}

// SessionState: unset, the account exists, is enabled, has no terms to accept
// and holds the role of its fixture (AdminToken, ModeratorToken,
// ContributorToken; any other account is a member). A test of what the server
// reads of an account at each request sets SessionStateFn (audits S-022, S-026).
func (m *MockStore) SessionState(ctx context.Context, userID uuid.UUID) (*model.SessionState, error) {
	if m.SessionStateFn != nil {
		return m.SessionStateFn(ctx, userID)
	}
	role, ok := fixtureRoles[userID]
	if !ok {
		role = model.RoleUser
	}
	return &model.SessionState{Role: role}, nil
}

func (m *MockStore) GetUserPasswordHash(ctx context.Context, id uuid.UUID) (string, error) {
	if m.GetUserPasswordHashFn != nil {
		return m.GetUserPasswordHashFn(ctx, id)
	}
	return "", store.ErrNotFound
}

func (m *MockStore) ListUsers(ctx context.Context, pg model.Pagination) ([]model.User, int, error) {
	if m.ListUsersFn != nil {
		return m.ListUsersFn(ctx, pg)
	}
	return nil, 0, store.ErrNotFound
}

func (m *MockStore) UpdateUser(ctx context.Context, id uuid.UUID, in model.UserUpdate) (*model.User, error) {
	if m.UpdateUserFn != nil {
		return m.UpdateUserFn(ctx, id, in)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) UpdateProfile(ctx context.Context, id uuid.UUID, in model.ProfileUpdate) (*model.User, error) {
	if m.UpdateProfileFn != nil {
		return m.UpdateProfileFn(ctx, id, in)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) SetPassword(ctx context.Context, id uuid.UUID, passwordHash string) error {
	if m.SetPasswordFn != nil {
		return m.SetPasswordFn(ctx, id, passwordHash)
	}
	return store.ErrNotFound
}

func (m *MockStore) CreateInvitation(ctx context.Context, tokenHash string, createdBy uuid.UUID, role, note string, expiresAt time.Time) (*model.Invitation, error) {
	if m.CreateInvitationFn != nil {
		return m.CreateInvitationFn(ctx, tokenHash, createdBy, role, note, expiresAt)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) GetInvitation(ctx context.Context, id uuid.UUID) (*model.Invitation, error) {
	if m.GetInvitationFn != nil {
		return m.GetInvitationFn(ctx, id)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) ListInvitations(ctx context.Context, createdBy *uuid.UUID) ([]model.Invitation, error) {
	if m.ListInvitationsFn != nil {
		return m.ListInvitationsFn(ctx, createdBy)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) DeleteInvitation(ctx context.Context, id uuid.UUID) error {
	if m.DeleteInvitationFn != nil {
		return m.DeleteInvitationFn(ctx, id)
	}
	return store.ErrNotFound
}

func (m *MockStore) CheckInvitation(ctx context.Context, tokenHash string) (time.Time, error) {
	if m.CheckInvitationFn != nil {
		return m.CheckInvitationFn(ctx, tokenHash)
	}
	return time.Time{}, store.ErrNotFound
}

func (m *MockStore) RegisterWithInvitation(ctx context.Context, tokenHash, username, email, passwordHash string, termsVersion *int, offlineCopy bool) (*model.User, error) {
	if m.RegisterWithInvitationFn != nil {
		return m.RegisterWithInvitationFn(ctx, tokenHash, username, email, passwordHash, termsVersion, offlineCopy)
	}
	return nil, store.ErrNotFound
}

func (m *MockStore) SetOfflineCopy(ctx context.Context, id uuid.UUID, enabled bool) error {
	if m.SetOfflineCopyFn != nil {
		return m.SetOfflineCopyFn(ctx, id, enabled)
	}
	return store.ErrNotFound
}

func (m *MockStore) CreatePasswordReset(ctx context.Context, userID uuid.UUID, tokenHash string, createdBy uuid.UUID, expiresAt time.Time) error {
	if m.CreatePasswordResetFn != nil {
		return m.CreatePasswordResetFn(ctx, userID, tokenHash, createdBy, expiresAt)
	}
	return store.ErrNotFound
}

func (m *MockStore) ResetPassword(ctx context.Context, tokenHash, passwordHash string) (uuid.UUID, error) {
	if m.ResetPasswordFn != nil {
		return m.ResetPasswordFn(ctx, tokenHash, passwordHash)
	}
	return uuid.Nil, store.ErrNotFound
}

func (m *MockStore) ChangeEmail(ctx context.Context, id uuid.UUID, email string) (*model.User, string, error) {
	if m.ChangeEmailFn != nil {
		return m.ChangeEmailFn(ctx, id, email)
	}
	return nil, "", store.ErrNotFound
}

func (m *MockStore) ExportAccount(ctx context.Context, id uuid.UUID, out store.AccountWriter) error {
	if m.ExportAccountFn != nil {
		return m.ExportAccountFn(ctx, id, out)
	}
	return store.ErrNotFound
}

func (m *MockStore) DeleteAccount(ctx context.Context, id uuid.UUID, erase, byAdmin bool) error {
	if m.DeleteAccountFn != nil {
		return m.DeleteAccountFn(ctx, id, erase, byAdmin)
	}
	return store.ErrNotFound
}

func (m *MockStore) ReleaseUsername(ctx context.Context, username string) error {
	if m.ReleaseUsernameFn != nil {
		return m.ReleaseUsernameFn(ctx, username)
	}
	return store.ErrNotFound
}
