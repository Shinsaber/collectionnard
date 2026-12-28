// Package domains holds the installable domain packages (meta-types of a kind of
// collection: TV series, books…) and plans their installation on an instance:
// a type the instance changed is merged (Merge3), never overwritten.
package domains

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"slices"
	"sort"
	"strings"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
)

//go:embed packages/*.json
var files embed.FS

// All returns the packages built into the server, sorted by id.
func All() ([]*model.DomainPackage, error) {
	entries, err := fs.ReadDir(files, "packages")
	if err != nil {
		return nil, err
	}
	var out []*model.DomainPackage
	for _, e := range entries {
		raw, err := files.ReadFile("packages/" + e.Name())
		if err != nil {
			return nil, err
		}
		p, err := Parse(raw)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", e.Name(), err)
		}
		out = append(out, p)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

// Get returns the package with this id, or nil.
func Get(id string) (*model.DomainPackage, error) {
	all, err := All()
	if err != nil {
		return nil, err
	}
	for _, p := range all {
		if p.ID == id {
			return p, nil
		}
	}
	return nil, nil
}

// Parse decodes and checks a package file.
func Parse(raw []byte) (*model.DomainPackage, error) {
	var p model.DomainPackage
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, err
	}
	switch {
	case p.Format != model.DomainFormat || p.Version != 1:
		return nil, fmt.Errorf("unsupported package: format %q version %d", p.Format, p.Version)
	case p.ID == "" || p.PackageVersion < 1:
		return nil, fmt.Errorf("package id and package_version are required")
	}
	return &p, checkRemovals(&p)
}

// State is what the planner needs to know about the instance.
type State struct {
	// Local: current meta-types of the package ids present on the instance.
	Local map[uuid.UUID]Snapshot
	// Base: package version of each type at its last install (origins).
	Base map[uuid.UUID]Snapshot
	// Versions: version of the package each type was last installed from.
	Versions map[uuid.UUID]int
	// ItemTypes: ids of every item type on the instance.
	ItemTypes map[uuid.UUID]bool
}

// Plan is the result of planning an install: the meta-types to write (in the
// import format), the per-type outcomes and the new reference copies.
type Plan struct {
	Catalog *model.CatalogExport
	Entries []model.DomainInstallEntry
	// Bases: package version to record for each type (types skipped excluded).
	Bases map[uuid.UUID]Snapshot
	// Kinds: entity of each type of Bases (item_types, collection_types, relation_types, review_types).
	Kinds map[uuid.UUID]string
	// Removals to apply to the instances of the types of Kinds.
	Removals []model.DomainRemoval
}

type typeRef struct {
	entity string
	id     uuid.UUID
	name   string
	value  any
}

// PlanInstall merges pkg into the instance described by st.
func PlanInstall(pkg *model.DomainPackage, st State) (*Plan, error) {
	plan := &Plan{
		Catalog: &model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion},
		Entries: []model.DomainInstallEntry{},
		Bases:   map[uuid.UUID]Snapshot{},
		Kinds:   map[uuid.UUID]string{},
	}
	var refs []typeRef
	// Review types first: the item types of the package point at them.
	gone := map[string]bool{} // review types deleted locally since their install
	for _, t := range pkg.ReviewTypes {
		refs = append(refs, typeRef{model.EntityReviewTypes, t.ID, t.Name, t})
		_, local := st.Local[t.ID]
		_, installed := st.Base[t.ID]
		if !local && installed {
			gone[t.ID.String()] = true
		}
	}
	for _, t := range pkg.ItemTypes {
		refs = append(refs, typeRef{model.EntityItemTypes, t.ID, t.Name, t})
	}
	for _, t := range pkg.CollectionTypes {
		refs = append(refs, typeRef{model.EntityCollectionTypes, t.ID, t.Name, t})
	}
	for _, t := range pkg.RelationTypes {
		refs = append(refs, typeRef{model.EntityRelationTypes, t.ID, t.Name, t})
	}

	// Item types present after the install: those of the instance, plus those of
	// the package that are not skipped (deleted locally since their install).
	known := map[string]bool{}
	for id := range st.ItemTypes {
		known[id.String()] = true
	}
	for _, t := range pkg.ItemTypes {
		_, local := st.Local[t.ID]
		_, installed := st.Base[t.ID]
		if local || !installed {
			known[t.ID.String()] = true
		}
	}

	for _, r := range refs {
		next, err := SnapshotOf(r.value)
		if err != nil {
			return nil, err
		}
		// Version du paquet telle qu'elle s'applique ici (types absents retirés) : c'est elle qui sert
		// de référence au prochain passage, pour qu'un type installé plus tard (ex. Series) soit ajouté.
		applied := clone(next)
		keepKnown(applied, known)
		dropGoneReviewType(applied, gone)
		local, hasLocal := st.Local[r.id]
		base, hasBase := st.Base[r.id]
		entry := model.DomainInstallEntry{Entity: r.entity, ID: r.id, Name: r.name}
		current := local // before removals: the result is compared to it
		var removals []model.DomainRemoval
		if hasLocal && hasBase {
			removals = pendingRemovals(pkg, r.id, st.Versions[r.id])
			local, base = clone(local), clone(base)
			for _, rm := range removals {
				dropProperty(local, rm.Property)
				dropProperty(base, rm.Property)
				entry.Removed = append(entry.Removed, model.DomainRemoved{Property: rm.Property})
			}
		}

		var result Snapshot
		switch {
		case !hasLocal && hasBase:
			entry.Outcome = model.DomainSkipped
			plan.Entries = append(plan.Entries, entry)
			continue
		case !hasLocal:
			entry.Outcome = model.DomainCreated
			result = clone(next)
		case hasBase && equal(local, base):
			entry.Outcome = model.DomainUpdated
			result = clone(next)
		default:
			var b any
			if hasBase {
				b = base
			}
			merged, conflicts := Merge3(b, local, next)
			result, _ = merged.(Snapshot)
			entry.Conflicts = conflicts
			entry.Outcome = model.DomainMerged
		}
		dropGoneReviewType(result, gone)
		for _, id := range keepKnown(result, known) {
			if u, err := uuid.Parse(id); err == nil {
				entry.MissingTypes = append(entry.MissingTypes, u)
			}
		}
		// Relation sans source ou sans cible présente (domaine lié pas encore installé) : pas
		// installée, ni mémorisée ; elle le sera quand ses types existeront.
		if r.entity == model.EntityRelationTypes && (isEmpty(result["source_item_type_ids"]) || isEmpty(result["target_item_type_ids"])) {
			entry.Outcome = model.DomainSkipped
			plan.Entries = append(plan.Entries, entry)
			continue
		}
		if hasLocal && equal(result, current) {
			entry.Outcome = model.DomainUnchanged
		}
		if name, _ := result["name"].(string); name != "" {
			entry.Name = name
		}
		plan.Entries = append(plan.Entries, entry)
		plan.Bases[r.id] = applied
		plan.Kinds[r.id] = r.entity
		plan.Removals = append(plan.Removals, removals...)
		if entry.Outcome == model.DomainUnchanged {
			continue
		}
		if err := addToCatalog(plan.Catalog, r.entity, r.id, result); err != nil {
			return nil, err
		}
	}
	return plan, nil
}

