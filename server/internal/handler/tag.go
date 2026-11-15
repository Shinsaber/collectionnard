package handler

import (
	"net/http"

	"github.com/shinsaber/colec/internal/model"
)

func (h *Handler) ListTags(w http.ResponseWriter, r *http.Request) {
	search := r.URL.Query().Get("search")
	tags, err := h.Store.ListTags(r.Context(), search)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	// A bare list: [] when nothing matches, never null (audit U-004).
	if tags == nil {
		tags = []model.Tag{}
	}
	respondJSON(w, http.StatusOK, tags)
}
