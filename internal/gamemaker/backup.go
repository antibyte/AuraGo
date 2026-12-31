package gamemaker

import (
	"context"
	"database/sql"
	"fmt"
	"path/filepath"
	"regexp"
	"strings"

	"aurago/internal/restoreguard"
)

// Inventory is what a backup of Game Maker has to collect, read from a
// snapshot of its database.
type Inventory struct {
	Projects []InventoryProject
	Blobs    []InventoryBlob // newest revision first, without duplicates
}

// InventoryProject is one project; its folder is <workspace>/Games/<Slug>.
type InventoryProject struct {
	ID, Slug string
	// HasRevision is false for a new project, which has no folder yet.
	HasRevision bool
}

// InventoryBlob is one revision blob below the game_maker_blobs folder.
type InventoryBlob struct {
	SHA256 string
	Size   int64
}

var (
	inventoryKeyPattern  = regexp.MustCompile(`^Games/[a-z0-9][a-z0-9-]{0,63}$`)
	inventoryHashPattern = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

// BackupInventory reads the inventory from snapshot. Rows whose names could
// not be used in a path are left out.
func BackupInventory(ctx context.Context, snapshot *sql.DB) (Inventory, error) {
	var inv Inventory
	query := func(what, q string, scan func(*sql.Rows) error) error {
		rows, err := snapshot.QueryContext(ctx, q)
		if err != nil {
			return fmt.Errorf("list game maker %s: %w", what, err)
		}
		defer rows.Close()
		for rows.Next() {
			if err := scan(rows); err != nil {
				return fmt.Errorf("read game maker %s: %w", what, err)
			}
		}
		if err := rows.Err(); err != nil {
			return fmt.Errorf("list game maker %s: %w", what, err)
		}
		return nil
	}
	err := query("projects", `SELECT p.id, p.project_key, EXISTS(SELECT 1 FROM gm_revisions r WHERE r.project_id=p.id)
		FROM gm_projects p ORDER BY p.updated_at DESC, p.id`, func(rows *sql.Rows) error {
		var id, key string
		var revised bool
		if err := rows.Scan(&id, &key, &revised); err != nil {
			return err
		}
		if inventoryKeyPattern.MatchString(key) {
			inv.Projects = append(inv.Projects, InventoryProject{ID: id, Slug: strings.TrimPrefix(key, "Games/"), HasRevision: revised})
		}
		return nil
	})
	if err != nil {
		return Inventory{}, err
	}
	seen := map[string]bool{}
	err = query("blobs", `SELECT f.content_hash, f.size FROM gm_revision_files f
		JOIN gm_revisions r ON r.id=f.revision_id ORDER BY r.created_at DESC, r.id DESC, f.path`, func(rows *sql.Rows) error {
		var b InventoryBlob
		if err := rows.Scan(&b.SHA256, &b.Size); err != nil {
			return err
		}
		if !seen[b.SHA256] && inventoryHashPattern.MatchString(b.SHA256) {
			seen[b.SHA256] = true
			inv.Blobs = append(inv.Blobs, b)
		}
		return nil
	})
	if err != nil {
		return Inventory{}, err
	}
	return inv, nil
}

// LockProjectFiles holds off publications and deletions, which swap project
// folders, while one is copied. It returns the unlock function. swapMu is a
// leaf lock: whoever holds it must not take another lock or wait for the
// service or its database.
func (s *Service) LockProjectFiles() func() {
	s.swapMu.Lock()
	return s.swapMu.Unlock
}

// restoreGuarded reports whether a recent restore forbids deleting blobs the
// database does not know; the first time it says so in the log.
func (s *Service) restoreGuarded() bool {
	dir := filepath.Dir(s.opts.DBPath)
	if !restoreguard.Active(dir) {
		return false
	}
	s.guardLog.Do(func() {
		if s.opts.Logger != nil {
			s.opts.Logger.Warn("Game Maker keeps unreferenced revision blobs: a restore guard is active",
				"file", filepath.Join(dir, restoreguard.FileName))
		}
	})
	return true
}
