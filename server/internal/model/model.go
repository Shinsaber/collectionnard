// Package model defines the JSON structs exchanged by the API (entities, *Create /
// *Update inputs, Pagination, APIError), mirrored by web/src/api/types.ts.
// Dynamic attributes stay as json.RawMessage, validated against the JSON Schema of
// their meta-type.
package model

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"slices"
	"time"

	"github.com/google/uuid"
)

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

type LoginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

// LoginResponse answers a sign-in, a registration and a refresh. The refresh token (opaque, rotated at each use)
// goes in the session cookie only (Phase 8, lot 5b): no script of the page reads it.
type LoginResponse struct {
	Token     string `json:"token"`      // access token JWT (courte durée), gardé en mémoire par la page
	ExpiresIn int    `json:"expires_in"` // durée de vie de `token` en secondes
	User      User   `json:"user"`
}

// ---------------------------------------------------------------------------
// User
// ---------------------------------------------------------------------------

type User struct {
	ID          uuid.UUID  `json:"id"`
	Username    string     `json:"username"`
	Email       string     `json:"email"`
	Role        string     `json:"role"`
	DisplayName *string    `json:"display_name,omitempty"`
	Bio         *string    `json:"bio,omitempty"`
	Avatar      *string    `json:"avatar,omitempty"` // URL d'un envoi (/api/v1/uploads/…)
	DisabledAt  *time.Time `json:"disabled_at,omitempty"`
	// DisabledReason: why the account was disabled (Phase 8, lot 4b), shown to its holder at login.
	DisabledReason *string `json:"disabled_reason,omitempty"`
	// CanInvite: GET /auth/me only — the user may create invitations.
	ProfileVisibility string `json:"profile_visibility"`
	// AcceptsRecommendations: other members may recommend items to them (I-4).
	AcceptsRecommendations bool `json:"accepts_recommendations"`
	// OfflineCopy: the member asked for the offline copy of their collections (audit C-029).
	OfflineCopy bool `json:"offline_copy"`
	CanInvite   bool `json:"can_invite,omitempty"`
	// ProfileHidden: GET /auth/me, PUT /me/profile and sign-in answers only (Phase 8, lot 4c) — the profile is hidden by
	// the moderation; the display name, bio and avatar above are its copy set aside, read by its holder alone.
	ProfileHidden *ProfileHidden `json:"profile_hidden,omitempty"`
	// PendingTermsVersion: GET /auth/me and sign-in answers only — the version of
	// the terms the member must accept (POST /me/terms), nil when none.
	PendingTermsVersion *int      `json:"pending_terms_version,omitempty"`
	CreatedAt           time.Time `json:"created_at"`
	UpdatedAt           time.Time `json:"updated_at"`
}

// ---------------------------------------------------------------------------
// ItemType
// ---------------------------------------------------------------------------

