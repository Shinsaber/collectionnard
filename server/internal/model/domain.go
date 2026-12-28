package model

import "github.com/google/uuid"

// DomainFormat identifies a domain package file (server/internal/domains/packages).
const DomainFormat = "collectionnard.domain"

// DomainPackage is a set of meta-types (types of a collection domain: TV, books…)
// installable on an instance. Types keep fixed UUIDs across instances.
type DomainPackage struct {
	Format         string            `json:"format"`
	Version        int               `json:"version"`
	ID             string            `json:"id"`
	PackageVersion int               `json:"package_version"`
	Title          map[string]string `json:"title"`
	Description    map[string]string `json:"description"`
	// Requires: packages whose types this one uses (relation ends: Person, Publisher…), installed first.
	Requires        []string               `json:"requires,omitempty"`
	ItemTypes       []ExportItemType       `json:"item_types"`
	CollectionTypes []ExportCollectionType `json:"collection_types"`
	RelationTypes   []ExportRelationType   `json:"relation_types"`
	ReviewTypes     []ExportReviewType     `json:"review_types,omitempty"`
	// Removals: properties the package took away from its types, with the version that did.
	Removals []DomainRemoval `json:"removals,omitempty"`
}

// DomainRemoval declares that a property left a type of the package at version
// Since: an instance installed before drops it from the type, even changed
// locally, and from the values of its instances. Without a declaration, a merge
// keeps the property, and the values stay in any case (audit C-018).
type DomainRemoval struct {
	Type     uuid.UUID `json:"type"`
	Property string    `json:"property"`
	Since    int       `json:"since"`
}

// DomainRemoved is a property removed by an install, with the number of
// instances (items, relations, lots or reviews) that had a value.
type DomainRemoved struct {
	Property  string `json:"property"`
	Instances int    `json:"instances"`
}

// Domain install states (DomainInfo.Status).
const (
	DomainNotInstalled    = "not_installed"
	DomainUpToDate        = "up_to_date"
	DomainUpdateAvailable = "update_available"
)

// DomainInfo describes a package and its state on the instance (GET /domains).
type DomainInfo struct {
	ID               string            `json:"id"`
	Title            map[string]string `json:"title"`
	Description      map[string]string `json:"description"`
	PackageVersion   int               `json:"package_version"`
	InstalledVersion *int              `json:"installed_version,omitempty"`
	// Requires: packages installed first with this one (ids).
	Requires []string `json:"requires"`
	Status   string   `json:"status"`
	// ModifiedLocally: at least one installed type differs from the package version it came from.
	ModifiedLocally bool `json:"modified_locally"`
	ItemTypes       int  `json:"item_types"`
	RelationTypes   int  `json:"relation_types"`
	CollectionTypes int  `json:"collection_types"`
	ReviewTypes     int  `json:"review_types"`
}

// Outcomes of a meta-type in a domain install (DomainInstallEntry.Outcome).
const (
	DomainCreated   = "created"   // absent : créé depuis le paquet
	DomainUpdated   = "updated"   // non modifié localement : remplacé par la nouvelle version
	DomainMerged    = "merged"    // modifié localement : ajouts du paquet fusionnés, modifications gardées
	DomainUnchanged = "unchanged" // rien à changer
	DomainSkipped   = "skipped"   // supprimé localement depuis l'installation, ou relation dont les types manquent : pas écrit
)

// DomainInstallEntry is the outcome for one meta-type of the package.
type DomainInstallEntry struct {
	Entity  string    `json:"entity"` // item_types | collection_types | relation_types | review_types
	ID      uuid.UUID `json:"id"`
	Name    string    `json:"name"`
	Outcome string    `json:"outcome"`
	// Conflicts: paths changed both locally and in the package; the local value is kept.
	Conflicts []string `json:"conflicts,omitempty"`
	// MissingTypes: item types referenced by the package (relation ends, allowed
	// types) that are not on the instance (domain not installed): left out.
	MissingTypes []uuid.UUID `json:"missing_types,omitempty"`
	// Removed: properties the package removed from the type (Removals), values included.
	Removed []DomainRemoved `json:"removed,omitempty"`
}

// DomainInstallReport answers POST /domains/{id}/install.
type DomainInstallReport struct {
	DryRun      bool   `json:"dry_run"`
	Applied     bool   `json:"applied"`
	Domain      string `json:"domain"`
	FromVersion *int   `json:"from_version,omitempty"`
	ToVersion   int    `json:"to_version"`
	// Required: packages this one requires that were not installed, installed first in
	// the same transaction (one report each).
	Required []*DomainInstallReport `json:"required,omitempty"`
	// NotRefreshed: other installed packages that no longer merge after this one (their report, with its
	// errors): the relations this package completes are missing (audit Q-047).
	NotRefreshed []*DomainInstallReport `json:"not_refreshed,omitempty"`
	Entries      []DomainInstallEntry   `json:"entries"`
	Errors       []ImportError          `json:"errors"`
}
