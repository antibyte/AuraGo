package tools

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
)

// HomepagePromptInventory is a per-request preview, never a full registry read.
type HomepagePromptInventory struct {
	Version int64
	Total   int
	Sites   []HomepagePromptSite
}

type HomepagePromptSite struct {
	HomepageManagedSite
	ExtraTargets int
}

// ReadHomepagePromptInventory ranks lightweight entries first. Only the eight
// visible projects need state, their latest event/observation and two targets.
func ReadHomepagePromptInventory(ctx context.Context, db *sql.DB, sessionID, intent string) (HomepagePromptInventory, error) {
	var inventory HomepagePromptInventory
	if db == nil {
		return inventory, fmt.Errorf("homepage registry DB not initialized")
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return inventory, fmt.Errorf("begin homepage preview: %w", err)
	}
	defer tx.Rollback()
	ids, err := inventory.selectSites(ctx, tx, sessionID, strings.ToLower(intent))
	if err != nil || len(ids) == 0 {
		return inventory, err
	}
	selected, err := json.Marshal(ids)
	if err != nil {
		return inventory, fmt.Errorf("encode homepage preview IDs: %w", err)
	}
	if err := inventory.readSites(ctx, tx, string(selected)); err != nil {
		return inventory, fmt.Errorf("read homepage preview: %w", err)
	}
	if err := inventory.readTargets(ctx, tx, string(selected)); err != nil {
		return inventory, fmt.Errorf("read homepage preview targets: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return inventory, fmt.Errorf("finish homepage preview: %w", err)
	}
	// Do not hold the SQLite snapshot during filesystem access.
	for i := range inventory.Sites {
		inventory.Sites[i].resolveLocalStatus()
	}
	return inventory, nil
}

func (inv *HomepagePromptInventory) selectSites(ctx context.Context, tx *sql.Tx, sessionID, intent string) ([]int64, error) {
	const limit = 8
	// Both uncorrelated subqueries are constant for the entire snapshot.
	rows, err := tx.QueryContext(ctx, `SELECT p.id, p.name, p.project_dir,
		(SELECT COALESCE(MAX(id), 0) FROM homepage_site_events),
		CASE WHEN ? = '' THEN 0 ELSE COALESCE((
			SELECT project_id FROM homepage_site_events
			WHERE json_extract(CASE WHEN json_valid(payload_json) THEN payload_json ELSE '{}' END, '$.session_id') = ?
			ORDER BY id DESC LIMIT 1), 0) END
		FROM homepage_projects p ORDER BY p.updated_at DESC, p.id DESC`, sessionID, sessionID)
	if err != nil {
		return nil, fmt.Errorf("list homepage preview candidates: %w", err)
	}
	defer rows.Close()
	// Stable buckets preserve recency within each rank. Go's Unicode lowercasing
	// also handles non-ASCII names that SQLite's built-in lower() would miss.
	var ranked [3][]int64
	for rows.Next() {
		var id, active int64
		var name, dir string
		if err := rows.Scan(&id, &name, &dir, &inv.Version, &active); err != nil {
			return nil, err
		}
		inv.Total++
		rank := 2
		if id == active {
			rank = 0
		} else if intent != "" && (dir != "" && strings.Contains(intent, strings.ToLower(dir)) ||
			name != "" && strings.Contains(intent, strings.ToLower(name))) {
			rank = 1
		}
		if len(ranked[rank]) < limit {
			ranked[rank] = append(ranked[rank], id)
		}
	}
	ids := make([]int64, 0, limit)
	for _, bucket := range ranked {
		ids = append(ids, bucket[:min(limit-len(ids), len(bucket))]...)
	}
	return ids, rows.Err()
}

func (inv *HomepagePromptInventory) readSites(ctx context.Context, tx *sql.Tx, selected string) error {
	rows, err := tx.QueryContext(ctx, `SELECT p.id, p.name, p.project_dir, p.origin, p.last_edit_reason, p.last_deploy_url,
		COALESCE(s.local_root, ''), COALESCE(s.current_revision_id, 0), COALESCE(s.git_sha, ''),
		COALESCE(s.drift_status, 'not_deployed'), COALESCE(s.drift_message, ''),
		COALESCE(e.id, 0), COALESCE(e.event_type, ''), COALESCE(e.payload_json, ''),
		COALESCE(o.id, 0), COALESCE(o.provider, ''), COALESCE(o.status, ''), o.observed_at
		FROM json_each(?) j JOIN homepage_projects p ON p.id = j.value
		LEFT JOIN homepage_project_state s ON s.project_id = p.id
		LEFT JOIN homepage_site_events e ON e.id = (
			SELECT id FROM homepage_site_events WHERE project_id = p.id ORDER BY id DESC LIMIT 1)
		LEFT JOIN homepage_remote_observations o ON o.id = (
			SELECT id FROM homepage_remote_observations WHERE project_id = p.id ORDER BY observed_at DESC, id DESC LIMIT 1)
		ORDER BY j.key`, selected)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var site HomepagePromptSite
		var event HomepageSiteEvent
		var obs HomepageManagedRemoteObservation
		var payload string
		var observed sql.NullString
		if err := rows.Scan(&site.ID, &site.Name, &site.ProjectDir, &site.Origin, &site.LastEditReason, &site.LastDeployURL,
			&site.LocalRoot, &site.CurrentRevisionID, &site.GitSHA, &site.DriftStatus, &site.DriftMessage,
			&event.ID, &event.EventType, &payload, &obs.ID, &obs.Provider, &obs.Status, &observed); err != nil {
			return err
		}
		if event.ID != 0 {
			event.parsePayload(payload)
			site.Events = []HomepageSiteEvent{event}
		}
		if obs.ID != 0 {
			obs.ObservedAt = observed.String
			site.RemoteObservations = []HomepageManagedRemoteObservation{obs}
		}
		inv.Sites = append(inv.Sites, site)
	}
	return rows.Err()
}

func (inv *HomepagePromptInventory) readTargets(ctx context.Context, tx *sql.Tx, selected string) error {
	rows, err := tx.QueryContext(ctx, `SELECT pos, provider, provider_target_id, url, remote_path, status, metadata_json, total
		FROM (SELECT j.key AS pos, t.provider, t.provider_target_id, t.url, t.remote_path, t.status, t.metadata_json,
			ROW_NUMBER() OVER (PARTITION BY t.project_id ORDER BY t.updated_at DESC, t.id DESC) AS seq,
			COUNT(*) OVER (PARTITION BY t.project_id) AS total
			FROM json_each(?) j JOIN homepage_deploy_targets t ON t.project_id = j.value)
		WHERE seq <= 2 ORDER BY pos, seq`, selected)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var target HomepageManagedDeployTarget
		var providerID, url, remotePath, metadata sql.NullString
		var pos, total int
		if err := rows.Scan(&pos, &target.Provider, &providerID, &url, &remotePath,
			&target.Status, &metadata, &total); err != nil {
			return err
		}
		target.ProviderTargetID = providerID.String
		target.URL = url.String
		target.RemotePath = remotePath.String
		target.parseMetadata(metadata.String)
		site := &inv.Sites[pos]
		site.DeployTargets = append(site.DeployTargets, target)
		site.ExtraTargets = max(0, total-2)
	}
	return rows.Err()
}