type ItemType struct {
	ID               uuid.UUID       `json:"id"`
	Name             string          `json:"name"`
	Description      *string         `json:"description,omitempty"`
	AttributesSchema json.RawMessage `json:"attributes_schema"`
	DisplayOrder     int             `json:"display_order"`
	// ReviewTypeID: criteria of its reviews; nil = reviews closed on this type.
	ReviewTypeID *uuid.UUID `json:"review_type_id"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
}

type ItemTypeCreate struct {
	Name             string          `json:"name"`
	Description      *string         `json:"description,omitempty"`
	AttributesSchema json.RawMessage `json:"attributes_schema"`
	DisplayOrder     *int            `json:"display_order,omitempty"`
	ReviewTypeID     *uuid.UUID      `json:"review_type_id,omitempty"`
}

type ItemTypeUpdate struct {
	Name             *string         `json:"name,omitempty"`
	Description      *string         `json:"description,omitempty"`
	AttributesSchema json.RawMessage `json:"attributes_schema,omitempty"`
	DisplayOrder     *int            `json:"display_order,omitempty"`
	// ReviewTypeID: absent keeps the type, null closes the reviews.
	ReviewTypeID OptionalUUID `json:"review_type_id"`
}

// ---------------------------------------------------------------------------
// RelationType
// ---------------------------------------------------------------------------

type RelationType struct {
	ID                uuid.UUID       `json:"id"`
	Name              string          `json:"name"`
	Description       *string         `json:"description,omitempty"`
	SourceItemTypeIDs []uuid.UUID     `json:"source_item_type_ids"`
	TargetItemTypeIDs []uuid.UUID     `json:"target_item_type_ids"`
	SourceItemTypes   []ItemType      `json:"source_item_types,omitempty"`
	TargetItemTypes   []ItemType      `json:"target_item_types,omitempty"`
	AttributesSchema  json.RawMessage `json:"attributes_schema"`
	CreatedAt         time.Time       `json:"created_at"`
	UpdatedAt         time.Time       `json:"updated_at"`
}

type RelationTypeCreate struct {
	Name              string          `json:"name"`
	Description       *string         `json:"description,omitempty"`
	SourceItemTypeIDs []uuid.UUID     `json:"source_item_type_ids"`
	TargetItemTypeIDs []uuid.UUID     `json:"target_item_type_ids"`
	AttributesSchema  json.RawMessage `json:"attributes_schema,omitempty"`
}

type RelationTypeUpdate struct {
	Name              *string         `json:"name,omitempty"`
	Description       *string         `json:"description,omitempty"`
	SourceItemTypeIDs []uuid.UUID     `json:"source_item_type_ids,omitempty"`
	TargetItemTypeIDs []uuid.UUID     `json:"target_item_type_ids,omitempty"`
	AttributesSchema  json.RawMessage `json:"attributes_schema,omitempty"`
}

// ---------------------------------------------------------------------------
// CollectionType
// ---------------------------------------------------------------------------

type CollectionType struct {
	ID               uuid.UUID       `json:"id"`
	Name             string          `json:"name"`
	Description      *string         `json:"description,omitempty"`
	AttributesSchema json.RawMessage `json:"attributes_schema"`
	// ItemTypeIDs: item types allowed in its collections (empty = every type).
	ItemTypeIDs []uuid.UUID `json:"item_type_ids"`
	CreatedAt   time.Time   `json:"created_at"`
	UpdatedAt   time.Time   `json:"updated_at"`
}

type CollectionTypeCreate struct {
	Name             string          `json:"name"`
	Description      *string         `json:"description,omitempty"`
	AttributesSchema json.RawMessage `json:"attributes_schema,omitempty"`
	ItemTypeIDs      []uuid.UUID     `json:"item_type_ids,omitempty"`
}

type CollectionTypeUpdate struct {
	Name             *string         `json:"name,omitempty"`
	Description      *string         `json:"description,omitempty"`
	AttributesSchema json.RawMessage `json:"attributes_schema,omitempty"`
	// ItemTypeIDs: nil keeps the list, an empty array allows every type.
	ItemTypeIDs *[]uuid.UUID `json:"item_type_ids,omitempty"`
}

// ---------------------------------------------------------------------------
// Item
// ---------------------------------------------------------------------------

type Item struct {
	ID         uuid.UUID       `json:"id"`
	ItemTypeID uuid.UUID       `json:"item_type_id"`
	ItemType   *ItemType       `json:"item_type,omitempty"`
	Attributes json.RawMessage `json:"attributes"`
	Tags       []Tag           `json:"tags,omitempty"`
	CreatedAt  time.Time       `json:"created_at"`
	UpdatedAt  time.Time       `json:"updated_at"`
}

type ItemCreate struct {
	ItemTypeID uuid.UUID       `json:"item_type_id"`
	Attributes json.RawMessage `json:"attributes"`
	Tags       []string        `json:"tags,omitempty"`
}

type ItemUpdate struct {
	Attributes json.RawMessage `json:"attributes,omitempty"`
	Tags       *[]string       `json:"tags,omitempty"`
}

// ---------------------------------------------------------------------------
// ItemRelation
// ---------------------------------------------------------------------------

type ItemRelation struct {
	ID             uuid.UUID       `json:"id"`
	RelationTypeID uuid.UUID       `json:"relation_type_id"`
	RelationType   *RelationType   `json:"relation_type,omitempty"`
	SourceItemID   uuid.UUID       `json:"source_item_id"`
	SourceItem     *Item           `json:"source_item,omitempty"`
	TargetItemID   uuid.UUID       `json:"target_item_id"`
	TargetItem     *Item           `json:"target_item,omitempty"`
	Attributes     json.RawMessage `json:"attributes"`
	CreatedAt      time.Time       `json:"created_at"`
	UpdatedAt      time.Time       `json:"updated_at"`
}

type ItemRelationCreate struct {
	RelationTypeID uuid.UUID       `json:"relation_type_id"`
	SourceItemID   uuid.UUID       `json:"source_item_id"`
	TargetItemID   uuid.UUID       `json:"target_item_id"`
	Attributes     json.RawMessage `json:"attributes,omitempty"`
}

type ItemRelationUpdate struct {
	Attributes json.RawMessage `json:"attributes"`
}

// ---------------------------------------------------------------------------
// Collection
// ---------------------------------------------------------------------------

type Collection struct {
	ID               uuid.UUID       `json:"id"`
	UserID           uuid.UUID       `json:"user_id"`
	CollectionTypeID uuid.UUID       `json:"collection_type_id"`
	CollectionType   *CollectionType `json:"collection_type,omitempty"`
	Name             string          `json:"name"`
	Description      *string         `json:"description,omitempty"`
	ItemCount        int             `json:"item_count"`
	CopyCount        int             `json:"copy_count"`
	Visibility       string          `json:"visibility"`
	// ItemTypeIDs: the item types the owner accepts (P7-1b), within those of the
	// CollectionType; empty = all those of the type.
	ItemTypeIDs []uuid.UUID `json:"item_type_ids"`
	// DefaultSort: order of the lots when the list is read without `sort`; "" = latest added.
	DefaultSort string `json:"default_sort"`
	// GroupBy: item type of the parents that group the lots when the collection opens (version 1.0, lot 6); nil = plain list.
	GroupBy *uuid.UUID `json:"group_by"`
	// HiddenFields: nil = the x-private properties of the CollectionType (JSON null).
	HiddenFields []string  `json:"hidden_fields"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type CollectionCreate struct {
	CollectionTypeID uuid.UUID   `json:"collection_type_id"`
	Name             string      `json:"name"`
	Description      *string     `json:"description,omitempty"`
	ItemTypeIDs      []uuid.UUID `json:"item_type_ids,omitempty"`
	DefaultSort      string      `json:"default_sort,omitempty"`
	GroupBy          *uuid.UUID  `json:"group_by,omitempty"`
}

type CollectionUpdate struct {
	Name         *string         `json:"name,omitempty"`
	Description  *string         `json:"description,omitempty"`
	Visibility   *string         `json:"visibility,omitempty"`
	HiddenFields OptionalStrings `json:"hidden_fields"`
	ItemTypeIDs  *[]uuid.UUID    `json:"item_type_ids,omitempty"` // absent: unchanged; [] = all those of the type
	DefaultSort  *string         `json:"default_sort,omitempty"`
	GroupBy      OptionalUUID    `json:"group_by"`
}

// AcceptedItemTypes lists the item types the collection accepts: its own list
// within that of its CollectionType (when joined); empty = all.
func (c *Collection) AcceptedItemTypes() []uuid.UUID {
	var limit []uuid.UUID
	if c.CollectionType != nil {
		limit = c.CollectionType.ItemTypeIDs
	}
	switch {
	case len(c.ItemTypeIDs) == 0:
		return limit
	case len(limit) == 0:
		return c.ItemTypeIDs
	}
	var out []uuid.UUID
	for _, id := range c.ItemTypeIDs {
		if slices.Contains(limit, id) {
			out = append(out, id)
		}
	}
	if len(out) == 0 { // list emptied by a later restriction of the type
		return limit
	}
	return out
}

// SpecializedType is the only item type a specialized collection accepts
// (P7-1b): its attributes can sort the lots. nil for a generic collection.
func (c *Collection) SpecializedType() *uuid.UUID {
	if ids := c.AcceptedItemTypes(); len(ids) == 1 {
		return &ids[0]
	}
	return nil
}

// ---------------------------------------------------------------------------
// CollectionItem
// ---------------------------------------------------------------------------

// CollectionItem is a lot (P7-1): one or more identical copies of an item in a
// collection. An item may form several lots of the same collection.
type CollectionItem struct {
	ID           uuid.UUID       `json:"id"`
	CollectionID uuid.UUID       `json:"collection_id"`
	ItemID       uuid.UUID       `json:"item_id"`
	Item         *Item           `json:"item,omitempty"`
	Quantity     int             `json:"quantity"`
	Attributes   json.RawMessage `json:"attributes"`
	CreatedAt    time.Time       `json:"created_at"`
	UpdatedAt    time.Time       `json:"updated_at"`
	// Loans: the loans in progress of the lot (P7-3), in the owner's list only.
	Loans []Loan `json:"loans,omitempty"`
	// Reservations: the gift reservations of the lot (P7-4), for the owner's friends only.
	Reservations []GiftReservation `json:"reservations,omitempty"`
	// Gifts: the gifts handed over on the lot, waiting for the owner to
	// confirm (P7-4b), in the owner's list only.
	Gifts []GiftReservation `json:"gifts,omitempty"`
}

// MaxQuantity bounds the copies of a lot (CHECK of collection_items).
const MaxQuantity = 100000

type CollectionItemAdd struct {
	ItemID     uuid.UUID       `json:"item_id"`
	Attributes json.RawMessage `json:"attributes,omitempty"`
	Quantity   *int            `json:"quantity,omitempty"` // absent: 1
}

type CollectionItemUpdate struct {
	Attributes json.RawMessage `json:"attributes"`
	Quantity   *int            `json:"quantity,omitempty"` // absent: unchanged
}

// MaxBatch bounds the items or lots of one batch action.
const MaxBatch = 500

// Bounds of what an account keeps in its collections, whatever the type
// (docs/decisions.md § 12, « Seuils à revoir quand l'instance grandit »).
const (
	// MaxLotAttributes is the size in bytes of the attributes of a lot (audit
	// S-032): a page of a public collection returns those of a hundred lots.
	MaxLotAttributes = 16 << 10
	// MaxImportEntries is the number of entries of an imported collection (audit S-034).
	MaxImportEntries = 20_000
)

// ErrLotAttributesTooLarge: the attributes of a lot exceed MaxLotAttributes.
var ErrLotAttributesTooLarge = fmt.Errorf("the attributes of a lot take %d bytes at most", MaxLotAttributes)

// CheckLotAttributes refuses attributes over MaxLotAttributes, as they are stored: without the blanks of the request.
func CheckLotAttributes(attrs json.RawMessage) error {
	if len(attrs) <= MaxLotAttributes {
		return nil
	}
	var compact bytes.Buffer
	if json.Compact(&compact, attrs) != nil || compact.Len() > MaxLotAttributes {
		return ErrLotAttributesTooLarge
	}
	return nil
}

// CollectionItemsAdd adds several items at once, one new lot each, with the same attributes and quantity.
type CollectionItemsAdd struct {
	ItemIDs    []uuid.UUID     `json:"item_ids"`
	Attributes json.RawMessage `json:"attributes,omitempty"`
	Quantity   *int            `json:"quantity,omitempty"` // absent: 1
}

// CollectionLotsUpdate writes the given properties in every lot; the others are unchanged.
type CollectionLotsUpdate struct {
	LotIDs     []uuid.UUID     `json:"lot_ids"`
	Attributes json.RawMessage `json:"attributes"`
}

// CollectionLotsMove moves lots to another collection of the user; Attributes
// replace theirs when the collection type changes.
type CollectionLotsMove struct {
	LotIDs       []uuid.UUID     `json:"lot_ids"`
	CollectionID uuid.UUID       `json:"collection_id"`
	Attributes   json.RawMessage `json:"attributes,omitempty"`
}

// CollectionLotsRemove removes several lots.
type CollectionLotsRemove struct {
	LotIDs []uuid.UUID `json:"lot_ids"`
}

// ItemIDs names several items of the catalogue.
type ItemIDs struct {
	ItemIDs []uuid.UUID `json:"item_ids"`
}

// BatchResult counts the lots of a batch action.
type BatchResult struct {
	Count int `json:"count"`
}

// CollectionLotSplit moves Quantity copies of a lot to a new lot of the same item.
type CollectionLotSplit struct {
	Quantity   int             `json:"quantity"`
	Attributes json.RawMessage `json:"attributes,omitempty"` // absent: copy of the lot's
}

// CollectionLotMerge adds the copies of a lot to Into, then removes it.
type CollectionLotMerge struct {
	Into uuid.UUID `json:"into"`
}

// OfflineEntry: an item of one of the user's collections, with its contextual attributes.
type OfflineEntry struct {
	ID           uuid.UUID       `json:"id"`
	CollectionID uuid.UUID       `json:"collection_id"`
	ItemID       uuid.UUID       `json:"item_id"`
	Quantity     int             `json:"quantity"`
	Attributes   json.RawMessage `json:"attributes"`
	AddedAt      time.Time       `json:"added_at"`
}

// OfflineSnapshot (GET /me/offline): everything the mobile app keeps to show the
// user's collections without network. Items are listed once, even when they are in
// several collections; the meta-types carry the schemas used for display.
type OfflineSnapshot struct {
	GeneratedAt     time.Time        `json:"generated_at"`
	User            User             `json:"user"`
	ItemTypes       []ItemType       `json:"item_types"`
	CollectionTypes []CollectionType `json:"collection_types"`
	Collections     []Collection     `json:"collections"`
	Items           []Item           `json:"items"`
	Entries         []OfflineEntry   `json:"entries"`
}

// RelatedCollection: a collection holding a linked item, with the item's
// contextual attributes there (read with the CollectionType schema).
type RelatedCollection struct {
	ID               uuid.UUID       `json:"id"`
	Name             string          `json:"name"`
	CollectionTypeID uuid.UUID       `json:"collection_type_id"`
	LotID            uuid.UUID       `json:"lot_id"`
	Quantity         int             `json:"quantity"`
	Attributes       json.RawMessage `json:"attributes"`
}

// RelatedItemCollections: an item linked to a given item, and the collections
// of the current user that contain it (GET /items/{id}/relations/collections).
type RelatedItemCollections struct {
	ItemID      uuid.UUID           `json:"item_id"`
	Collections []RelatedCollection `json:"collections"`
}

// ItemCollectionMembership is a lot of a given item in a collection of the user
// (one entry per lot), with its contextual attributes.
type ItemCollectionMembership struct {
	Collection Collection      `json:"collection"`
	LotID      uuid.UUID       `json:"lot_id"`
	Quantity   int             `json:"quantity"`
	Attributes json.RawMessage `json:"attributes"`
}

// ---------------------------------------------------------------------------
// Tag
// ---------------------------------------------------------------------------

type Tag struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

// ---------------------------------------------------------------------------
// Graph
// ---------------------------------------------------------------------------

type GraphNode struct {
	ID         uuid.UUID       `json:"id"`
	Type       string          `json:"type"`
	Label      string          `json:"label"`
	Attributes json.RawMessage `json:"attributes"`
	Depth      int             `json:"depth"`
}

type GraphEdge struct {
	SourceID     uuid.UUID       `json:"source_id"`
	TargetID     uuid.UUID       `json:"target_id"`
	RelationType string          `json:"relation_type"`
	Attributes   json.RawMessage `json:"attributes"`
}

type GraphResponse struct {
	Root      GraphNode   `json:"root"`
	Nodes     []GraphNode `json:"nodes"`
	Edges     []GraphEdge `json:"edges"`
	Truncated bool        `json:"truncated"` // exploration arrêtée par la limite de nœuds (GRAPH_MAX_NODES)
}

// UploadResponse is returned by POST /uploads.
type UploadResponse struct {
	URL      string `json:"url"`
	Filename string `json:"filename"`
	Size     int64  `json:"size"`   // octets réellement écrits
	Reused   bool   `json:"reused"` // fichier identique déjà présent : même URL, rien de réécrit
}

// UploadFileInfo describes a stored upload (purge report).
type UploadFileInfo struct {
	Filename   string    `json:"filename"`
	Size       int64     `json:"size"`
	ModifiedAt time.Time `json:"modified_at"`
}

// UploadPurgeReport is returned by POST /uploads/purge: the unused files
// (deleted unless dry_run), and what was kept.
type UploadPurgeReport struct {
	DryRun     bool             `json:"dry_run"`
	Applied    bool             `json:"applied"`
	Files      []UploadFileInfo `json:"files"`
	TotalSize  int64            `json:"total_size"`
	Referenced int              `json:"referenced"` // fichiers encore utilisés
	Recent     int              `json:"recent"`     // inutilisés mais dans le délai de grâce
	GraceHours int              `json:"grace_hours"`
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

type ItemsByType struct {
	TypeID   uuid.UUID `json:"type_id"`
	TypeName string    `json:"type_name"`
	Count    int       `json:"count"`
}

type Stats struct {
	ItemsByType      []ItemsByType `json:"items_by_type"`
	TotalItems       int           `json:"total_items"`
	TotalCollections int           `json:"total_collections"`
	TotalRelations   int           `json:"total_relations"`
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

type Pagination struct {
	Page    int
	PerPage int
}

func (p Pagination) Offset() int {
	return (p.Page - 1) * p.PerPage
}

type PaginatedResponse struct {
	Data       any `json:"data"`
	Total      int `json:"total"`
	Page       int `json:"page"`
	PerPage    int `json:"per_page"`
	TotalPages int `json:"total_pages"`
}

// NewPaginatedResponse wraps one page of a list. A nil slice (nothing found)
// becomes an empty one: `data` is always a JSON array, never null (audit U-004).
func NewPaginatedResponse(data any, total int, pg Pagination) PaginatedResponse {
	if v := reflect.ValueOf(data); v.Kind() == reflect.Slice && v.IsNil() {
		data = reflect.MakeSlice(v.Type(), 0, 0).Interface()
	}
	totalPages := int(math.Ceil(float64(total) / float64(pg.PerPage)))
	return PaginatedResponse{
		Data:       data,
		Total:      total,
		Page:       pg.Page,
		PerPage:    pg.PerPage,
		TotalPages: totalPages,
	}
}

// ---------------------------------------------------------------------------
// API Error
// ---------------------------------------------------------------------------

type APIError struct {
	Error   string `json:"error"`
	Message string `json:"message"`
	Details any    `json:"details,omitempty"`
}
