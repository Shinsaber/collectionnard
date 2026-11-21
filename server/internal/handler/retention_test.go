package handler_test

import (
	"context"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// Conservation (Phase 8, lot 3) : la tâche applique les durées de la décision 7 à la base et aux journaux de
// LOG_DIR ; un échec de l'une ne retient pas l'autre.
func TestRunRetention(t *testing.T) {
	cfg := testutil.TestConfig()
	cfg.LogDir = t.TempDir()
	cfg.LogRetention = 183 * 24 * time.Hour
	old := time.Now().Add(-200 * 24 * time.Hour)
	for _, name := range []string{"server-old.log", "server-today.log"} {
		path := filepath.Join(cfg.LogDir, name)
		if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		if name == "server-old.log" {
			_ = os.Chtimes(path, old, old)
		}
	}
	var mu sync.Mutex
	var calls []time.Time
	mock := &testutil.MockStore{
		PurgeExpiredFn: func(_ context.Context, now time.Time) (map[string]int64, error) {
			mu.Lock()
			defer mu.Unlock()
			calls = append(calls, now)
			if len(calls) == 1 {
				return nil, errors.New("database down")
			}
			return map[string]int64{"notifications_read": 3}, nil
		},
	}
	h := testutil.NewTestHandlerWithConfig(mock, cfg)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { h.RunRetention(ctx, 10*time.Millisecond); close(done) }()

	deadline := time.Now().Add(3 * time.Second)
	for {
		mu.Lock()
		n := len(calls)
		mu.Unlock()
		if _, err := os.Stat(filepath.Join(cfg.LogDir, "server-old.log")); os.IsNotExist(err) && n >= 2 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("after %d passes, the old log is still there", n)
		}
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Error("RunRetention did not stop with the context")
	}
	if _, err := os.Stat(filepath.Join(cfg.LogDir, "server-today.log")); err != nil {
		t.Errorf("a recent log was removed: %v", err)
	}
	mu.Lock()
	defer mu.Unlock()
	if time.Since(calls[0]) > time.Minute {
		t.Errorf("the purge must run at the present time, got %s", calls[0])
	}
}

// Décision 6 : ce qu'un membre rend public laisse une trace d'identification (compte, opération, contenu,
// adresse IP) ; une trace qui ne s'écrit pas ne fait pas échouer la requête.
func TestContentLeavesATrace(t *testing.T) {
	var mu sync.Mutex
	var traces []model.Trace
	fail := false
	mock := &testutil.MockStore{
		RecordTraceFn: func(_ context.Context, tr model.Trace) error {
			mu.Lock()
			defer mu.Unlock()
			if fail {
				return errors.New("database down")
			}
			traces = append(traces, tr)
			return nil
		},
		UpdateProfileFn: func(_ context.Context, id uuid.UUID, _ model.ProfileUpdate) (*model.User, error) {
			return &model.User{ID: id, Username: "camille"}, nil
		},
		RegisterWithInvitationFn: func(_ context.Context, _, username, email, _ string, _ *int) (*model.User, error) {
			if username == "pris" {
				return nil, store.ErrConflict
			}
			return &model.User{ID: testutil.UserID, Username: username, Email: email, Role: model.RoleUser}, nil
		},
	}
	noTokens(mock)
	srv := testutil.NewTestServer(mock)
	defer srv.Close()

	if status, _, raw := callJSON(t, srv, "PUT", "/api/v1/me/profile", testutil.UserToken(), model.ProfileUpdate{Bio: "Collectionne."}); status != http.StatusOK {
		t.Fatalf("profile: %d %s", status, raw)
	}
	register := func(name string) int {
		status, _, _ := callJSON(t, srv, "POST", "/api/v1/auth/register", "",
			model.RegisterRequest{Token: "tok", Username: name, Email: name + "@example.org", Password: "longenough"})
		return status
	}
	if status := register("camille"); status != http.StatusOK {
		t.Fatalf("register: %d", status)
	}
	if status := register("pris"); status != http.StatusConflict {
		t.Fatalf("refused register: %d", status)
	}
	mu.Lock()
	got := append([]model.Trace(nil), traces...)
	mu.Unlock()
	want := []model.Trace{
		{UserID: testutil.UserID, Operation: model.TraceProfile, ContentRef: testutil.UserID.String(), IP: "127.0.0.1"},
		{UserID: testutil.UserID, Operation: model.TraceAccount, ContentRef: testutil.UserID.String(), IP: "127.0.0.1"},
	}
	if len(got) != len(want) || got[0] != want[0] || got[1] != want[1] {
		t.Errorf("traces: %+v, want %+v (a refused request leaves none)", got, want)
	}

	mu.Lock()
	fail = true
	mu.Unlock()
	if status, _, raw := callJSON(t, srv, "PUT", "/api/v1/me/profile", testutil.UserToken(), model.ProfileUpdate{}); status != http.StatusOK {
		t.Errorf("a trace that fails must not fail the request: %d %s", status, raw)
	}
}
