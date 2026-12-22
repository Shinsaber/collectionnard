package handler

import (
	"crypto/sha256"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/pow"
	"github.com/shinsaber/colec/internal/store"
)

// Notices of illegal content from anyone, signed in or not (Phase 8, lot 4,
// decision 9; Regulation (EU) 2022/2065, art. 16): a public form behind a
// proof of work and a rate limit, an acknowledgement with a follow-up link, a
// decision of the moderation that the notifier reads by that link.

// Proof of work of a notice: about a second in a browser, ten minutes to send it.
// It slows a browser only: a robot written in a compiled language solves it in
// milliseconds. The real brake is noticeDailyLimit (audit S-024).
const (
	noticePowMax = 50000
	noticePowTTL = 10 * time.Minute
)

// noticeDailyLimit is the number of notices one address (an IPv4 address, an
// IPv6 /64) sends per day, counted once accepted: a form refused costs nothing
// (audit S-024, decision of the maintainer of 2026-12-22). Kept in memory, lost
// at a restart. There is no global ceiling: a robot would reach it on purpose
// and close the channel to everyone (Regulation (EU) 2022/2065, art. 16).
const noticeDailyLimit = 10

// newNoticeIssuer signs the challenges with a key drawn from JWT_SECRET, kept
// apart from the tokens by its prefix.
func newNoticeIssuer(jwtSecret string) *pow.Issuer {
	key := sha256.Sum256([]byte("colec-notice-pow|" + jwtSecret))
	return pow.NewIssuer(key[:], noticePowMax, noticePowTTL)
}

// NoticeChallenge answers GET /notices/challenge: a challenge to solve before
// sending a notice.
func (h *Handler) NoticeChallenge(w http.ResponseWriter, r *http.Request) {
	c, err := h.notices.New()
	if err != nil {
		respondInternal(w, r, err, "internal error")
		return
	}
	respondJSON(w, http.StatusOK, c)
}

// checkNotice returns why a notice is refused, "" when it is fine.
func checkNotice(in *model.NoticeCreate) string {
	in.URL, in.Name, in.Email = strings.TrimSpace(in.URL), strings.TrimSpace(in.Name), strings.TrimSpace(in.Email)
	in.Explanation = strings.TrimSpace(in.Explanation)
	u, err := url.Parse(in.URL)
	switch {
	case in.URL == "" || len(in.URL) > model.MaxNoticeURL || err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "":
		return "url: the http(s) address of the page"
	case !model.IsNoticeCategory(in.Category):
		return "category: one of " + strings.Join(model.NoticeCategories, ", ")
	case utf8.RuneCountInString(in.Explanation) < model.MinNoticeExplanation || utf8.RuneCountInString(in.Explanation) > model.MaxNoticeExplanation:
		return "explanation: why the content seems illegal, 10 to 5000 characters"
	case utf8.RuneCountInString(in.Name) > model.MaxNoticeName:
		return "name: 200 characters at most"
	case in.Category != model.NoticeChildAbuse && (in.Name == "" || in.Email == ""):
		return "name and email are required, except for child sexual abuse material"
	case in.Email != "" && !validEmail(in.Email):
		return "email: invalid address"
	case !in.GoodFaith:
		return "good_faith: the notice must be made in good faith"
	}
	return ""
}

// CreateNotice answers POST /notices (public): the notice, and the token of its
// follow-up link, shown this once.
func (h *Handler) CreateNotice(w http.ResponseWriter, r *http.Request) {
	var in model.NoticeCreate
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if msg := checkNotice(&in); msg != "" {
		respondValidationError(w, msg, nil)
		return
	}
	if !h.notices.Verify(in.Challenge) {
		respondError(w, http.StatusBadRequest, "challenge_failed", "the anti-robot check failed or expired: try again")
		return
	}
	if !h.noticesDaily.Admit(w, middleware.RateKey(r)) {
		return
	}
	token, err := newToken()
	if err != nil {
		respondInternal(w, r, err, "internal error")
		return
	}
	if err := h.Store.CreateNotice(r.Context(), in, hashToken(token)); err != nil {
		respondInternal(w, r, err, "internal error")
		return
	}
	respondJSON(w, http.StatusCreated, model.NoticeReceipt{Token: token})
}

// GetNoticeStatus answers GET /notices/status (public, token in X-Token): where the notice is.
func (h *Handler) GetNoticeStatus(w http.ResponseWriter, r *http.Request) {
	token := tokenOf(r)
	if token == "" {
		respondError(w, http.StatusBadRequest, "bad_request", "token is required")
		return
	}
	st, err := h.Store.NoticeStatusByToken(r.Context(), hashToken(token))
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, st)
}

// ListNotices answers GET /moderation/notices (moderators): ?status=open|actioned|dismissed.
func (h *Handler) ListNotices(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	switch status {
	case "", model.ReportOpen, model.ReportActioned, model.ReportDismissed:
	default:
		respondError(w, http.StatusBadRequest, "bad_request", "status: open, actioned or dismissed")
		return
	}
	pg := parsePagination(r)
	list, total, err := h.Store.ListNotices(r.Context(), status, pg)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, model.NewPaginatedResponse(list, total, pg))
}

// DecideNotice answers POST /moderation/notices/{id}/decide (moderators): the
// decision, and its reasons, which the notifier reads by their link.
func (h *Handler) DecideNotice(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return
	}
	var in model.NoticeDecision
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	in.Decision = strings.TrimSpace(in.Decision)
	switch {
	case in.Status != model.ReportActioned && in.Status != model.ReportDismissed:
		respondValidationError(w, "status: actioned or dismissed", nil)
		return
	case in.Decision == "" || utf8.RuneCountInString(in.Decision) > model.MaxNoticeDecision:
		respondValidationError(w, "decision: the reasons given to the notifier, 2000 characters at most", nil)
		return
	}
	n, err := h.Store.DecideNotice(r.Context(), id, middleware.GetUserID(r.Context()), in)
	if errors.Is(err, store.ErrConflict) {
		respondError(w, http.StatusConflict, "notice_state", "this notice is already decided")
		return
	}
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, n)
}
