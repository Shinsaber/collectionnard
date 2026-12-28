package handler

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/shinsaber/colec/internal/identifier"
	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Proposals and moderation (P4-3b). A member proposes; admins and
// contributors moderate, never their own proposals. A catalog proposal is
// applied through the import, all or nothing, with its author as the author
// of the writes (origin `proposal`).

const (
	maxProposalTitle = 200
	maxProposalText  = 10000
	// maxProposalQuota caps PROPOSAL_QUOTA + accepted proposals; maxProposalsPerDay
	// limits the creations of a member in 24 h.
	maxProposalQuota   = 50
	maxProposalsPerDay = 20
)

// canEditCatalog: admins and contributors. They moderate the proposals and
// have no quota; the role moderator (reviews, I-1) is not one of them.
func canEditCatalog(r *http.Request) bool {
	return model.CanEditCatalog(middleware.GetRole(r.Context()))
}

// respondEditorsOnly refuses who may not moderate the proposals.
func respondEditorsOnly(w http.ResponseWriter) {
	respondError(w, http.StatusForbidden, "forbidden", "catalog editors only")
}

func respondProposalState(w http.ResponseWriter) {
	respondError(w, http.StatusConflict, "proposal_state", "the proposal is not in a state allowing this")
}

// proposalStoreError maps ErrConflict (guarded status change) to proposal_state.
func proposalStoreError(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, store.ErrConflict) {
		respondProposalState(w)
		return
	}
	handleStoreError(w, r, err)
}

// checkInput validates a proposal content; kind is the kind of the proposal.
func checkInput(w http.ResponseWriter, kind string, in *model.ProposalInput) bool {
	in.Title = strings.TrimSpace(in.Title)
	in.Description = strings.TrimSpace(in.Description)
	switch {
	case in.Title == "" || utf8.RuneCountInString(in.Title) > maxProposalTitle:
		respondError(w, http.StatusBadRequest, "bad_request", "title: 1 to 200 characters")
	case utf8.RuneCountInString(in.Description) > maxProposalText:
		respondError(w, http.StatusBadRequest, "bad_request", "description: at most 10000 characters")
	case kind != model.ProposalCatalog && in.Payload != nil:
		respondError(w, http.StatusBadRequest, "bad_request", "only a catalog proposal carries a payload")
	case kind == model.ProposalReport && in.ItemID == nil:
		respondError(w, http.StatusBadRequest, "bad_request", "a report targets an item (item_id)")
	case kind != model.ProposalCatalog && in.Description == "":
		respondError(w, http.StatusBadRequest, "bad_request", "description is required")
	case in.Payload != nil && !checkPayload(w, in.Payload):
	default:
		return true
	}
	return false
}

// What a catalog proposal may carry of each field of model.CatalogExport.
const (
	payloadRefused = iota // a meta-type: an admin write, never a proposal
	payloadKept
	payloadDropped // read from an export file, meaningless in a proposal
)

// payloadRules classifies every field of model.CatalogExport by its JSON name:
// a proposal changes items and relations only. A field missing here is refused
// like a meta-type, so that a field added to the export never slips into a
// proposal (review_types did, audit S-009); TestPayloadRulesCoverCatalogExport
// asks for its classification.
var payloadRules = map[string]int{
	"format":           payloadKept,
	"version":          payloadKept,
	"items":            payloadKept,
	"relations":        payloadKept,
	"exported_at":      payloadDropped,
	"license":          payloadDropped,
	"item_types":       payloadRefused,
	"collection_types": payloadRefused,
	"relation_types":   payloadRefused,
	"review_types":     payloadRefused,
}

// checkPayload: items and relations only (no meta-type), import format.
func checkPayload(w http.ResponseWriter, p *model.CatalogExport) bool {
	if p.Format == "" {
		p.Format, p.Version = model.CatalogFormat, model.ExportVersion
	}
	v := reflect.ValueOf(p).Elem()
	for i := range v.NumField() {
		name, _, _ := strings.Cut(v.Type().Field(i).Tag.Get("json"), ",")
		field := v.Field(i)
		// An empty list is no meta-type: the export of the front carries them.
		empty := field.IsZero() || (field.Kind() == reflect.Slice && field.Len() == 0)
		switch rule, known := payloadRules[name]; {
		case known && rule == payloadKept:
		case known && rule == payloadDropped:
			field.SetZero()
		case !empty:
			respondError(w, http.StatusUnprocessableEntity, "proposal_meta_types",
				"a proposal changes items and relations only")
			return false
		}
	}
	return true
}

