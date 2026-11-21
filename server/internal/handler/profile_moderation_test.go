package handler_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// Profil signalable et mis à l'écart de façon réversible (Phase 8, lot 4c ; décision du 2026-11-21).

// profileOf answers GetUserByID: shinsaber's profile, visible to members, with a presentation.
func profileOf(visibility string, disabled bool) func(context.Context, uuid.UUID) (*model.User, error) {
	return func(_ context.Context, id uuid.UUID) (*model.User, error) {
		if id != testutil.UserID && id != testutil.ModeratorID {
			return nil, store.ErrNotFound
		}
		bio := "Je déteste les gens de ce site."
		u := &model.User{ID: id, Username: "membre", Role: model.RoleUser, Bio: &bio, ProfileVisibility: visibility}
		if disabled {
			at := time.Now()
			u.DisabledAt = &at
		}
		return u, nil
	}
}

func TestReportAProfile(t *testing.T) {
	var reported model.ReportCreate
	mock := &testutil.MockStore{
		GetUserByIDFn: profileOf("members", false),
		GetUserByUsernameFn: func(_ context.Context, username string) (*model.User, string, error) {
			switch username {
			case "membre":
				return &model.User{ID: testutil.UserID, Username: username}, "", nil
			case "modo":
				return &model.User{ID: testutil.ModeratorID, Username: username}, "", nil
			}
			return nil, "", store.ErrNotFound
		},
		CreateReportFn: func(_ context.Context, _ uuid.UUID, in model.ReportCreate) (*model.Report, error) {
			reported = in
			return &model.Report{ID: uuid.New(), TargetKind: in.TargetKind, TargetID: in.TargetID, Reason: in.Reason}, nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	// Désigné par son nom : l'identifiant d'un compte n'est jamais public.
	report := model.ReportCreate{TargetKind: model.ReportTargetProfile, Username: "membre", Reason: "harassment"}
	if status, _, raw := callJSON(t, srv, "POST", "/api/v1/reports", testutil.ModeratorToken(), report); status != http.StatusCreated ||
		reported.TargetKind != model.ReportTargetProfile || reported.TargetID != testutil.UserID {
		t.Fatalf("report a profile: %d %s", status, raw)
	}
	if status, code, raw := callJSON(t, srv, "POST", "/api/v1/reports", testutil.UserToken(), report); status != 403 || code != "own_content" {
		t.Errorf("own profile: %d %s", status, raw)
	}
	unknown := report
	unknown.Username = "personne"
	if status, code, raw := callJSON(t, srv, "POST", "/api/v1/reports", testutil.ModeratorToken(), unknown); status != 404 || code != "not_found" {
		t.Errorf("unknown username: %d %s", status, raw)
	}
	// Ce que le lecteur ne voit pas ne se signale pas : profil privé, compte désactivé, profil vide (ou masqué).
	for name, fn := range map[string]func(context.Context, uuid.UUID) (*model.User, error){
		"privé":     profileOf("private", false),
		"désactivé": profileOf("members", true),
		"sans texte": func(_ context.Context, id uuid.UUID) (*model.User, error) {
			return &model.User{ID: id, ProfileVisibility: "public"}, nil
		},
	} {
		mock.GetUserByIDFn = fn
		if status, code, raw := callJSON(t, srv, "POST", "/api/v1/reports", testutil.ModeratorToken(), report); status != 404 || code != "not_found" {
			t.Errorf("%s: %d %s", name, status, raw)
		}
	}
}

func TestModerateAProfile(t *testing.T) {
	var actions []string
	var notified []string
	mock := &testutil.MockStore{
		GetUserByIDFn: profileOf("members", false),
		ModerateFn: func(_ context.Context, kind string, target, _ uuid.UUID, action, _, ground string) (*model.ModerationResult, error) {
			if kind != model.ReportTargetProfile || target != testutil.UserID {
				t.Errorf("moderate %s %s", kind, target)
			}
			actions = append(actions, action+":"+ground)
			return &model.ModerationResult{AuthorID: target}, nil
		},
		CreateNotificationsFn: func(_ context.Context, users []uuid.UUID, kind string, payload any) error {
			p, _ := payload.(map[string]any)
			if len(users) != 1 || users[0] != testutil.UserID || p["target_kind"] != "profile" || p["item_id"] != nil {
				t.Errorf("notification %s: %v %v", kind, users, p)
			}
			notified = append(notified, kind)
			return nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	base := "/api/v1/moderation/profiles/" + testutil.UserID.String()
	hide := model.ModerationActionBody{Reason: "Présentation injurieuse", Ground: model.GroundTerms}
	for _, c := range []struct {
		name, path, token string
		body              any
		status            int
		code              string
	}{
		{"masquer", base + "/hide", testutil.ModeratorToken(), hide, 204, ""},
		{"rétablir", base + "/restore", testutil.AdminToken(), nil, 204, ""},
		{"classer", base + "/dismiss", testutil.ModeratorToken(), nil, 204, ""},
		{"masquer sans fondement", base + "/hide", testutil.ModeratorToken(), model.ModerationActionBody{Reason: "x"}, 422, "validation_error"},
		{"masquer : membre", base + "/hide", testutil.UserToken(), hide, 403, "forbidden"},
		{"rétablir : sans jeton", base + "/restore", "", nil, 401, "unauthorized"},
		{"classer : membre", base + "/dismiss", testutil.UserToken(), nil, 403, "forbidden"},
		{"son propre profil", "/api/v1/moderation/profiles/" + testutil.ModeratorID.String() + "/hide", testutil.ModeratorToken(), hide, 403, "own_content"},
		{"compte inconnu", "/api/v1/moderation/profiles/" + uuid.NewString() + "/hide", testutil.ModeratorToken(), hide, 404, "not_found"},
		{"rétablir : compte inconnu", "/api/v1/moderation/profiles/" + uuid.NewString() + "/restore", testutil.AdminToken(), nil, 404, "not_found"},
		{"classer : identifiant invalide", "/api/v1/moderation/profiles/x/dismiss", testutil.ModeratorToken(), nil, 400, "bad_request"},
	} {
		if status, code, raw := callJSON(t, srv, "POST", c.path, c.token, c.body); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}
	if len(actions) != 3 || actions[0] != "hide:terms" || actions[1] != "restore:" {
		t.Errorf("actions: %v", actions)
	}
	if len(notified) != 2 || notified[0] != model.NotifyProfileHidden || notified[1] != model.NotifyProfileRestored {
		t.Errorf("notifications: %v", notified)
	}
	mock.ModerateFn = func(context.Context, string, uuid.UUID, uuid.UUID, string, string, string) (*model.ModerationResult, error) {
		return nil, store.ErrConflict
	}
	if status, code, raw := callJSON(t, srv, "POST", base+"/restore", testutil.AdminToken(), nil); status != 409 || code != "moderation_state" {
		t.Errorf("restore a visible profile: %d %s", status, raw)
	}
}

// Le titulaire d'un profil masqué voit sa copie mise à l'écart, et pourquoi ; personne d'autre.
func TestHiddenProfileShownToItsHolder(t *testing.T) {
	name, reason := "Le Furieux", "Présentation injurieuse"
	at := time.Date(2026, 11, 21, 10, 0, 0, 0, time.UTC)
	mock := &testutil.MockStore{
		GetUserByIDFn: func(_ context.Context, id uuid.UUID) (*model.User, error) {
			u := testutil.RegularUser()
			u.ID = id
			return u, nil
		},
		HiddenProfileFn: func(_ context.Context, id uuid.UUID) (*model.HiddenProfile, error) {
			if id != testutil.UserID {
				return nil, store.ErrNotFound
			}
			return &model.HiddenProfile{DisplayName: &name, Reason: reason, HiddenAt: at}, nil
		},
		UpdateProfileFn: func(_ context.Context, id uuid.UUID, _ model.ProfileUpdate) (*model.User, error) {
			u := testutil.RegularUser()
			u.ID = id
			return u, nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	for _, c := range []struct{ method, path string }{{"GET", "/api/v1/auth/me"}, {"PUT", "/api/v1/me/profile"}} {
		var body any
		if c.method == "PUT" {
			body = model.ProfileUpdate{DisplayName: "Le Calme", ProfileVisibility: "members"}
		}
		status, _, raw := callJSON(t, srv, c.method, c.path, testutil.UserToken(), body)
		var u model.User
		_ = json.Unmarshal(raw, &u)
		if status != 200 || u.DisplayName == nil || *u.DisplayName != name || u.ProfileHidden == nil || u.ProfileHidden.Reason != reason {
			t.Errorf("%s %s: %d %s", c.method, c.path, status, raw)
		}
	}
	status, _, raw := callJSON(t, srv, "GET", "/api/v1/auth/me", testutil.AdminToken(), nil)
	var other model.User
	_ = json.Unmarshal(raw, &other)
	if status != 200 || other.ProfileHidden != nil {
		t.Errorf("a profile that is not hidden: %d %s", status, raw)
	}
	mock.HiddenProfileFn = func(context.Context, uuid.UUID) (*model.HiddenProfile, error) {
		return nil, errors.New("database down")
	}
	if status, code, raw := callJSON(t, srv, "GET", "/api/v1/auth/me", testutil.UserToken(), nil); status != 500 || code != "internal" {
		t.Errorf("store failure: %d %s", status, raw)
	}
}