// dropGoneReviewType keeps an item type from pointing at a review type deleted
// locally: that deletion stands, like that of any type of a package.
func dropGoneReviewType(s Snapshot, gone map[string]bool) {
	if id, _ := s["review_type_id"].(string); gone[strings.ToLower(id)] {
		delete(s, "review_type_id")
	}
}

func isEmpty(v any) bool {
	a, _ := v.([]any)
	return len(a) == 0
}

func clone(s Snapshot) Snapshot {
	raw, _ := json.Marshal(s)
	var c Snapshot
	_ = json.Unmarshal(raw, &c)
	return c
}

func addToCatalog(cat *model.CatalogExport, entity string, id uuid.UUID, s Snapshot) error {
	s = clone(s)
	s["id"] = id.String()
	raw, err := json.Marshal(s)
	if err != nil {
		return err
	}
	switch entity {
	case model.EntityItemTypes:
		var t model.ExportItemType
		err = json.Unmarshal(raw, &t)
		cat.ItemTypes = append(cat.ItemTypes, t)
	case model.EntityReviewTypes:
		var t model.ExportReviewType
		err = json.Unmarshal(raw, &t)
		cat.ReviewTypes = append(cat.ReviewTypes, t)
	case model.EntityCollectionTypes:
		var t model.ExportCollectionType
		err = json.Unmarshal(raw, &t)
		cat.CollectionTypes = append(cat.CollectionTypes, t)
	case model.EntityRelationTypes:
		var t model.ExportRelationType
		err = json.Unmarshal(raw, &t)
		cat.RelationTypes = append(cat.RelationTypes, t)
	default:
		err = fmt.Errorf("unknown entity %q", entity)
	}
	return err
}

// Title returns the package title in lang, falling back to French then the id.
func Title(p *model.DomainPackage, lang string) string {
	for _, l := range []string{lang, "fr", "en"} {
		if t := strings.TrimSpace(p.Title[l]); t != "" {
			return t
		}
	}
	return p.ID
}

// Requirements returns the packages pkg requires, directly or not, each one
// after its own requirements (pkg itself excluded).
func Requirements(pkg *model.DomainPackage) ([]*model.DomainPackage, error) {
	all, err := All()
	if err != nil {
		return nil, err
	}
	byID := map[string]*model.DomainPackage{}
	for _, p := range all {
		byID[p.ID] = p
	}
	var out []*model.DomainPackage
	done := map[string]bool{}
	var visit func(p *model.DomainPackage, path []string) error
	visit = func(p *model.DomainPackage, path []string) error {
		for _, id := range p.Requires {
			if slices.Contains(path, id) {
				return fmt.Errorf("domain %s: circular requirement %s", pkg.ID, strings.Join(append(path, id), " → "))
			}
			r := byID[id]
			if r == nil {
				return fmt.Errorf("domain %s requires unknown domain %s", p.ID, id)
			}
			if done[id] {
				continue
			}
			if err := visit(r, append(slices.Clone(path), id)); err != nil {
				return err
			}
			done[id] = true
			out = append(out, r)
		}
		return nil
	}
	return out, visit(pkg, []string{pkg.ID})
}