// canRead: the author, or a catalog editor for anything but a draft.
func canRead(r *http.Request, p *model.Proposal) bool {
	if p.AuthorID == middleware.GetUserID(r.Context()) {
		return true
	}
	return canEditCatalog(r) && p.Status != model.ProposalDraft
}

func (h *Handler) loadProposal(w http.ResponseWriter, r *http.Request) (*model.Proposal, bool) {
	id, ok := parseUUID(w, r, "id")
	if !ok {
		return nil, false
	}
	p, err := h.Store.GetProposal(r.Context(), id)
	if err != nil {
		handleStoreError(w, r, err)
		return nil, false
	}
	if !canRead(r, p) {
		notFound(w)
		return nil, false
	}
	return p, true
}

func (h *Handler) ownProposal(w http.ResponseWriter, r *http.Request) (*model.Proposal, bool) {
	p, ok := h.loadProposal(w, r)
	if ok && p.AuthorID != middleware.GetUserID(r.Context()) {
		notFound(w)
		return nil, false
	}
	return p, ok
}

// moderated loads a proposal a catalog editor may decide on.
func (h *Handler) moderated(w http.ResponseWriter, r *http.Request) (*model.Proposal, bool) {
	if !canEditCatalog(r) {
		respondEditorsOnly(w)
		return nil, false
	}
	p, ok := h.loadProposal(w, r)
	if !ok {
		return nil, false
	}
	if p.AuthorID == middleware.GetUserID(r.Context()) {
		respondError(w, http.StatusForbidden, "own_proposal", "nobody moderates their own proposal")
		return nil, false
	}
	if p.Status != model.ProposalPending {
		respondProposalState(w)
		return nil, false
	}
	return p, true
}

// dailyQuota limits the creations of a member in 24 h (catalog editors: no limit).
func (h *Handler) dailyQuota(w http.ResponseWriter, r *http.Request) bool {
	if canEditCatalog(r) {
		return true
	}
	_, _, today, err := h.Store.ProposalQuotaUsage(r.Context(), middleware.GetUserID(r.Context()))
	if err != nil {
		handleStoreError(w, r, err)
		return false
	}
	if today >= maxProposalsPerDay {
		respondError(w, http.StatusConflict, "proposal_quota", "too many proposals in 24 hours")
		return false
	}
	return true
}

// --- Auteur ---

func (h *Handler) ListProposals(w http.ResponseWriter, r *http.Request) {
	me := middleware.GetUserID(r.Context())
	f := model.ProposalFilter{Status: r.URL.Query().Get("status")}
	switch r.URL.Query().Get("scope") {
	case "", "mine":
		f.AuthorID = &me
	case "review":
		if !canEditCatalog(r) {
			respondEditorsOnly(w)
			return
		}
		f.ExcludeAuthor, f.Review = &me, true
	default:
		respondError(w, http.StatusBadRequest, "bad_request", "scope: mine or review")
		return
	}
	pg := parsePagination(r)
	list, total, err := h.Store.ListProposals(r.Context(), f, pg)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, model.NewPaginatedResponse(list, total, pg))
}

func (h *Handler) CreateProposal(w http.ResponseWriter, r *http.Request) {
	var in model.ProposalInput
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if in.Kind != model.ProposalCatalog && in.Kind != model.ProposalSchemaSuggestion && in.Kind != model.ProposalReport {
		respondError(w, http.StatusBadRequest, "bad_request", "kind: catalog, schema_suggestion or report")
		return
	}
	if !checkInput(w, in.Kind, &in) {
		return
	}
	if !h.dailyQuota(w, r) {
		return
	}
	p, err := h.Store.CreateProposal(r.Context(), middleware.GetUserID(r.Context()), in)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	h.trace(r, middleware.GetUserID(r.Context()), model.TraceProposal, model.TraceCreate, p.ID.String())
	if in.Submit {
		h.submit(w, r, p, http.StatusCreated)
		return
	}
	respondJSON(w, http.StatusCreated, p)
}

