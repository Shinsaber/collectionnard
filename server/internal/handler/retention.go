package handler

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/logfile"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
)

// Retention (Phase 8, lot 3): identification traces and durations of the
// decision 7 (docs/phases/ouverture-publique.md § 3).

// RetentionInterval: the retention task runs once a day.
const RetentionInterval = 24 * time.Hour

// RunRetention applies the durations now, then every interval, until ctx ends.
func (h *Handler) RunRetention(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		h.applyRetention(ctx, time.Now())
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// applyRetention purges the rows of the database older than their duration,
// then the log files of LOG_DIR older than LOG_RETENTION_DAYS: one failing
// does not hold back the other.
func (h *Handler) applyRetention(ctx context.Context, now time.Time) {
	purged, err := h.Store.PurgeExpired(ctx, now)
	if err != nil && ctx.Err() == nil {
		slog.Error("retention", "err", err)
	}
	for rule, n := range purged {
		slog.Info("retention", "rule", rule, "deleted", n)
	}
	if h.Config.LogDir == "" {
		return
	}
	removed, err := logfile.Purge(h.Config.LogDir, now.Add(-h.Config.LogRetention))
	if err != nil {
		slog.Error("log retention", "dir", h.Config.LogDir, "err", err)
	}
	if len(removed) > 0 {
		slog.Info("log retention", "removed", len(removed))
	}
}

// trace keeps the identification trace of what userID just made public
// (decision 6, LCEN): a failure is logged, never answered.
func (h *Handler) trace(r *http.Request, userID uuid.UUID, operation, contentRef string) {
	err := h.Store.RecordTrace(r.Context(), model.Trace{
		UserID: userID, Operation: operation, ContentRef: contentRef, IP: middleware.ClientIP(r),
	})
	if err != nil {
		slog.WarnContext(r.Context(), "identification trace not recorded", "operation", operation, "err", err)
	}
}
