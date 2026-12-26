// Command colec-server is the Collectionnard API: `serve` (default) starts the HTTP
// server; `migrate`, `seed`, `install-domain`, `create-user` and `hash-password` are
// the operating subcommands (cmd.go). Configuration comes from the environment (config).
package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/shinsaber/colec/config"
	"github.com/shinsaber/colec/internal/dbmigrate"
	"github.com/shinsaber/colec/internal/handler"
	"github.com/shinsaber/colec/internal/logfile"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/store"
)

// refreshTokenPurgeInterval is how often expired refresh tokens are deleted.
const refreshTokenPurgeInterval = time.Hour

// shutdownTimeout is how long the server waits for the requests in flight once told to stop.
const shutdownTimeout = 10 * time.Second

const usage = `usage: colec-server [serve|migrate|seed|install-domain|create-user|hash-password]

  serve    (default) start the HTTP API
  migrate  apply pending SQL migrations (MIGRATIONS_DIR), then the seed if
           SEED_ON_EMPTY=true and the users table is empty (SEED_FILE)
  seed     install every domain package, then apply the seed files
           unconditionally (development only: demonstration accounts, requires
           SEED_ON_EMPTY=true as confirmation)
  install-domain [--dry-run] <domain>… | --all
           install or update domain packages (types); no argument: list them
  create-user <username> <email> [--admin|--contributor|--moderator]
           create an account; the password is prompted (or read from stdin)
  hash-password <pw>  print a bcrypt hash (to create a user by SQL)
`

func main() {
	setupLogger(os.Stdout)

	cmd := "serve"
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}
	switch cmd {
	case "serve":
		serve()
	case "migrate":
		os.Exit(runMigrate())
	case "seed":
		os.Exit(runSeed())
	case "install-domain":
		os.Exit(runInstallDomain(os.Args[2:]))
	case "create-user":
		os.Exit(runCreateUser(os.Args[2:]))
	case "hash-password":
		os.Exit(runHashPassword(os.Args[2:]))
	case "-h", "--help", "help":
		fmt.Print(usage)
	default:
		fmt.Fprintf(os.Stderr, "unknown command %q\n%s", cmd, usage)
		os.Exit(2)
	}
}

// setupLogger configures slog from LOG_FORMAT (json|text, default json) and
// LOG_LEVEL (debug|info|warn|error, default info), writing to out.
func setupLogger(out io.Writer) {
	level := slog.LevelInfo
	switch strings.ToLower(os.Getenv("LOG_LEVEL")) {
	case "debug":
		level = slog.LevelDebug
	case "warn", "warning":
		level = slog.LevelWarn
	case "error":
		level = slog.LevelError
	}
	opts := &slog.HandlerOptions{Level: level}
	var h slog.Handler
	if strings.EqualFold(os.Getenv("LOG_FORMAT"), "text") {
		h = slog.NewTextHandler(out, opts)
	} else {
		h = slog.NewJSONHandler(out, opts)
	}
	slog.SetDefault(slog.New(h))
}