func (h *Handler) GetProposal(w http.ResponseWriter, r *http.Request) {
	p, ok := h.loadProposal(w, r)
	if !ok {
		return
	}
	if ids := linkedItems(p.Payload); len(ids) > 0 {
		var err error
		if p.LinkedItems, err = h.Store.ItemRefs(r.Context(), ids, readerLang(r)); err != nil {
			handleStoreError(w, r, err)
			return
		}
	}
	respondJSON(w, http.StatusOK, p)
}

// linkedItems lists the ends of the relations of a payload that are not among its items.
func linkedItems(p *model.CatalogExport) []uuid.UUID {
	if p == nil {
		return nil
	}
	known := map[uuid.UUID]bool{}
	for _, it := range p.Items {
		known[it.ID] = true
	}
	var out []uuid.UUID
	for _, rel := range p.Relations {
		for _, id := range []uuid.UUID{rel.SourceItemID, rel.TargetItemID} {
			if !known[id] {
				known[id] = true
				out = append(out, id)
			}
		}
	}
	return out
}

func (h *Handler) UpdateProposal(w http.ResponseWriter, r *http.Request) {
	p, ok := h.ownProposal(w, r)
	if !ok {
		return
	}
	var in model.ProposalInput
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	if !checkInput(w, p.Kind, &in) {
		return
	}
	updated, err := h.Store.UpdateProposal(r.Context(), p.ID, in)
	if err != nil {
		proposalStoreError(w, r, err)
		return
	}
	h.trace(r, middleware.GetUserID(r.Context()), model.TraceProposal, model.TraceUpdate, p.ID.String())
	respondJSON(w, http.StatusOK, updated)
}

func (h *Handler) SubmitProposal(w http.ResponseWriter, r *http.Request) {
	if p, ok := h.ownProposal(w, r); ok {
		h.submit(w, r, p, http.StatusOK)
	}
}

// submit checks the quota and the payload (dry-run import), takes the base
// snapshot and moves the proposal to pending.
func (h *Handler) submit(w http.ResponseWriter, r *http.Request, p *model.Proposal, status int) {
	if p.Status != model.ProposalDraft && p.Status != model.ProposalChangesRequested {
		respondProposalState(w)
		return
	}
	if !canEditCatalog(r) {
		waiting, accepted, _, err := h.Store.ProposalQuotaUsage(r.Context(), p.AuthorID)
		if err != nil {
			handleStoreError(w, r, err)
			return
		}
		if p.Status == model.ProposalChangesRequested {
			waiting-- // already counted
		}
		if waiting >= h.quotaLimit(accepted) {
			respondError(w, http.StatusConflict, "proposal_quota", "too many proposals waiting for review")
			return
		}
	}
	var base *model.ProposalBase
	if p.Kind == model.ProposalCatalog {
		if p.Payload == nil || len(p.Payload.Items)+len(p.Payload.Relations) == 0 {
			respondError(w, http.StatusBadRequest, "bad_request", "the proposal changes nothing")
			return
		}
		// The origin puts the import under the rules of a proposal, as at the acceptance.
		ctx := store.WithOrigin(r.Context(), store.OriginProposal, p.ID.String())
		rep, err := h.Store.ImportCatalog(ctx, p.Payload, true)
		if err != nil {
			handleStoreError(w, r, err)
			return
		}
		if len(rep.Errors) > 0 {
			respondJSON(w, http.StatusUnprocessableEntity, model.APIError{
				Error: "proposal_invalid", Message: "the proposal does not import", Details: rep,
			})
			return
		}
		if base, err = h.snapshot(r, p.Payload); err != nil {
			handleStoreError(w, r, err)
			return
		}
	}
	updated, err := h.Store.SubmitProposal(r.Context(), p.ID, base)
	if err != nil {
		proposalStoreError(w, r, err)
		return
	}
	respondJSON(w, status, updated)
}

