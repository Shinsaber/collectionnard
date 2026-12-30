package model

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// Formats and version of the export files (GET /export, GET /collections/{id}/export).
const (
	CatalogFormat    = "collectionnard.catalog"
	CollectionFormat = "collectionnard.collection"
	ExportVersion    = 1
)

// CatalogExport is the whole catalogue: meta-types, items (with tag names) and
// relations, each list sorted by id. It is also the body of POST /import.
type CatalogExport struct {
	Format     string     `json:"format"`
	Version    int        `json:"version"`
	ExportedAt *time.Time `json:"exported_at,omitempty"`
	// License is the licence of the catalogue data (CATALOG_LICENSE, Phase 8), set by the
	// handler; ignored on import.
	License         string                 `json:"license,omitempty"`
	ItemTypes       []ExportItemType       `json:"item_types"`
	CollectionTypes []ExportCollectionType `json:"collection_types"`
	RelationTypes   []ExportRelationType   `json:"relation_types"`
	// ReviewTypes: absent from files older than I-0.
	ReviewTypes []ExportReviewType `json:"review_types,omitempty"`
	Items       []ExportItem       `json:"items"`
	Relations   []ExportRelation   `json:"relations"`
}

// EntityIDs lists the items and the relations of a file.
func (c *CatalogExport) EntityIDs() (items, relations []uuid.UUID) {
	items, relations = make([]uuid.UUID, 0, len(c.Items)), make([]uuid.UUID, 0, len(c.Relations))
	for _, it := range c.Items {
		items = append(items, it.ID)
	}
	for _, rel := range c.Relations {
		relations = append(relations, rel.ID)
	}
	return items, relations
}

// ExportItemType is an ItemType in an export. DisplayOrder absent on import: 100
// for a new type, the stored value is kept otherwise.
type ExportItemType struct {
	ExportMetaType
	DisplayOrder *int `json:"display_order,omitempty"`
	// ReviewTypeID absent on import keeps the stored value.
	ReviewTypeID *uuid.UUID `json:"review_type_id,omitempty"`
}

// ExportCollectionType is a CollectionType in an export. ItemTypeIDs absent on
// import keeps the stored list; an empty array allows every item type.
type ExportCollectionType struct {
	ExportMetaType
	ItemTypeIDs []uuid.UUID `json:"item_type_ids"`
}

// ExportReviewType is a ReviewType in an export. ContextRelationTypeIDs absent
// on import keeps the stored list; relation types unknown here are left out.
type ExportReviewType struct {
	ExportMetaType
	ContextRelationTypeIDs []uuid.UUID       `json:"context_relation_type_ids,omitempty"`
	ContextLabel           map[string]string `json:"context_label,omitempty"`
}

// ExportMetaType is the common part of the meta-types in an export.
type ExportMetaType struct {
	ID               uuid.UUID       `json:"id"`
	Name             string          `json:"name"`
	Description      *string         `json:"description,omitempty"`
	AttributesSchema json.RawMessage `json:"attributes_schema"`
}

// ExportRelationType is a RelationType with its allowed source / target item types.
type ExportRelationType struct {
	ExportMetaType
	SourceItemTypeIDs []uuid.UUID `json:"source_item_type_ids"`
	TargetItemTypeIDs []uuid.UUID `json:"target_item_type_ids"`
}

type ExportItem struct {
	ID         uuid.UUID       `json:"id"`
	ItemTypeID uuid.UUID       `json:"item_type_id"`
	Attributes json.RawMessage `json:"attributes"`
	// Tags: nil (absent) says nothing of the tags, which an import then keeps; an empty list removes them.
	Tags []string `json:"tags,omitzero"`
}

type ExportRelation struct {
	ID             uuid.UUID       `json:"id"`
	RelationTypeID uuid.UUID       `json:"relation_type_id"`
	SourceItemID   uuid.UUID       `json:"source_item_id"`
	TargetItemID   uuid.UUID       `json:"target_item_id"`
	Attributes     json.RawMessage `json:"attributes"`
}

// Entity names used in import reports.
const (
	EntityFile            = "file"
	EntityItemTypes       = "item_types"
	EntityCollectionTypes = "collection_types"
	EntityRelationTypes   = "relation_types"
	EntityReviewTypes     = "review_types"
	EntityItems           = "items"
	EntityRelations       = "relations"
	EntityCollection      = "collection"
)

