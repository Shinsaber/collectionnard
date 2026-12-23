package handler

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"

	"github.com/google/uuid"

	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/validator"
)

// MergeItems answers POST /items/{id}/merge (admin): the duplicate of the body
// disappears into the item of the path. `dry_run` only reports what would move.
func (h *Handler) MergeItems(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	var in model.ItemMerge
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if in.ItemID == uuid.Nil || in.ItemID == id {
		respondValidationError(w, "item_id must be another item", nil)
		return
	}
	var invalid error
	rep, err := h.Store.MergeItems(r.Context(), id, in, func(schema, attrs json.RawMessage) error {
		invalid = validator.ValidateAttributes(schema, attrs)
		return invalid
	})
	switch {
	case invalid != nil:
		respondValidationError(w, "attributes do not match the item type schema", map[string]any{
			"fields": validator.FormatValidationError(invalid),
		})
		return
	case errors.Is(err, store.ErrMergeTypes):
		respondError(w, http.StatusUnprocessableEntity, "merge_types", "the two items are not of the same type")
		return
	case err != nil:
		handleStoreError(w, r, err)
		return
	}
	if !rep.DryRun {
		me := middleware.GetUserID(r.Context())
		h.trace(r, me, model.TraceItem, model.TraceUpdate, id.String())
		h.trace(r, me, model.TraceItem, model.TraceDelete, in.ItemID.String())
		slog.InfoContext(r.Context(), "items merged", "kept", id, "retired", in.ItemID, "by", me)
		h.notifyReviewMerged(r, id, slices.DeleteFunc(rep.ReviewAuthors, func(u uuid.UUID) bool { return u == me }))
	}
	respondJSON(w, http.StatusOK, rep)
}

// notifyReviewMerged tells the members who had reviewed both items that only their latest review was kept.
func (h *Handler) notifyReviewMerged(r *http.Request, itemID uuid.UUID, users []uuid.UUID) {
	if len(users) == 0 {
		return
	}
	if err := h.Store.CreateNotifications(r.Context(), users, model.NotifyReviewMerged, map[string]any{"item_id": itemID}); err != nil {
		slog.WarnContext(r.Context(), "notification not recorded", "kind", model.NotifyReviewMerged, "err", err)
	}
}

// respondMerged answers 404 for an item that is not in the catalogue; when it
// was merged into another, `item_merged` names the one that replaced it.
func (h *Handler) respondMerged(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	kept, err := h.Store.MergedInto(r.Context(), id)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusNotFound, model.APIError{
		Error: "item_merged", Message: "this item was merged into another one",
		Details: map[string]any{"merged_into": kept},
	})
}