// snapshot: current attributes of the existing entities the payload changes.
func (h *Handler) snapshot(r *http.Request, p *model.CatalogExport) (*model.ProposalBase, error) {
	items, rels := p.EntityIDs()
	return h.Store.EntitySnapshot(r.Context(), items, rels)
}

func (h *Handler) WithdrawProposal(w http.ResponseWriter, r *http.Request) {
	p, ok := h.ownProposal(w, r)
	if !ok {
		return
	}
	updated, err := h.Store.WithdrawProposal(r.Context(), p.ID)
	if err != nil {
		proposalStoreError(w, r, err)
		return
	}
	// Retirée, la proposition n'est plus soumise à personne : une suppression pour le décret.
	h.trace(r, middleware.GetUserID(r.Context()), model.TraceProposal, model.TraceDelete, p.ID.String())
	respondJSON(w, http.StatusOK, updated)
}

// quotaLimit: proposals a member may have waiting.
func (h *Handler) quotaLimit(accepted int) int {
	return min(h.Config.ProposalQuota+accepted, maxProposalQuota)
}

// GetProposalQuota tells a member where they stand (P4-3b): waiting proposals
// against their limit, creations of the last 24 h.
func (h *Handler) GetProposalQuota(w http.ResponseWriter, r *http.Request) {
	waiting, accepted, today, err := h.Store.ProposalQuotaUsage(r.Context(), middleware.GetUserID(r.Context()))
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, model.ProposalQuota{
		Unlimited: canEditCatalog(r), Waiting: waiting, Limit: h.quotaLimit(accepted), Accepted: accepted,
		Base: h.Config.ProposalQuota, Max: maxProposalQuota, Today: today, DailyLimit: maxProposalsPerDay,
	})
}

// --- Modération ---

func (h *Handler) CountProposalsToReview(w http.ResponseWriter, r *http.Request) {
	if !canEditCatalog(r) {
		respondEditorsOnly(w)
		return
	}
	n, err := h.Store.CountProposalsToReview(r.Context(), middleware.GetUserID(r.Context()))
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, map[string]int{"count": n})
}

func sameJSON(a, b json.RawMessage) bool {
	var x, y any
	if json.Unmarshal(a, &x) != nil || json.Unmarshal(b, &y) != nil {
		return bytes.Equal(a, b)
	}
	return reflect.DeepEqual(x, y)
}

// conflicts lists the entities of the base changed (or deleted) since, and
// returns the snapshot it compared the base to.
func (h *Handler) conflicts(r *http.Request, p *model.Proposal, payload *model.CatalogExport) ([]model.ProposalConflict, *model.ProposalBase, error) {
	out := []model.ProposalConflict{}
	if payload == nil {
		return out, nil, nil
	}
	cur, err := h.snapshot(r, payload)
	if err != nil || p.Base == nil {
		return out, cur, err
	}
	proposedItems := map[uuid.UUID]json.RawMessage{}
	for _, it := range payload.Items {
		proposedItems[it.ID] = it.Attributes
	}
	proposedRels := map[uuid.UUID]json.RawMessage{}
	for _, rel := range payload.Relations {
		proposedRels[rel.ID] = rel.Attributes
	}
	check := func(kind string, base, current, proposed map[uuid.UUID]json.RawMessage) {
		for id, b := range base {
			c, exists := current[id]
			if exists && sameJSON(b, c) {
				continue
			}
			pr, ok := proposed[id]
			if !ok {
				continue // no longer in the (corrected) payload
			}
			conf := model.ProposalConflict{Kind: kind, ID: id, Base: b, Current: json.RawMessage("null"), Proposed: pr}
			if exists {
				conf.Current = c
			}
			out = append(out, conf)
		}
	}
	check("item", p.Base.Items, cur.Items, proposedItems)
	check("relation", p.Base.Relations, cur.Relations, proposedRels)
	for _, it := range payload.Items {
		base, known := p.Base.Tags[it.ID]
		current, exists := cur.Tags[it.ID]
		if it.Tags == nil || !known || !exists || slices.Equal(base, current) {
			continue // the proposal does not touch the tags, or nobody else did
		}
		tags := &model.TagConflict{Base: base, Current: current, Proposed: model.CleanTags(it.Tags)}
		i := slices.IndexFunc(out, func(c model.ProposalConflict) bool { return c.Kind == "item" && c.ID == it.ID })
		if i < 0 {
			out = append(out, model.ProposalConflict{Kind: "item", ID: it.ID,
				Base: p.Base.Items[it.ID], Current: cur.Items[it.ID], Proposed: it.Attributes})
			i = len(out) - 1
		}
		out[i].Tags = tags
	}
	return out, cur, nil
}

