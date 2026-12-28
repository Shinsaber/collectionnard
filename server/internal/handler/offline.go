package handler

import (
	"net/http"

	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
)

// GetOfflineSnapshot answers GET /me/offline: the current user's collections with
// their items and every meta-type, for the offline copy of the mobile app.
// Never cached by intermediaries (personal data).
func (h *Handler) GetOfflineSnapshot(w http.ResponseWriter, r *http.Request) {
	snap, err := h.Store.GetOfflineSnapshot(r.Context(), middleware.GetUserID(r.Context()))
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	respondJSON(w, http.StatusOK, snap)
}

// SetOfflineCopy answers PUT /me/offline: the member asks for the offline copy of their collections, or stops it
// (audit C-029). The applications read it from the account.
func (h *Handler) SetOfflineCopy(w http.ResponseWriter, r *http.Request) {
	var in model.OfflineCopySetting
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if in.Enabled == nil {
		respondError(w, http.StatusBadRequest, "bad_request", "enabled is required")
		return
	}
	if err := h.Store.SetOfflineCopy(r.Context(), middleware.GetUserID(r.Context()), *in.Enabled); err != nil {
		handleStoreError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
