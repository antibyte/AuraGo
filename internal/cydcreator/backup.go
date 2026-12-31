package cydcreator

import (
	"context"
	"database/sql"
	"fmt"
	"path/filepath"

	"aurago/internal/restoreguard"
)

// Inventory is what a backup of the CYD Creator has to collect, read from a
// snapshot of its database.
type Inventory struct {
	Projects []InventoryProject
	Blobs    []InventoryBlob // newest revision first, without duplicates
	Builds   []string        // finished builds, newest first
}

// InventoryProject is one project; its folder is <workspace>/CYD/<Slug>.
type InventoryProject struct{ ID, Slug string }

// InventoryBlob is one revision blob below <data>/cyd_creator/blobs. Size is
// -1 when the database does not record it (layout blobs).
type InventoryBlob struct {
	SHA256 string
	Size   int64
}

// BackupInventory reads the inventory from snapshot. Rows whose names could
// not be used in a path are left out.
func BackupInventory(ctx context.Context, snapshot *sql.DB) (Inventory, error) {
	var inv Inventory
	query := func(what, q string, scan func(*sql.Rows) error) error {
		rows, err := snapshot.QueryContext(ctx, q)
		if err != nil {
			return fmt.Errorf("list cyd creator %s: %w", what, err)
		}
		defer rows.Close()
		for rows.Next() {
			if err := scan(rows); err != nil {
				return fmt.Errorf("read cyd creator %s: %w", what, err)
			}
		}
		if err := rows.Err(); err != nil {
			return fmt.Errorf("list cyd creator %s: %w", what, err)
		}
		return nil
	}
	err := query("projects", `SELECT id, slug FROM cc_projects ORDER BY updated_at DESC, id`, func(rows *sql.Rows) error {
		var p InventoryProject
		if err := rows.Scan(&p.ID, &p.Slug); err != nil {
			return err
		}
		if slugPattern.MatchString(p.Slug) {
			inv.Projects = append(inv.Projects, p)
		}
		return nil
	})
	if err != nil {
		return Inventory{}, err
	}
	seen := map[string]int{} // hash → index in inv.Blobs
	err = query("blobs", `SELECT sha, size FROM (
		SELECT layout_sha256 AS sha, -1 AS size, created_at, id FROM cc_revisions
		UNION ALL
		SELECT f.sha256, f.size, r.created_at, r.id FROM cc_revision_files f JOIN cc_revisions r ON r.id=f.revision_id
	) ORDER BY created_at DESC, id DESC, sha`, func(rows *sql.Rows) error {
		var b InventoryBlob
		if err := rows.Scan(&b.SHA256, &b.Size); err != nil {
			return err
		}
		if i, ok := seen[b.SHA256]; ok {
			if inv.Blobs[i].Size < 0 {
				inv.Blobs[i].Size = b.Size
			}
		} else if blobName.MatchString(b.SHA256) {
			seen[b.SHA256] = len(inv.Blobs)
			inv.Blobs = append(inv.Blobs, b)
		}
		return nil
	})
	if err != nil {
		return Inventory{}, err
	}
	err = query("builds", `SELECT id FROM cc_builds WHERE status NOT IN ('queued','running','interrupted')
		ORDER BY created_at DESC, id DESC`, func(rows *sql.Rows) error {
		var id string
		if err := rows.Scan(&id); err != nil {
			return err
		}
		if validBuildID(id) {
			inv.Builds = append(inv.Builds, id)
		}
		return nil
	})
	if err != nil {
		return Inventory{}, err
	}
	return inv, nil
}

// LockProjectFiles holds off writes to the folder of project id while it is
// copied, and returns the unlock function.
func (s *Service) LockProjectFiles(id string) func() { return s.lockProject(id) }

// restoreGuarded reports whether a recent restore forbids deleting anything
// the database does not know; the first time it says so in the log.
func (s *Service) restoreGuarded() bool {
	if !restoreguard.Active(filepath.Join(s.dataDir, "cyd_creator")) {
		return false
	}
	s.guardLog.Do(func() {
		s.logger.Warn("CYD Creator keeps unknown files, working copies, artefacts and blobs: a restore guard is active",
			"file", filepath.Join(s.dataDir, "cyd_creator", restoreguard.FileName))
	})
	return true
}