func respondConflicts(w http.ResponseWriter, conflicts []model.ProposalConflict) {
	respondJSON(w, http.StatusConflict, model.APIError{
		Error: "proposal_conflict", Message: "entities changed since the proposal was submitted",
		Details: map[string]any{"conflicts": conflicts},
	})
}

func (h *Handler) GetProposalConflicts(w http.ResponseWriter, r *http.Request) {
	if !canEditCatalog(r) {
		respondEditorsOnly(w)
		return
	}
	p, ok := h.loadProposal(w, r)
	if !ok {
		return
	}
	c, _, err := h.conflicts(r, p, p.Payload)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, c)
}

func (h *Handler) AcceptProposal(w http.ResponseWriter, r *http.Request) {
	p, ok := h.moderated(w, r)
	if !ok {
		return
	}
	var in model.ProposalAccept
	if r.ContentLength != 0 {
		if err := decodeJSON(w, r, &in); err != nil {
			respondDecodeError(w, err)
			return
		}
	}
	in.Comment = strings.TrimSpace(in.Comment)
	if utf8.RuneCountInString(in.Comment) > maxProposalText {
		respondError(w, http.StatusBadRequest, "bad_request", "comment: 10000 characters at most")
		return
	}
	me := middleware.GetUserID(r.Context())
	if p.Kind != model.ProposalCatalog {
		updated, err := h.Store.ReviewProposal(r.Context(), p.ID, model.ProposalAccepted, me, in.Comment)
		if err != nil {
			proposalStoreError(w, r, err)
			return
		}
		h.notifyProposal(r, p, model.NotifyProposalAccepted, p.AuthorID)
		respondJSON(w, http.StatusOK, updated)
		return
	}
	payload := p.Payload
	if in.Payload != nil {
		payload = in.Payload
	}
	if payload == nil {
		respondError(w, http.StatusBadRequest, "bad_request", "the proposal changes nothing")
		return
	}
	// Checked at acceptance too, whatever its origin: the correction of the editor, or a payload stored
	// before a field was refused (audit S-009).
	if !checkPayload(w, payload) {
		return
	}
	conflicts, seen, err := h.conflicts(r, p, payload)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	if len(conflicts) > 0 && !in.ConflictsResolved {
		respondConflicts(w, conflicts)
		return
	}
	// The writes are credited to the author of the proposal (history), not to the editor who accepts it.
	ctx := store.WithActor(r.Context(), store.Actor{UserID: p.AuthorID, Origin: store.OriginProposal, Ref: p.ID.String()})
	rep, err := h.Store.AcceptCatalogProposal(ctx, p.ID, me, payload, seen, in.Comment)
	if errors.Is(err, store.ErrProposalStale) {
		// Changed between the comparison and the write (audit Q-049): the reader has not seen these conflicts, even
		// when they settled others.
		if conflicts, _, err = h.conflicts(r, p, payload); err != nil {
			handleStoreError(w, r, err)
			return
		}
		respondConflicts(w, conflicts)
		return
	}
	if err != nil {
		proposalStoreError(w, r, err)
		return
	}
	if len(rep.Errors) > 0 {
		respondJSON(w, http.StatusUnprocessableEntity, model.APIError{
			Error: "proposal_invalid", Message: "the proposal does not import", Details: rep,
		})
		return
	}
	// L'historique crédite l'auteur ; la trace nomme qui a écrit le catalogue en acceptant.
	h.traceImport(r, rep, "proposal:"+p.ID.String())
	h.notifyProposal(r, p, model.NotifyProposalAccepted, p.AuthorID)
	updated, err := h.Store.GetProposal(r.Context(), p.ID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, updated)
}

