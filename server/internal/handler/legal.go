package handler

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/review"
	"github.com/shinsaber/colec/internal/store"
)

// Legal documents of the instance (Phase 8, lot 1): read by anyone, published
// by an admin, versioned; the acceptance of the terms is kept per member.

// legalKind reads the kind of the path; an unknown one answers 404.
func legalKind(w http.ResponseWriter, r *http.Request) (string, bool) {
	kind := chi.URLParam(r, "kind")
	if !model.IsLegalKind(kind) {
		respondError(w, http.StatusNotFound, "not_found", "unknown legal document")
		return "", false
	}
	return kind, true
}

// GetLegalDocument answers GET /legal/{kind}: the last version, or ?version=.
func (h *Handler) GetLegalDocument(w http.ResponseWriter, r *http.Request) {
	kind, ok := legalKind(w, r)
	if !ok {
		return
	}
	version := 0
	if v := r.URL.Query().Get("version"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			respondError(w, http.StatusBadRequest, "bad_request", "version: a positive integer")
			return
		}
		version = n
	}
	doc, err := h.Store.GetLegalDocument(r.Context(), kind, version)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, doc)
}

// PublishLegalDocument answers POST /legal/{kind} (admins): the next version.
func (h *Handler) PublishLegalDocument(w http.ResponseWriter, r *http.Request) {
	kind, ok := legalKind(w, r)
	if !ok {
		return
	}
	var in model.LegalDocumentCreate
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if msg := checkLegalText(in.Body); msg != "" {
		respondValidationError(w, msg, nil)
		return
	}
	if kind != model.LegalTerms {
		in.RequiresAcceptance = false
	}
	doc, err := h.Store.PublishLegalDocument(r.Context(), kind, in, middleware.GetUserID(r.Context()))
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusCreated, doc)
}

// checkLegalText returns why a text by language is refused, "" when it is fine:
// at least one language of the interface, none empty, none too long.
func checkLegalText(body map[string]string) string {
	if len(body) == 0 {
		return "body: at least one language"
	}
	for lang, text := range body {
		switch {
		case !review.ValidLang(lang):
			return fmt.Sprintf("body: unknown language %q", lang)
		case strings.TrimSpace(text) == "":
			return fmt.Sprintf("body.%s: empty text", lang)
		case utf8.RuneCountInString(text) > model.MaxLegalText:
			return fmt.Sprintf("body.%s: %d characters at most", lang, model.MaxLegalText)
		}
	}
	return ""
}

// AcceptTerms answers POST /me/terms: the member accepts a version of the terms.
func (h *Handler) AcceptTerms(w http.ResponseWriter, r *http.Request) {
	var in model.TermsAcceptance
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if in.Version < 1 {
		respondError(w, http.StatusBadRequest, "bad_request", "version is required")
		return
	}
	err := h.Store.AcceptTerms(r.Context(), middleware.GetUserID(r.Context()), in.Version)
	switch {
	case errors.Is(err, store.ErrConflict):
		respondError(w, http.StatusConflict, "terms_outdated", "a newer version of the terms must be accepted")
	case err != nil:
		handleStoreError(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// acceptedTerms checks the terms accepted at sign-up against those published:
// nothing to accept on an instance without terms (nil), else a version that
// exists and is not older than the last one that requires acceptance. It
// answers the error itself and returns false.
func (h *Handler) acceptedTerms(w http.ResponseWriter, r *http.Request, version *int) (*int, bool) {
	st, err := h.Store.TermsStatus(r.Context())
	if err != nil {
		respondInternal(w, r, err, "internal error")
		return nil, false
	}
	switch {
	case st.Latest == 0:
		return nil, true
	case version == nil:
		respondError(w, http.StatusBadRequest, "terms_required", "terms_version: accept the terms of use")
		return nil, false
	case *version < st.Required || *version > st.Latest:
		respondError(w, http.StatusConflict, "terms_outdated", "a newer version of the terms must be accepted")
		return nil, false
	}
	return version, true
}
