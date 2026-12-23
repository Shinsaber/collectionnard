package model

import (
	"encoding/json"

	"github.com/google/uuid"
)

// NotifyReviewMerged tells a member that, two records having been merged, only
// their latest review was kept (version 1.0, lot 7).
const NotifyReviewMerged = "review_merged"

// HistoryMerged is the HistoryEntry.Kind of the retired record of a merge.
const HistoryMerged = "merged"

// ItemMerge is the body of POST /items/{id}/merge: the item of the path is kept.
type ItemMerge struct {
	ItemID uuid.UUID `json:"item_id"` // the duplicate, removed
	// Attributes of the kept item after the merge; absent: its own, completed by those of the duplicate.
	Attributes json.RawMessage `json:"attributes,omitempty"`
	DryRun     bool            `json:"dry_run"`
}

// ItemMergeReport says what a merge did, or would do (dry run).
type ItemMergeReport struct {
	DryRun     bool            `json:"dry_run"`
	KeptID     uuid.UUID       `json:"kept_id"`
	RetiredID  uuid.UUID       `json:"retired_id"`
	Attributes json.RawMessage `json:"attributes"`
	// Conflicts lists the properties both items fill differently; Attributes keeps those of the kept one
	// unless the request chose.
	Conflicts []string `json:"conflicts"`

	RelationsMoved   int `json:"relations_moved"`
	RelationsMerged  int `json:"relations_merged"`  // the kept item had the same one
	RelationsRemoved int `json:"relations_removed"` // between the two items
	Lots             int `json:"lots"`
	ReviewsMoved     int `json:"reviews_moved"`
	ReviewsRemoved   int `json:"reviews_removed"` // the older of two by the same member
	Articles         int `json:"articles"`
	Recommendations  int `json:"recommendations"`
	Proposals        int `json:"proposals"`

	// ReviewAuthors are the members whose older review was removed.
	ReviewAuthors []uuid.UUID `json:"-"`
}