func (h *Handler) decide(w http.ResponseWriter, r *http.Request, status string) {
	p, ok := h.moderated(w, r)
	if !ok {
		return
	}
	var in model.ProposalDecision
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	in.Comment = strings.TrimSpace(in.Comment)
	if in.Comment == "" || utf8.RuneCountInString(in.Comment) > maxProposalText {
		respondError(w, http.StatusBadRequest, "bad_request", "comment: 1 to 10000 characters")
		return
	}
	updated, err := h.Store.ReviewProposal(r.Context(), p.ID, status, middleware.GetUserID(r.Context()), in.Comment)
	if err != nil {
		proposalStoreError(w, r, err)
		return
	}
	kind := model.NotifyProposalRejected
	if status == model.ProposalChangesRequested {
		kind = model.NotifyProposalChangesRequested
	}
	h.notifyProposal(r, p, kind, p.AuthorID)
	respondJSON(w, http.StatusOK, updated)
}

func (h *Handler) RejectProposal(w http.ResponseWriter, r *http.Request) {
	h.decide(w, r, model.ProposalRejected)
}

func (h *Handler) RequestProposalChanges(w http.ResponseWriter, r *http.Request) {
	h.decide(w, r, model.ProposalChangesRequested)
}

// --- Discussion ---

func (h *Handler) ListProposalComments(w http.ResponseWriter, r *http.Request) {
	p, ok := h.loadProposal(w, r)
	if !ok {
		return
	}
	pg := parsePagination(r)
	list, total, err := h.Store.ListProposalComments(r.Context(), p.ID, pg)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	respondJSON(w, http.StatusOK, model.NewPaginatedResponse(list, total, pg))
}

func (h *Handler) CreateProposalComment(w http.ResponseWriter, r *http.Request) {
	p, ok := h.loadProposal(w, r)
	if !ok {
		return
	}
	if p.Final() {
		respondProposalState(w)
		return
	}
	var in struct {
		Body string `json:"body"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	in.Body = strings.TrimSpace(in.Body)
	if in.Body == "" || utf8.RuneCountInString(in.Body) > maxProposalText {
		respondError(w, http.StatusBadRequest, "bad_request", "body: 1 to 10000 characters")
		return
	}
	if h.limited(w, r, "comments", rateComments) {
		return
	}
	me := middleware.GetUserID(r.Context())
	c, err := h.Store.CreateProposalComment(r.Context(), p.ID, me, in.Body)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	h.trace(r, me, model.TraceProposalComment, model.TraceCreate, c.ID.String())
	h.notifyComment(r, p)
	respondJSON(w, http.StatusCreated, c)
}

// --- Doublons ---

// FindDuplicates lists the items of the same type that already carry a value
// of an `x-identifier` field of the attributes.
func (h *Handler) FindDuplicates(w http.ResponseWriter, r *http.Request) {
	var in model.DuplicateCheck
	if err := decodeJSON(w, r, &in); err != nil {
		respondDecodeError(w, err)
		return
	}
	it, err := h.Store.GetItemType(r.Context(), in.ItemTypeID)
	if err != nil {
		handleStoreError(w, r, err)
		return
	}
	out := []model.Duplicate{}
	seen := map[uuid.UUID]bool{}
	for _, f := range identifier.Fields(it.AttributesSchema) {
		values := identifier.Values(in.Attributes, f)
		if len(values) == 0 {
			continue
		}
		items, err := h.Store.FindItemsByAttribute(r.Context(), it.ID, f, values, false)
		if err != nil {
			handleStoreError(w, r, err)
			return
		}
		for _, item := range items {
			if seen[item.ID] || (in.ExcludeID != nil && item.ID == *in.ExcludeID) {
				continue
			}
			seen[item.ID] = true
			item.ItemType = it
			shared := values[0]
			for _, v := range identifier.Values(item.Attributes, f) {
				if slices.Contains(values, v) {
					shared = v
					break
				}
			}
			out = append(out, model.Duplicate{Field: strings.Join(f, "."), Value: shared, Item: item})
		}
	}
	respondJSON(w, http.StatusOK, out)
}
