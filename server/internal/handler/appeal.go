package handler

import (
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Statement of reasons and appeals of a hide (Phase 8, lot 4b; regulation (EU) 2022/2065, art. 17 and 20).

// moderatedKind reads the {kind} of a path: a content that can be hidden (400 otherwise).
func moderatedKind(w http.ResponseWriter, r *http.Request) (string, bool) {
	switch kind := chi.URLParam(r, "kind"); kind {
	case model.ReportTargetReview, model.ReportTargetComment, model.ReportTargetArticle, model.ReportTargetProfile:
		return kind, true
	}
	respondError(w, http.StatusBadRequest, "bad_request", "kind must be review, comment, article or profile")
	return "", false
}

// GetModerationDecision answers GET /me/moderation/{kind}/{id}: the reasons of the last hide of a content of mine.
func (h *Handler) GetModerationDecision(w http.ResponseWriter, r *http.Request) {
	kind, ok := moderatedKind(w, r)
	if !ok {
		return
	}
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	d, err := h.Store.ModerationDecisionOf(r.Context(), kind, id, middleware.GetUserID(r.Context()))
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, d)
}

// CreateAppeal answers POST /me/moderation/{kind}/{id}/appeal: the author contests a hide still in force.
func (h *Handler) CreateAppeal(w http.ResponseWriter, r *http.Request) {
	kind, ok := moderatedKind(w, r)
	if !ok {
		return
	}
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	var in model.AppealCreate
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	in.Message = strings.TrimSpace(in.Message)
	if n := utf8.RuneCountInString(in.Message); n < model.MinAppealMessage || n > model.MaxAppealMessage {
		respondValidationError(w, "message must have 10 to 2000 characters", map[string]any{"fields": map[string]string{"message": "length"}})
		return
	}
	me := middleware.GetUserID(r.Context())
	d, err := h.Store.ModerationDecisionOf(r.Context(), kind, id, me)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	if !d.Hidden {
		respondError(w, http.StatusConflict, "appeal_state", "the content is no longer hidden")
		return
	}
	if h.limited(w, r, "appeals", rateReports) {
		return
	}
	a, err := h.Store.CreateAppeal(r.Context(), kind, id, me, in.Message)
	if errors.Is(err, store.ErrConflict) {
		respondError(w, http.StatusConflict, "appeal_exists", "an appeal of this decision is already open")
		return
	}
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusCreated, a)
}

// ListAppeals answers GET /moderation/appeals: the open ones first, oldest first.
func (h *Handler) ListAppeals(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status != "" && status != model.AppealOpen && !slices.Contains(model.AppealOutcomes, status) {
		respondError(w, http.StatusBadRequest, "bad_request", "status must be open, upheld or overturned")
		return
	}
	pg := parsePagination(r)
	out, total, err := h.Store.ListAppeals(r.Context(), status, pg)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, model.NewPaginatedResponse(out, total, pg))
}

// DecideAppeal answers POST /moderation/appeals/{id}/decide. Never by the author of the content; not by the
// moderator who hid it either, unless an admin (on a small instance, often the only one to moderate).
func (h *Handler) DecideAppeal(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	var in model.AppealDecision
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	in.Decision = strings.TrimSpace(in.Decision)
	switch {
	case !slices.Contains(model.AppealOutcomes, in.Outcome):
		respondValidationError(w, "outcome must be upheld or overturned", map[string]any{"fields": map[string]string{"outcome": "unknown"}})
		return
	case in.Decision == "":
		respondValidationError(w, "the reasons of the decision are required", map[string]any{"fields": map[string]string{"decision": "required"}})
		return
	case utf8.RuneCountInString(in.Decision) > model.MaxAppealDecision:
		respondValidationError(w, "decision too long", map[string]any{"fields": map[string]string{"decision": "too long"}})
		return
	}
	me := middleware.GetUserID(r.Context())
	a, err := h.Store.GetAppeal(r.Context(), id)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	switch {
	case a.AuthorID == me:
		respondError(w, http.StatusForbidden, "own_content", "nobody decides on the appeal of their own content")
		return
	case a.HiddenBy == me && middleware.GetRole(r.Context()) != model.RoleAdmin:
		respondError(w, http.StatusForbidden, "own_decision", "another moderator or an admin decides on the appeal")
		return
	}
	decided, err := h.Store.DecideAppeal(r.Context(), id, me, in)
	switch {
	case errors.Is(err, store.ErrConflict):
		respondError(w, http.StatusConflict, "appeal_state", "this appeal is already decided")
		return
	case errors.Is(err, store.ErrNotHidden):
		respondError(w, http.StatusConflict, "moderation_state", "the content is no longer hidden")
		return
	case err != nil:
		handleStoreError(w, r, err)
		return
	}
	kind := model.NotifyAppealUpheld
	if in.Outcome == model.AppealOverturned {
		kind = model.NotifyAppealOverturned
	}
	payload := map[string]any{"target_kind": a.TargetKind, "target_id": a.TargetID, "decision": in.Decision}
	if err := h.Store.CreateNotifications(r.Context(), []uuid.UUID{a.AuthorID}, kind, payload); err != nil {
		slog.WarnContext(r.Context(), "notification not recorded", "kind", kind, "err", err)
	}
	respondJSON(w, http.StatusOK, decided)
}
