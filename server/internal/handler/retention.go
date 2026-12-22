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

// traceTimeout bounds the recording of a trace, which no longer ends with its request.
const traceTimeout = 5 * time.Second

// trace keeps the identification trace of what userID just created, changed
// or deleted (decision 6, LCEN; décret n° 2021-1362, art. 7): a failure is
// logged, never answered. The content is written by then: its trace is due
// even if the client has gone, so it keeps the values of the request (its id,
// for the logs) but not its end, which comes with the connection (audit Q-026).
func (h *Handler) trace(r *http.Request, userID uuid.UUID, operation, action, contentRef string) {
	h.recordTrace(r, model.Trace{UserID: userID, Operation: operation, Action: action, ContentRef: contentRef})
}

// recordTrace is trace for a trace that carries more than its content: the
// previous address of a TraceEmail.
func (h *Handler) recordTrace(r *http.Request, tr model.Trace) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), traceTimeout)
	defer cancel()
	tr.IP = middleware.ClientIP(r)
	if err := h.Store.RecordTrace(ctx, tr); err != nil {
		slog.WarnContext(ctx, "identification trace not recorded", "operation", tr.Operation, "action", tr.Action, "err", err)
	}
}

// traceImport traces an import that wrote the catalogue: one trace per nature
// of its writes (created, updated), none for a simulation or an import that
// changed nothing. ref names its origin: "catalog", "external:<connector>",
// "proposal:<id>".
func (h *Handler) traceImport(r *http.Request, rep *model.ImportReport, ref string) {
	if rep == nil || !rep.Applied {
		return
	}
	var created, updated bool
	for _, c := range rep.Counts {
		created = created || c.Created > 0
		updated = updated || c.Updated > 0
	}
	me := middleware.GetUserID(r.Context())
	if created {
		h.trace(r, me, model.TraceImport, model.TraceCreate, ref)
	}
	if updated {
		h.trace(r, me, model.TraceImport, model.TraceUpdate, ref)
	}
}
