package model

import (
	"encoding/json"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Proposal kinds and states (P4-3b).
const (
	ProposalCatalog          = "catalog"
	ProposalSchemaSuggestion = "schema_suggestion"
	ProposalReport           = "report"

	ProposalDraft            = "draft"
	ProposalPending          = "pending"
	ProposalChangesRequested = "changes_requested"
	ProposalAccepted         = "accepted"
	ProposalRejected         = "rejected"
	ProposalWithdrawn        = "withdrawn"
)

// ProposalBase is the snapshot of the existing entities a catalog proposal
// changes, taken at submission (id → attributes, id → sorted tag names).
type ProposalBase struct {
	Items     map[uuid.UUID]json.RawMessage `json:"items"`
	Relations map[uuid.UUID]json.RawMessage `json:"relations"`
	Tags      map[uuid.UUID][]string        `json:"tags"`
	// Merged: entities that replaced a duplicate the proposal was about. Their
	// snapshot is what its author read, the duplicate, and a submission keeps it
	// (audit Q-050).
	Merged []uuid.UUID `json:"merged,omitempty"`
}

// NewProposalBase returns an empty snapshot.
func NewProposalBase() *ProposalBase {
	return &ProposalBase{Items: map[uuid.UUID]json.RawMessage{}, Relations: map[uuid.UUID]json.RawMessage{}, Tags: map[uuid.UUID][]string{}}
}

// Follow makes an entity stand for the duplicate it replaced.
func (b *ProposalBase) Follow(retired, kept uuid.UUID) {
	b.Forget(retired)
	if !slices.Contains(b.Merged, kept) {
		b.Merged = append(b.Merged, kept)
	}
}

// Forget removes what the snapshot says of an entity.
func (b *ProposalBase) Forget(id uuid.UUID) {
	delete(b.Items, id)
	delete(b.Relations, id)
	delete(b.Tags, id)
	b.Merged = slices.DeleteFunc(b.Merged, func(m uuid.UUID) bool { return m == id })
}

// KeepMerged keeps, in a snapshot just taken, what a merge recorded in the
// former one (nil: none) of the entities the proposal still changes.
func (b *ProposalBase) KeepMerged(former *ProposalBase) {
	if former == nil {
		return
	}
	for _, id := range former.Merged {
		_, item := b.Items[id]
		_, relation := b.Relations[id]
		if !item && !relation {
			continue
		}
		if item {
			b.Items[id], b.Tags[id] = former.Items[id], former.Tags[id]
		} else {
			b.Relations[id] = former.Relations[id]
		}
		b.Merged = append(b.Merged, id)
	}
}

// Proposal is a member's proposal: catalog change, field suggestion or report.
type Proposal struct {
	ID          uuid.UUID      `json:"id"`
	Kind        string         `json:"kind"`
	Status      string         `json:"status"`
	Title       string         `json:"title"`
	Description *string        `json:"description,omitempty"`
	Payload     *CatalogExport `json:"payload,omitempty"`
	Base        *ProposalBase  `json:"base,omitempty"`
	// LinkedItems names the ends of the proposed relations that are not in the payload (GET /proposals/{id} only).
	LinkedItems    []ProposalItemRef `json:"linked_items,omitempty"`
	ItemID         *uuid.UUID        `json:"item_id,omitempty"`
	AuthorID       uuid.UUID         `json:"-"`
	Author         Owner             `json:"author"`
	AuthorDisabled bool              `json:"author_disabled,omitempty"`
	ReviewerID     *uuid.UUID        `json:"-"`
	Reviewer       *Owner            `json:"reviewer,omitempty"`
	ReviewComment  *string           `json:"review_comment,omitempty"`
	CommentCount   int               `json:"comment_count"`
	CreatedAt      time.Time         `json:"created_at"`
	UpdatedAt      time.Time         `json:"updated_at"`
	SubmittedAt    *time.Time        `json:"submitted_at,omitempty"`
	DecidedAt      *time.Time        `json:"decided_at,omitempty"`
}

// Final tells whether the proposal can no longer change.
func (p *Proposal) Final() bool {
	return p.Status == ProposalAccepted || p.Status == ProposalRejected || p.Status == ProposalWithdrawn
}

// ProposalInput creates (Kind, Submit) or updates a proposal.
type ProposalInput struct {
	Kind        string         `json:"kind"`
	Title       string         `json:"title"`
	Description string         `json:"description"`
	Payload     *CatalogExport `json:"payload"`
	ItemID      *uuid.UUID     `json:"item_id"`
	Submit      bool           `json:"submit"`
}

// ProposalDecision is the body of reject / request-changes.
type ProposalDecision struct {
	Comment string `json:"comment"`
}

// ProposalAccept is the body of accept.
type ProposalAccept struct {
	Payload           *CatalogExport `json:"payload"`
	ConflictsResolved bool           `json:"conflicts_resolved"`
	Comment           string         `json:"comment"`
}

// ProposalConflict: an entity changed since the proposal was submitted.
type ProposalConflict struct {
	Kind     string          `json:"kind"` // item | relation
	ID       uuid.UUID       `json:"id"`
	Base     json.RawMessage `json:"base"`
	Current  json.RawMessage `json:"current"`
	Proposed json.RawMessage `json:"proposed"`
	// Tags: the tags of the item changed since, and the proposal gives some.
	Tags *TagConflict `json:"tags,omitempty"`
}

// TagConflict holds the three states of the tags of an item.
type TagConflict struct {
	Base     []string `json:"base"`
	Current  []string `json:"current"`
	Proposed []string `json:"proposed"`
}

// ProposalItemRef names an item of the catalogue a proposal links without changing it.
type ProposalItemRef struct {
	ID         uuid.UUID `json:"id"`
	ItemTypeID uuid.UUID `json:"item_type_id"`
	Label      string    `json:"label"`
}

// CleanTags returns the names as the catalogue stores them: lowercased, trimmed, sorted, each once.
func CleanTags(names []string) []string {
	out := make([]string, 0, len(names))
	for _, n := range names {
		if n = strings.ToLower(strings.TrimSpace(n)); n != "" {
			out = append(out, n)
		}
	}
	slices.Sort(out)
	return slices.Compact(out)
}

// ProposalComment is one message of a proposal discussion.
type ProposalComment struct {
	ID         uuid.UUID `json:"id"`
	ProposalID uuid.UUID `json:"-"`
	AuthorID   uuid.UUID `json:"-"`
	Author     Owner     `json:"author"`
	Body       string    `json:"body"`
	CreatedAt  time.Time `json:"created_at"`
}

// ProposalFilter selects proposals: an author (mine) or the review queue.
type ProposalFilter struct {
	AuthorID      *uuid.UUID
	ExcludeAuthor *uuid.UUID // review queue: never one's own
	Review        bool       // no drafts, pending first
	Status        string
}

// DuplicateCheck is the body of POST /items/duplicates.
type DuplicateCheck struct {
	ItemTypeID uuid.UUID       `json:"item_type_id"`
	Attributes json.RawMessage `json:"attributes"`
	ExcludeID  *uuid.UUID      `json:"exclude_id"`
}

// Duplicate is an existing item carrying the same identifier value.
type Duplicate struct {
	Field string `json:"field"`
	Value string `json:"value"`
	Item  Item   `json:"item"`
}

// ProposalQuota is the response of GET /proposals/quota.
type ProposalQuota struct {
	Unlimited  bool `json:"unlimited"`
	Waiting    int  `json:"waiting"`
	Limit      int  `json:"limit"`
	Accepted   int  `json:"accepted"`
	Base       int  `json:"base"`
	Max        int  `json:"max"`
	Today      int  `json:"today"`
	DailyLimit int  `json:"daily_limit"`
}