func serve() {
	cfg, err := config.Load()
	if err != nil {
		slog.Error("config", "err", err)
		os.Exit(1)
	}

	// LOG_DIR (Phase 8, lot 3) : un fichier par jour, que la tâche de conservation efface au-delà de
	// LOG_RETENTION_DAYS. Un dossier où l'on ne peut écrire laisse le journal sur la sortie standard.
	if cfg.LogDir != "" {
		daily := logfile.NewDaily(cfg.LogDir, "server")
		if _, err := daily.Write(nil); err != nil {
			slog.Error("log dir unusable, logging to the standard output", "dir", cfg.LogDir, "err", err)
		} else {
			setupLogger(daily)
			defer func() { _ = daily.Close() }()
		}
	}

	// SIGINT / SIGTERM end the context: runServer then stops accepting, waits for the requests in
	// flight and for the background tasks, and only then does the process leave (audit Q-016).
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	// Database: one of a 0.x version is refused (version 1.0, lot 9)
	if err := dbmigrate.CheckBase(ctx, cfg.DatabaseURL); err != nil {
		slog.Error("database", "err", err)
		os.Exit(1)
	}
	pgStore, err := store.NewPgStore(ctx, cfg.DatabaseURL)
	if err != nil {
		slog.Error("database", "err", err)
		os.Exit(1)
	}
	defer pgStore.Close()

	// Auth
	auth := middleware.NewAuth(cfg.JWTSecret, cfg.AccessTokenTTL)

	// Handler + Router
	h := handler.New(pgStore, auth, cfg)
	r := h.Router()

	// Server
	srv := &http.Server{
		Addr:              fmt.Sprintf(":%d", cfg.Port),
		Handler:           r,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	tasks := []func(context.Context){
		// Periodic purge of expired refresh tokens
		func(ctx context.Context) { purgeRefreshTokens(ctx, pgStore) },
		// Rappels de retard des prêts (P7-3), une fois par échéance
		func(ctx context.Context) { h.RunReminders(ctx, handler.RemindersInterval) },
		// Durées de conservation (Phase 8, décision 7) et journaux de LOG_DIR
		func(ctx context.Context) { h.RunRetention(ctx, handler.RetentionInterval) },
	}
	// Periodic purge of the uploads nothing references (UPLOAD_PURGE_INTERVAL ; 0 : admin button only)
	if cfg.UploadPurgeInterval > 0 {
		tasks = append(tasks, func(ctx context.Context) { h.RunUploadPurge(ctx, cfg.UploadPurgeInterval) })
	}

	ln, err := net.Listen("tcp", srv.Addr)
	if err != nil {
		slog.Error("server", "err", err)
		os.Exit(1)
	}
	slog.Info("Collectionnard API listening",
		"port", cfg.Port,
		"access_token_ttl", cfg.AccessTokenTTL.String(),
		"refresh_token_ttl", cfg.RefreshTokenTTL.String(),
		"trusted_proxy", cfg.TrustedProxy,
	)
	if err := runServer(ctx, srv, ln, shutdownTimeout, tasks...); err != nil {
		slog.Error("server", "err", err)
		pgStore.Close()
		os.Exit(1) // les defer ne s'exécutent pas : le store est fermé à la main juste avant
	}
}

// runServer serves on ln and runs the background tasks until ctx is done (a
// signal) or the server fails. It then stops accepting, waits for the requests
// in flight (timeout at most) and for the tasks, which watch the context they
// are given: returning earlier would let the process leave in the middle of an
// import or an upload (audit Q-016).
func runServer(ctx context.Context, srv *http.Server, ln net.Listener, timeout time.Duration, tasks ...func(context.Context)) error {
	taskCtx, stopTasks := context.WithCancel(ctx)
	defer stopTasks()
	var wg sync.WaitGroup
	for _, task := range tasks {
		wg.Go(func() { task(taskCtx) })
	}
	served := make(chan error, 1)
	go func() { served <- srv.Serve(ln) }()

	var err error
	select {
	case err = <-served: // could not serve: nothing to wait for but the tasks
	case <-ctx.Done():
		slog.Info("shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), timeout)
		err = srv.Shutdown(shutdownCtx)
		cancel()
		// Serve returns http.ErrServerClosed as soon as Shutdown is called.
		if serveErr := <-served; err == nil {
			err = serveErr
		}
	}
	stopTasks()
	wg.Wait()
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

func purgeRefreshTokens(ctx context.Context, s *store.PgStore) {
	ticker := time.NewTicker(refreshTokenPurgeInterval)
	defer ticker.Stop()
	for {
		if n, err := s.DeleteExpiredRefreshTokens(ctx); err != nil {
			if ctx.Err() == nil {
				slog.Error("refresh token purge", "err", err)
			}
		} else if n > 0 {
			slog.Info("refresh token purge", "removed", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
