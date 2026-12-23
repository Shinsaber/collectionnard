package handler

import (
	"encoding/json"
	"net/http"
	"slices"

	"github.com/google/uuid"
	"golang.org/x/text/collate"
	"golang.org/x/text/language"

	"github.com/shinsaber/colec/internal/label"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Grouping a collection by parent (version 1.0, lot 6): « 30 volumes out of 42 »
// for each edition, season, universe… of its items.

// noGroup is the value of `group_by` for the plain list, and of `parent` for the lots of no group.
const noGroup = "none"

// ListCollectionGroups lists the groups of one of my collections, with the
// same search as its lots.
func (h *Handler) ListCollectionGroups(w http.ResponseWriter, r *http.Request) {
	col, ok := h.ownCollection(w, r, "id")
	if !ok {
		return
	}
	f, ok := h.parseCollectionItemFilters(w, r, col)
	if !ok {
		return
	}
	h.respondGroups(w, r, col, f)
}

// respondGroups answers a page of the groups of col, sorted by label in the
// language of the reader. Without `group_by`, the grouping of the collection
// applies. An item type that groups none of its items gives the plain list, as
// a default sort that no longer applies: `group_by` null, no group.
func (h *Handler) respondGroups(w http.ResponseWriter, r *http.Request, col *model.Collection, f store.CollectionItemFilters) {
	groupBy := col.GroupBy
	switch q := r.URL.Query().Get("group_by"); q {
	case "":
	case noGroup:
		groupBy = nil
	default:
		id, err := uuid.Parse(q)
		if err != nil {
			respondError(w, http.StatusBadRequest, "bad_request", "group_by: the id of an item type, or none")
			return
		}
		groupBy = &id
	}
	pg := parsePagination(r)
	options, err := h.Store.ListCollectionGroupings(r.Context(), col.ID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	if options == nil {
		options = []model.ItemType{}
	}
	var parentType *model.ItemType
	if groupBy != nil {
		if i := slices.IndexFunc(options, func(it model.ItemType) bool { return it.ID == *groupBy }); i >= 0 {
			parentType = &options[i]
		}
	}
	out := model.CollectionGroups{Options: options}
	groups := []model.CollectionGroup{}
	if parentType != nil {
		f.Group = nil
		if groups, out.WithoutParent, err = h.Store.ListCollectionGroups(r.Context(), col.ID, parentType.ID, f); err != nil {
			handleStoreError(w, r, err)
			return
		}
		sortGroups(groups, parentType.AttributesSchema, readerLang(r))
		out.GroupBy = &parentType.ID
	}
	total := len(groups)
	start := min(pg.Offset(), total)
	out.PaginatedResponse = model.NewPaginatedResponse(groups[start:min(start+pg.PerPage, total)], total, pg)
	respondJSON(w, http.StatusOK, out)
}

// sortGroups sorts by label (`x-label` of the parents' type) as the reader's
// language does: accents and case set aside, « Tome 2 » before « Tome 10 ».
func sortGroups(groups []model.CollectionGroup, schema json.RawMessage, lang string) {
	c := collate.New(language.Make(lang), collate.Loose, collate.Numeric)
	labels := make(map[uuid.UUID]string, len(groups))
	for _, g := range groups {
		labels[g.Item.ID] = label.Render(schema, g.Item.Attributes, lang)
	}
	slices.SortFunc(groups, func(a, b model.CollectionGroup) int {
		if n := c.CompareString(labels[a.Item.ID], labels[b.Item.ID]); n != 0 {
			return n
		}
		return slices.Compare(a.Item.ID[:], b.Item.ID[:])
	})
}

// parseLotGroup reads the group whose lots are listed: `parent`, the id of a
// parent item, or `none` with `group_by`, the item type of the parents the
// others belong to. It answers 400 and returns false on an invalid value.
func parseLotGroup(w http.ResponseWriter, r *http.Request, f *store.CollectionItemFilters) bool {
	parent := r.URL.Query().Get("parent")
	if parent == "" {
		return true
	}
	if parent != noGroup {
		id, ok := parseOptionalUUID(w, r, "parent")
		f.Group = &store.LotGroup{Parent: id}
		return ok
	}
	typeID, err := uuid.Parse(r.URL.Query().Get("group_by"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "bad_request", "parent=none requires group_by, the id of an item type")
		return false
	}
	f.Group = &store.LotGroup{WithoutParentOf: typeID}
	return true
}

// checkGroupBy validates the default grouping of a collection: an item type at
// the source of a composition relation (`x-completeness`), 422 otherwise.
func (h *Handler) checkGroupBy(w http.ResponseWriter, r *http.Request, id *uuid.UUID) bool {
	if id == nil {
		return true
	}
	types, _, err := h.Store.ListRelationTypes(r.Context(), model.Pagination{Page: 1, PerPage: 100}, id, nil)
	if err != nil {
		handleStoreError(w, r, err)
		return false
	}
	if !slices.ContainsFunc(types, func(rt model.RelationType) bool { return model.IsComposition(rt.AttributesSchema) }) {
		respondValidationError(w, "group_by: an item type that contains others (relation marked x-completeness)", nil)
		return false
	}
	return true
}