// ImportCounts tallies the outcome of the entities of one list.
type ImportCounts struct {
	Created   int `json:"created"`
	Updated   int `json:"updated"`
	Unchanged int `json:"unchanged"`
	Removed   int `json:"removed,omitempty"` // collection import: items no longer in the file
}

// ImportError locates one rejected entity (Index -1: the file itself).
type ImportError struct {
	Entity  string     `json:"entity"`
	Index   int        `json:"index"`
	ID      *uuid.UUID `json:"id,omitempty"`
	Message string     `json:"message"`
	// Relation: what a refused relation links (EntityRelations of a catalogue import).
	Relation *RelationEnds `json:"relation,omitempty"`
}

// RelationEnds is the type and the ends of a relation.
type RelationEnds struct {
	RelationTypeID uuid.UUID `json:"relation_type_id"`
	SourceItemID   uuid.UUID `json:"source_item_id"`
	TargetItemID   uuid.UUID `json:"target_item_id"`
}

// MaxImportErrors caps the errors listed in a report.
const MaxImportErrors = 100

// ImportReport is the result of POST /import.
type ImportReport struct {
	DryRun       bool                     `json:"dry_run"`
	Applied      bool                     `json:"applied"`
	CollectionID *uuid.UUID               `json:"collection_id,omitempty"`
	Counts       map[string]*ImportCounts `json:"counts"`
	Errors       []ImportError            `json:"errors"`
}

// NewImportReport returns an empty report with every list counted.
func NewImportReport(dryRun bool) *ImportReport {
	r := &ImportReport{DryRun: dryRun, Counts: map[string]*ImportCounts{}, Errors: []ImportError{}}
	for _, e := range []string{EntityItemTypes, EntityCollectionTypes, EntityRelationTypes, EntityReviewTypes, EntityItems, EntityRelations} {
		r.Counts[e] = &ImportCounts{}
	}
	return r
}

// NewCollectionImportReport returns an empty report for POST /collections/import.
func NewCollectionImportReport(dryRun bool) *ImportReport {
	return &ImportReport{DryRun: dryRun, Errors: []ImportError{}, Counts: map[string]*ImportCounts{
		EntityCollection: {}, EntityItems: {},
	}}
}

// Fail records an error (beyond MaxImportErrors, errors are no longer listed
// but the import still fails).
func (r *ImportReport) Fail(entity string, index int, id *uuid.UUID, message string) {
	r.fail(ImportError{Entity: entity, Index: index, ID: id, Message: message})
}

// FailRelation is Fail for a relation of a catalogue import: it also records what the relation links.
func (r *ImportReport) FailRelation(index int, id *uuid.UUID, ends RelationEnds, message string) {
	r.fail(ImportError{Entity: EntityRelations, Index: index, ID: id, Message: message, Relation: &ends})
}

func (r *ImportReport) fail(e ImportError) {
	if len(r.Errors) < MaxImportErrors {
		r.Errors = append(r.Errors, e)
	}
}

// CollectionExport is one collection of a user and all its items.
type CollectionExport struct {
	Format     string                 `json:"format"`
	Version    int                    `json:"version"`
	ExportedAt time.Time              `json:"exported_at"`
	Collection CollectionExportHeader `json:"collection"`
	Items      []CollectionExportItem `json:"items"`
}

type CollectionExportHeader struct {
	ID             uuid.UUID      `json:"id"`
	Name           string         `json:"name"`
	Description    *string        `json:"description,omitempty"`
	CollectionType ExportMetaType `json:"collection_type"`
	// P7-1b; absent from older files. Unknown item types are ignored on import.
	ItemTypeIDs []uuid.UUID `json:"item_type_ids,omitempty"`
	DefaultSort string      `json:"default_sort,omitempty"`
	GroupBy     *uuid.UUID  `json:"group_by,omitempty"` // version 1.0, lot 6; unknown item type ignored on import
}

type CollectionExportItem struct {
	ID             uuid.UUID       `json:"id,omitempty"` // lot (P7-1); absent from older files
	ItemID         uuid.UUID       `json:"item_id"`
	Quantity       int             `json:"quantity,omitempty"` // absent: 1
	ItemType       string          `json:"item_type"`
	Label          string          `json:"label"`
	ItemAttributes json.RawMessage `json:"item_attributes"`
	Attributes     json.RawMessage `json:"attributes"`
	AddedAt        time.Time       `json:"added_at"`
}
