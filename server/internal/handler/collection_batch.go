package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/validator"
)

// Batch actions on a collection (version 1.0, lot 5): add several items, then
// change, move or remove several lots. All or nothing, model.MaxBatch at most.

// validBatch answers 422 for an empty list, a list beyond model.MaxBatch or a duplicate.
func validBatch(w http.ResponseWriter, field string, ids []uuid.UUID) bool {
	reason := ""
	if len(ids) == 0 || len(ids) > model.MaxBatch {
		reason = fmt.Sprintf("between 1 and %d ids", model.MaxBatch)
	}
	seen := make(map[uuid.UUID]bool, len(ids))
	for _, id := range ids {
		if seen[id] {
			reason = "duplicate id " + id.String()
			break
		}
		seen[id] = true
	}
	if reason == "" {
		return true
	}
	respondFieldError(w, field, reason)
	return false
}

func respondFieldError(w http.ResponseWriter, field, reason string) {
	respondValidationError(w, field+": "+reason, map[string]any{"fields": map[string]string{field: reason}})
}

// checkContext checks the attributes of a lot: their size first, whatever the schema (model.CheckLotAttributes, audit
// S-032), then the schema of the collection type.
func checkContext(ct *model.CollectionType, attrs json.RawMessage) error {
	if err := model.CheckLotAttributes(attrs); err != nil {
		return err
	}
	return validator.ValidateAttributes(ct.AttributesSchema, attrs)
}

// validContext answers 422 when checkContext refuses attrs.
func validContext(w http.ResponseWriter, ct *model.CollectionType, attrs json.RawMessage) bool {
	if err := checkContext(ct, attrs); err != nil {
		respondContextError(w, err)
		return false
	}
	return true
}

func respondContextError(w http.ResponseWriter, err error) {
	if errors.Is(err, model.ErrLotAttributesTooLarge) {
		respondError(w, http.StatusUnprocessableEntity, "attributes_too_large", err.Error())
		return
	}
	respondValidationError(w, "attributes do not match the collection type schema", map[string]any{
		"fields": validator.FormatValidationError(err),
	})
}

// AddItemsToCollection answers POST /collections/{id}/items/batch.
func (h *Handler) AddItemsToCollection(w http.ResponseWriter, r *http.Request) {
	col, ok := h.ownCollection(w, r, "id")
	if !ok {
		return
	}
	var in model.CollectionItemsAdd
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if len(in.Attributes) == 0 {
		in.Attributes = json.RawMessage(`{}`)
	}
	if !validBatch(w, "item_ids", in.ItemIDs) || in.Quantity != nil && !validQuantity(w, *in.Quantity) {
		return
	}
	ct, err := h.Store.GetCollectionType(r.Context(), col.CollectionTypeID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	if !validContext(w, ct, in.Attributes) || h.limitedLots(w, r, len(in.ItemIDs)) {
		return
	}
	limited := *col
	limited.CollectionType = ct
	n, err := h.Store.AddCollectionItems(r.Context(), col.ID, in, limited.AcceptedItemTypes())
	if err != nil {
		respondLotError(w, r, err)
		return
	}
	respondJSON(w, http.StatusCreated, model.BatchResult{Count: n})
}

// UpdateCollectionLots answers POST /collections/{collectionId}/lots/batch/update.
func (h *Handler) UpdateCollectionLots(w http.ResponseWriter, r *http.Request) {
	col, ok := h.ownCollection(w, r, "collectionId")
	if !ok {
		return
	}
	var in model.CollectionLotsUpdate
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if !validBatch(w, "lot_ids", in.LotIDs) {
		return
	}
	var properties map[string]json.RawMessage
	if err := json.Unmarshal(in.Attributes, &properties); err != nil || len(properties) == 0 {
		respondFieldError(w, "attributes", "an object with at least one property")
		return
	}
	ct, err := h.Store.GetCollectionType(r.Context(), col.CollectionTypeID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	if h.limitedLots(w, r, len(in.LotIDs)) {
		return
	}
	var invalid error
	n, err := h.Store.UpdateCollectionLots(r.Context(), col.ID, in, func(attrs json.RawMessage) error {
		invalid = checkContext(ct, attrs)
		return invalid
	})
	switch {
	case invalid != nil:
		respondContextError(w, invalid)
	case err != nil:
		respondLotError(w, r, err)
	default:
		respondJSON(w, http.StatusOK, model.BatchResult{Count: n})
	}
}

// MoveCollectionLots answers POST /collections/{collectionId}/lots/batch/move.
func (h *Handler) MoveCollectionLots(w http.ResponseWriter, r *http.Request) {
	col, ok := h.ownCollection(w, r, "collectionId")
	if !ok {
		return
	}
	var in model.CollectionLotsMove
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if !validBatch(w, "lot_ids", in.LotIDs) {
		return
	}
	if in.CollectionID == col.ID {
		respondFieldError(w, "collection_id", "another collection")
		return
	}
	into, err := h.Store.GetCollection(r.Context(), in.CollectionID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	if into.UserID != col.UserID {
		notFound(w)
		return
	}
	ct, err := h.Store.GetCollectionType(r.Context(), into.CollectionTypeID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	limited := *into
	limited.CollectionType = ct
	to := store.LotDestination{
		CollectionID: into.ID,
		Accepted:     limited.AcceptedItemTypes(),
		Lendable:     model.IsLendable(ct.AttributesSchema),
		Reservable:   model.IsReservable(ct.AttributesSchema),
	}
	// Another collection type: the attributes of the lots mean nothing there.
	if into.CollectionTypeID != col.CollectionTypeID {
		if to.Attributes = in.Attributes; len(to.Attributes) == 0 {
			to.Attributes = json.RawMessage(`{}`)
		}
		if !validContext(w, ct, to.Attributes) {
			return
		}
	}
	if h.limitedLots(w, r, len(in.LotIDs)) {
		return
	}
	n, err := h.Store.MoveCollectionLots(r.Context(), col.ID, in.LotIDs, to)
	if err != nil {
		respondLotError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, model.BatchResult{Count: n})
}

// RemoveCollectionLots answers POST /collections/{collectionId}/lots/batch/remove.
func (h *Handler) RemoveCollectionLots(w http.ResponseWriter, r *http.Request) {
	col, ok := h.ownCollection(w, r, "collectionId")
	if !ok {
		return
	}
	var in model.CollectionLotsRemove
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if !validBatch(w, "lot_ids", in.LotIDs) {
		return
	}
	n, err := h.Store.RemoveCollectionLots(r.Context(), col.ID, in.LotIDs)
	if err != nil {
		respondLotError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, model.BatchResult{Count: n})
}

// ListItemsCollections answers POST /items/collections: which of these items are in my collections.
func (h *Handler) ListItemsCollections(w http.ResponseWriter, r *http.Request) {
	var in model.ItemIDs
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if !validBatch(w, "item_ids", in.ItemIDs) {
		return
	}
	owned, err := h.Store.ListItemsCollections(r.Context(), middleware.GetUserID(r.Context()), in.ItemIDs)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, owned)
}
