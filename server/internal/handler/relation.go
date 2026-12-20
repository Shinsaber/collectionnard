package handler

import (
	"encoding/json"
	"net/http"

	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/validator"
)

// relationsPerPage is the default page size of GET /items/{id}/relations: the item page
// shows every relation of an ordinary item at once, a hub (person, publisher) is paged.
const relationsPerPage = 100

// ListItemRelations answers GET /items/{id}/relations: one page of the relations of the
// item (source or target), sorted by relation type then `order`, without the embedded
// meta-types (audit Q-001: the schemas were repeated on every row, without a bound).
func (h *Handler) ListItemRelations(w http.ResponseWriter, r *http.Request) {
	itemID, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	relationTypeID, ok := parseOptionalUUID(w, r, "relation_type_id")
	if !ok {
		return
	}
	partOf, ok := parseOptionalBool(w, r, "part_of")
	if !ok {
		return
	}
	pg := parsePaginationDefault(r, relationsPerPage)
	var relations []model.ItemRelation
	var total int
	var err error
	if partOf {
		// The membership of the item, whatever page its other relations fall on (audit Q-022).
		relations, total, err = h.Store.ListPartOfPage(r.Context(), itemID, pg)
	} else {
		relations, total, err = h.Store.ListItemRelationsPage(r.Context(), itemID, relationTypeID, pg)
	}
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, model.NewPaginatedResponse(relations, total, pg))
}

func (h *Handler) GetRelation(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	rel, err := h.Store.GetRelation(r.Context(), id)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, rel)
}

func (h *Handler) CreateRelation(w http.ResponseWriter, r *http.Request) {
	var in model.ItemRelationCreate
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}

	if in.SourceItemID == in.TargetItemID {
		respondValidationError(w, "an item cannot be related to itself", nil)
		return
	}

	if len(in.Attributes) == 0 {
		in.Attributes = json.RawMessage(`{}`)
	}

	// Validate type constraints
	rt, err := h.Store.GetRelationType(r.Context(), in.RelationTypeID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}

	sourceItem, err := h.Store.GetItem(r.Context(), in.SourceItemID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	if !containsUUID(rt.SourceItemTypeIDs, sourceItem.ItemTypeID) {
		respondValidationError(w, "source item type is not allowed by the relation type", nil)
		return
	}

	targetItem, err := h.Store.GetItem(r.Context(), in.TargetItemID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	if !containsUUID(rt.TargetItemTypeIDs, targetItem.ItemTypeID) {
		respondValidationError(w, "target item type is not allowed by the relation type", nil)
		return
	}

	// Validate attributes against relation type schema
	if vErr := validator.ValidateAttributes(rt.AttributesSchema, in.Attributes); vErr != nil {
		respondValidationError(w, "attributes do not match the relation type schema", map[string]any{
			"fields": validator.FormatValidationError(vErr),
		})
		return
	}

	rel, err := h.Store.CreateRelation(r.Context(), in)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	h.trace(r, middleware.GetUserID(r.Context()), model.TraceRelation, model.TraceCreate, rel.ID.String())
	respondJSON(w, http.StatusCreated, rel)
}

func (h *Handler) UpdateRelation(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	var in model.ItemRelationUpdate
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if !hasAttributes(in.Attributes) {
		respondMissingAttributes(w)
		return
	}

	// Get existing relation to validate against its type schema
	existing, err := h.Store.GetRelation(r.Context(), id)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}

	if vErr := validator.ValidateAttributes(existing.RelationType.AttributesSchema, in.Attributes); vErr != nil {
		respondValidationError(w, "attributes do not match the relation type schema", map[string]any{
			"fields": validator.FormatValidationError(vErr),
		})
		return
	}

	rel, err := h.Store.UpdateRelation(r.Context(), id, in)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	h.trace(r, middleware.GetUserID(r.Context()), model.TraceRelation, model.TraceUpdate, id.String())
	respondJSON(w, http.StatusOK, rel)
}

func (h *Handler) DeleteRelation(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	if err := h.Store.DeleteRelation(r.Context(), id); err != nil {
		handleStoreError(w, r, err)
		return
	}
	h.trace(r, middleware.GetUserID(r.Context()), model.TraceRelation, model.TraceDelete, id.String())
	w.WriteHeader(http.StatusNoContent)
}
