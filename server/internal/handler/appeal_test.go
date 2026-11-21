package handler_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
	"golang.org/x/crypto/bcrypt"
)

// Exposé des motifs et contestation d'un masquage (Phase 8, lot 4b ; DSA art. 17 et 20).

func TestModerationDecisionAndAppeal(t *testing.T) {
	target := uuid.New()
	ground := model.GroundTerms
	hidden := true
	var created struct {
		kind    string
		target  uuid.UUID
		author  uuid.UUID
		message string
	}
	mock := &testutil.MockStore{
		ModerationDecisionOfFn: func(_ context.Context, kind string, id, author uuid.UUID) (*model.ModerationDecision, error) {
			if id != target || author != testutil.UserID {
				return nil, store.ErrNotFound
			}
			return &model.ModerationDecision{TargetKind: kind, TargetID: id, Hidden: hidden, Reason: "Propos injurieux",
				Ground: &ground, Excerpt: "…", DecidedAt: time.Now()}, nil
		},
		CreateAppealFn: func(_ context.Context, kind string, id, author uuid.UUID, message string) (*model.Appeal, error) {
			created.kind, created.target, created.author, created.message = kind, id, author, message
			return &model.Appeal{ID: uuid.New(), TargetKind: kind, TargetID: id, Message: message, Status: model.AppealOpen}, nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	path := "/api/v1/me/moderation/review/" + target.String()

	status, _, raw := callJSON(t, srv, "GET", path, testutil.UserToken(), nil)
	var d model.ModerationDecision
	_ = json.Unmarshal(raw, &d)
	if status != http.StatusOK || d.Reason != "Propos injurieux" || d.Ground == nil || *d.Ground != model.GroundTerms {
		t.Fatalf("decision: %d %s", status, raw)
	}
	message := model.AppealCreate{Message: "  Mon avis critiquait le livre, pas son auteur.  "}
	if status, _, raw := callJSON(t, srv, "POST", path+"/appeal", testutil.UserToken(), message); status != http.StatusCreated ||
		created.kind != "review" || created.author != testutil.UserID || created.message != "Mon avis critiquait le livre, pas son auteur." {
		t.Fatalf("appeal: %d %s (%+v)", status, raw, created)
	}

	for _, c := range []struct {
		name, method, path, token string
		body                      any
		status                    int
		code                      string
	}{
		{"décision sans jeton", "GET", path, "", nil, 401, "unauthorized"},
		{"décision d'un autre", "GET", path, testutil.ModeratorToken(), nil, 404, "not_found"},
		{"sorte inconnue", "GET", "/api/v1/me/moderation/collection/" + target.String(), testutil.UserToken(), nil, 400, "bad_request"},
		{"identifiant invalide", "GET", "/api/v1/me/moderation/review/x", testutil.UserToken(), nil, 400, "bad_request"},
		{"contester sans jeton", "POST", path + "/appeal", "", message, 401, "unauthorized"},
		{"contester le contenu d'un autre", "POST", path + "/appeal", testutil.ModeratorToken(), message, 404, "not_found"},
		{"message trop court", "POST", path + "/appeal", testutil.UserToken(), model.AppealCreate{Message: "Non."}, 422, "validation_error"},
		{"message trop long", "POST", path + "/appeal", testutil.UserToken(), model.AppealCreate{Message: strings.Repeat("a", 2001)}, 422, "validation_error"},
		{"JSON invalide", "POST", path + "/appeal", testutil.UserToken(), "x", 400, "bad_request"},
		{"contester : sorte inconnue", "POST", "/api/v1/me/moderation/collection/" + target.String() + "/appeal", testutil.UserToken(), message, 400, "bad_request"},
		{"contester : identifiant invalide", "POST", "/api/v1/me/moderation/review/x/appeal", testutil.UserToken(), message, 400, "bad_request"},
	} {
		if status, code, raw := callJSON(t, srv, c.method, c.path, c.token, c.body); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}

	mock.CreateAppealFn = func(context.Context, string, uuid.UUID, uuid.UUID, string) (*model.Appeal, error) {
		return nil, store.ErrConflict
	}
	if status, code, raw := callJSON(t, srv, "POST", path+"/appeal", testutil.UserToken(), message); status != 409 || code != "appeal_exists" {
		t.Errorf("second appeal: %d %s", status, raw)
	}
	hidden = false
	if status, code, raw := callJSON(t, srv, "POST", path+"/appeal", testutil.UserToken(), message); status != 409 || code != "appeal_state" {
		t.Errorf("appeal of a restored content: %d %s", status, raw)
	}
	mock.ModerationDecisionOfFn = func(context.Context, string, uuid.UUID, uuid.UUID) (*model.ModerationDecision, error) {
		return nil, errors.New("database down")
	}
	if status, code, raw := callJSON(t, srv, "GET", path, testutil.UserToken(), nil); status != 500 || code != "internal" {
		t.Errorf("store failure: %d %s", status, raw)
	}
}

func TestDecideAppeal(t *testing.T) {
	appeal := uuid.New()
	var notified []string
	var decided model.AppealDecision
	hiddenBy := testutil.ModeratorID
	mock := &testutil.MockStore{
		GetAppealFn: func(_ context.Context, id uuid.UUID) (*model.Appeal, error) {
			switch id {
			case appeal:
				return &model.Appeal{ID: id, TargetKind: "comment", TargetID: moderatedCommentID, AuthorID: authorID, HiddenBy: hiddenBy,
					Status: model.AppealOpen}, nil
			case testutil.ModeratorID: // une contestation du modérateur lui-même
				return &model.Appeal{ID: id, AuthorID: testutil.ModeratorID, Status: model.AppealOpen}, nil
			}
			return nil, store.ErrNotFound
		},
		DecideAppealFn: func(_ context.Context, id, _ uuid.UUID, in model.AppealDecision) (*model.Appeal, error) {
			decided = in
			return &model.Appeal{ID: id, Status: in.Outcome, Decision: &in.Decision}, nil
		},
		ListAppealsFn: func(_ context.Context, status string, _ model.Pagination) ([]model.Appeal, int, error) {
			return []model.Appeal{{ID: appeal, Status: status}}, 1, nil
		},
		CreateNotificationsFn: func(_ context.Context, users []uuid.UUID, kind string, payload any) error {
			p, _ := payload.(map[string]any)
			if len(users) != 1 || users[0] != authorID || p["target_kind"] != "comment" || p["decision"] == "" {
				t.Errorf("notification: %v %s %v", users, kind, p)
			}
			notified = append(notified, kind)
			return nil
		},
	}
	srv := testutil.NewTestServer(mock)
	defer srv.Close()
	path := "/api/v1/moderation/appeals/" + appeal.String() + "/decide"
	overturn := model.AppealDecision{Outcome: model.AppealOverturned, Decision: "  Critique du livre, pas de l'auteur.  "}

	if status, _, raw := callJSON(t, srv, "GET", "/api/v1/moderation/appeals?status=open", testutil.ModeratorToken(), nil); status != 200 ||
		!strings.Contains(string(raw), `"status":"open"`) {
		t.Fatalf("list: %d %s", status, raw)
	}
	// Un autre modérateur que celui qui a masqué : l'admin.
	if status, _, raw := callJSON(t, srv, "POST", path, testutil.AdminToken(), overturn); status != 200 || decided.Decision != "Critique du livre, pas de l'auteur." {
		t.Fatalf("overturn: %d %s", status, raw)
	}
	// Le modérateur qui a masqué ne décide pas de la contestation...
	if status, code, raw := callJSON(t, srv, "POST", path, testutil.ModeratorToken(), overturn); status != 403 || code != "own_decision" {
		t.Errorf("own hide: %d %s", status, raw)
	}
	// ... sauf un admin : sur une petite instance, souvent le seul à modérer.
	hiddenBy = testutil.AdminID
	uphold := model.AppealDecision{Outcome: model.AppealUpheld, Decision: "Les propos visent bien l'auteur."}
	if status, _, raw := callJSON(t, srv, "POST", path, testutil.AdminToken(), uphold); status != 200 {
		t.Errorf("admin on own hide: %d %s", status, raw)
	}
	if strings.Join(notified, ",") != model.NotifyAppealOverturned+","+model.NotifyAppealUpheld {
		t.Errorf("notifications: %v", notified)
	}

	for _, c := range []struct {
		name, method, path, token string
		body                      any
		status                    int
		code                      string
	}{
		{"liste sans jeton", "GET", "/api/v1/moderation/appeals", "", nil, 401, "unauthorized"},
		{"liste par un membre", "GET", "/api/v1/moderation/appeals", testutil.UserToken(), nil, 403, "forbidden"},
		{"état inconnu", "GET", "/api/v1/moderation/appeals?status=lost", testutil.ModeratorToken(), nil, 400, "bad_request"},
		{"décision sans jeton", "POST", path, "", uphold, 401, "unauthorized"},
		{"décision par un membre", "POST", path, testutil.UserToken(), uphold, 403, "forbidden"},
		{"sa propre contestation", "POST", "/api/v1/moderation/appeals/" + testutil.ModeratorID.String() + "/decide", testutil.ModeratorToken(), uphold, 403, "own_content"},
		{"contestation inconnue", "POST", "/api/v1/moderation/appeals/" + uuid.NewString() + "/decide", testutil.AdminToken(), uphold, 404, "not_found"},
		{"identifiant invalide", "POST", "/api/v1/moderation/appeals/x/decide", testutil.AdminToken(), uphold, 400, "bad_request"},
		{"JSON invalide", "POST", path, testutil.AdminToken(), "x", 400, "bad_request"},
		{"issue inconnue", "POST", path, testutil.AdminToken(), model.AppealDecision{Outcome: "maybe", Decision: "x"}, 422, "validation_error"},
		{"sans motifs", "POST", path, testutil.AdminToken(), model.AppealDecision{Outcome: model.AppealUpheld, Decision: "  "}, 422, "validation_error"},
		{"motifs trop longs", "POST", path, testutil.AdminToken(), model.AppealDecision{Outcome: model.AppealUpheld, Decision: strings.Repeat("a", 2001)}, 422, "validation_error"},
	} {
		if status, code, raw := callJSON(t, srv, c.method, c.path, c.token, c.body); status != c.status || code != c.code {
			t.Errorf("%s: %d %s", c.name, status, raw)
		}
	}

	for err, code := range map[error]string{store.ErrConflict: "appeal_state", store.ErrNotHidden: "moderation_state"} {
		mock.DecideAppealFn = func(context.Context, uuid.UUID, uuid.UUID, model.AppealDecision) (*model.Appeal, error) {
			return nil, err
		}
		if status, got, raw := callJSON(t, srv, "POST", path, testutil.AdminToken(), uphold); status != 409 || got != code {
			t.Errorf("%v: %d %s", err, status, raw)
		}
	}
	mock.ListAppealsFn = func(context.Context, string, model.Pagination) ([]model.Appeal, int, error) {
		return nil, 0, errors.New("database down")
	}
	if status, code, raw := callJSON(t, srv, "GET", "/api/v1/moderation/appeals", testutil.AdminToken(), nil); status != 500 || code != "internal" {
		t.Errorf("store failure: %d %s", status, raw)
	}
}

func TestModerationCountsAppeals(t *testing.T) {
	srv := testutil.NewTestServer(&testutil.MockStore{
		CountOpenAppealsFn: func(context.Context) (int, error) { return 3, nil },
	})
	defer srv.Close()
	status, _, raw := callJSON(t, srv, "GET", "/api/v1/moderation/count", testutil.ModeratorToken(), nil)
	if status != 200 || !strings.Contains(string(raw), `"open_appeals":3`) {
		t.Errorf("count: %d %s", status, raw)
	}
}

// Le titulaire d'un compte désactivé lit le motif à la connexion, une fois son mot de passe vérifié, jamais avant.
func TestLoginTellsWhyTheAccountIsDisabled(t *testing.T) {
	hash, _ := bcrypt.GenerateFromPassword([]byte("secret"), bcrypt.MinCost)
	reason, at := "Harcèlement répété de plusieurs membres.", time.Now()
	srv := testutil.NewTestServer(&testutil.MockStore{
		GetUserByUsernameFn: func(context.Context, string) (*model.User, string, error) {
			u := testutil.RegularUser()
			u.DisabledAt, u.DisabledReason = &at, &reason
			return u, string(hash), nil
		},
	})
	defer srv.Close()
	status, code, raw := callJSON(t, srv, "POST", "/api/v1/auth/login", "", model.LoginRequest{Username: "user", Password: "secret"})
	var body model.APIError
	_ = json.Unmarshal(raw, &body)
	details, _ := body.Details.(map[string]any)
	if status != 401 || code != "account_disabled" || details["reason"] != reason {
		t.Errorf("disabled login: %d %s", status, raw)
	}
	if status, code, raw := callJSON(t, srv, "POST", "/api/v1/auth/login", "", model.LoginRequest{Username: "user", Password: "wrong"}); status != 401 ||
		code != "unauthorized" || strings.Contains(string(raw), "Harcèlement") {
		t.Errorf("wrong password: %d %s", status, raw)
	}
}
