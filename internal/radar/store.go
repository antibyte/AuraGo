package radar

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"aurago/internal/dbutil"

	_ "modernc.org/sqlite"
)

const (
	radarSchemaVersion = 2
	maxRetainedScans   = 50
)

// Store persists Radar scan history and user-owned host metadata in SQLite.
type Store struct {
	mu   sync.Mutex
	db   *sql.DB
	path string
}

// Open opens or initializes data/radar.db using AuraGo's shared dbutil helper.
func Open(dbPath string) (*Store, error) {
	if strings.TrimSpace(dbPath) == "" {
		return nil, fmt.Errorf("radar db path is required")
	}
	if err := os.MkdirAll(filepath.Dir(dbPath), 0o700); err != nil {
		return nil, fmt.Errorf("create radar db dir: %w", err)
	}
	db, err := dbutil.Open(dbPath)
	if err != nil {
		return nil, fmt.Errorf("open radar db: %w", err)
	}
	if err := migrateStore(db, dbPath); err != nil {
		_ = db.Close()
		return nil, err
	}
	return &Store{db: db, path: dbPath}, nil
}

func migrateStore(db *sql.DB, dbPath string) error {
	current, err := dbutil.GetUserVersion(db)
	if err != nil {
		return fmt.Errorf("read radar schema version: %w", err)
	}
	if current > 0 && current < radarSchemaVersion {
		if _, err := dbutil.BackupSQLite(context.Background(), db, dbPath+".pre-migrate.bak"); err != nil {
			return fmt.Errorf("backup radar db before migration: %w", err)
		}
	}
	schema := `
	CREATE TABLE IF NOT EXISTS radar_scans (
		id TEXT PRIMARY KEY,
		mode TEXT NOT NULL,
		subnet TEXT NOT NULL,
		iface TEXT NOT NULL DEFAULT '',
		status TEXT NOT NULL,
		started_at TEXT NOT NULL,
		finished_at TEXT NOT NULL DEFAULT '',
		duration_ms INTEGER NOT NULL DEFAULT 0,
		summary_json TEXT NOT NULL,
		payload_json TEXT NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_radar_scans_started ON radar_scans(started_at DESC);
	CREATE INDEX IF NOT EXISTS idx_radar_scans_subnet ON radar_scans(subnet, started_at DESC);

	CREATE TABLE IF NOT EXISTS radar_host_meta (
		host_key TEXT PRIMARY KEY,
		mac TEXT NOT NULL DEFAULT '',
		ip TEXT NOT NULL DEFAULT '',
		custom_label TEXT NOT NULL DEFAULT '',
		notes TEXT NOT NULL DEFAULT '',
		trusted INTEGER NOT NULL DEFAULT 0,
		first_seen TEXT NOT NULL DEFAULT '',
		last_seen TEXT NOT NULL DEFAULT '',
		updated_at TEXT NOT NULL DEFAULT ''
	);`
	if _, err := db.Exec(schema + monitorSchema); err != nil {
		return fmt.Errorf("initialize radar schema: %w", err)
	}
	if current < radarSchemaVersion {
		if err := dbutil.SetUserVersion(db, radarSchemaVersion); err != nil {
			return fmt.Errorf("set radar schema version: %w", err)
		}
	}
	return nil
}

// Close closes the underlying SQLite handle.
func (s *Store) Close() error {
	if s == nil {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil
	}
	err := s.db.Close()
	s.db = nil
	return err
}

// SaveScan stores a completed (or cancelled/failed) scan and prunes history to maxRetainedScans.
func (s *Store) SaveScan(run *ScanRun) error {
	if s == nil || run == nil || run.ID == "" {
		return nil
	}
	summaryBytes, err := json.Marshal(run.Summary)
	if err != nil {
		return fmt.Errorf("marshal radar summary: %w", err)
	}
	payloadBytes, err := json.Marshal(run)
	if err != nil {
		return fmt.Errorf("marshal radar scan: %w", err)
	}
	finishedAt := ""
	if run.FinishedAt != nil {
		finishedAt = run.FinishedAt.UTC().Format(time.RFC3339Nano)
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return fmt.Errorf("radar store is closed")
	}

	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin save radar scan: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	_, err = tx.Exec(`
		INSERT OR REPLACE INTO radar_scans (id, mode, subnet, iface, status, started_at, finished_at, duration_ms, summary_json, payload_json)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		run.ID, string(run.Mode), run.Subnet, run.Interface, run.Status,
		run.StartedAt.UTC().Format(time.RFC3339Nano), finishedAt, run.DurationMS,
		string(summaryBytes), string(payloadBytes),
	)
	if err != nil {
		return fmt.Errorf("insert radar scan: %w", err)
	}

	// Update first_seen / last_seen timestamps for online hosts.
	nowStr := time.Now().UTC().Format(time.RFC3339)
	for _, h := range run.Hosts {
		if h.DiffStatus == DiffOffline || h.HostKey == "" {
			continue
		}
		_, _ = tx.Exec(`
			INSERT INTO radar_host_meta (host_key, mac, ip, first_seen, last_seen, updated_at)
			VALUES (?, ?, ?, ?, ?, ?)
			ON CONFLICT(host_key) DO UPDATE SET
				mac = CASE WHEN excluded.mac != '' THEN excluded.mac ELSE radar_host_meta.mac END,
				ip = CASE WHEN excluded.ip != '' THEN excluded.ip ELSE radar_host_meta.ip END,
				last_seen = excluded.last_seen`,
			h.HostKey, h.MAC, h.IP, nowStr, nowStr, nowStr,
		)
	}

	// Prune older scans beyond retention limit.
	_, err = tx.Exec(`
		DELETE FROM radar_scans WHERE id NOT IN (
			SELECT id FROM radar_scans ORDER BY started_at DESC LIMIT ?
		)`, maxRetainedScans)
	if err != nil {
		return fmt.Errorf("prune radar scans: %w", err)
	}
	return tx.Commit()
}

// GetScan returns one stored scan by ID, or nil if not found.
func (s *Store) GetScan(id string) (*ScanRun, error) {
	if s == nil || id == "" {
		return nil, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil, nil
	}
	var payload string
	err := s.db.QueryRow(`SELECT payload_json FROM radar_scans WHERE id = ?`, id).Scan(&payload)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get radar scan: %w", err)
	}
	var run ScanRun
	if err := json.Unmarshal([]byte(payload), &run); err != nil {
		return nil, fmt.Errorf("unmarshal radar scan: %w", err)
	}
	return &run, nil
}

// LatestScan returns the most recent completed scan (falling back to any latest scan).
func (s *Store) LatestScan() (*ScanRun, error) {
	if s == nil {
		return nil, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil, nil
	}
	var payload string
	err := s.db.QueryRow(`SELECT payload_json FROM radar_scans WHERE status = 'completed' ORDER BY started_at DESC LIMIT 1`).Scan(&payload)
	if err == sql.ErrNoRows {
		err = s.db.QueryRow(`SELECT payload_json FROM radar_scans ORDER BY started_at DESC LIMIT 1`).Scan(&payload)
	}
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("latest radar scan: %w", err)
	}
	var run ScanRun
	if err := json.Unmarshal([]byte(payload), &run); err != nil {
		return nil, fmt.Errorf("unmarshal latest radar scan: %w", err)
	}
	return &run, nil
}

// LatestSecuritySummary reads only stored counts, never device payloads or active scans.
func (s *Store) LatestSecuritySummary(ctx context.Context) (ScanSummary, time.Time, error) {
	var out ScanSummary
	if !s.mu.TryLock() {
		return out, time.Time{}, fmt.Errorf("radar store busy")
	}
	defer s.mu.Unlock()
	if s.db == nil {
		return out, time.Time{}, sql.ErrConnDone
	}
	var finished string
	var data []byte
	err := s.db.QueryRowContext(ctx, `SELECT finished_at, CASE WHEN length(summary_json)<=65536 THEN summary_json END
  FROM radar_scans WHERE status='completed' ORDER BY rtrim(finished_at,'Z') DESC, rowid DESC LIMIT 1`).Scan(&finished, &data)
	if err != nil {
		return out, time.Time{}, err
	}
	at, err := time.Parse(time.RFC3339Nano, finished)
	if err != nil {
		return out, time.Time{}, err
	}
	var counts struct {
		Warnings *int `json:"security_warnings"`
		Online   *int `json:"online_hosts"`
	}
	if json.Unmarshal(data, &counts) != nil || counts.Warnings == nil || *counts.Warnings < 0 || counts.Online == nil || *counts.Online < 0 {
		return out, time.Time{}, fmt.Errorf("invalid radar summary")
	}
	out.SecurityWarnings = *counts.Warnings
	out.OnlineHosts = *counts.Online
	return out, at, nil
}

// LatestScanForSubnet returns the most recent completed scan for a specific subnet.
func (s *Store) LatestScanForSubnet(subnet string) (*ScanRun, error) {
	if s == nil || subnet == "" {
		return nil, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil, nil
	}
	var payload string
	err := s.db.QueryRow(`SELECT payload_json FROM radar_scans WHERE subnet = ? AND status = 'completed' ORDER BY started_at DESC LIMIT 1`, subnet).Scan(&payload)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("latest scan for subnet: %w", err)
	}
	var run ScanRun
	if err := json.Unmarshal([]byte(payload), &run); err != nil {
		return nil, fmt.Errorf("unmarshal subnet radar scan: %w", err)
	}
	return &run, nil
}

// ListScans returns compact metadata entries ordered newest first.
func (s *Store) ListScans(limit int) ([]ScanListItem, error) {
	if s == nil {
		return nil, nil
	}
	if limit <= 0 || limit > maxRetainedScans {
		limit = maxRetainedScans
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil, nil
	}
	rows, err := s.db.Query(`
		SELECT id, mode, subnet, iface, status, started_at, finished_at, duration_ms, summary_json
		FROM radar_scans ORDER BY started_at DESC LIMIT ?`, limit)
	if err != nil {
		return nil, fmt.Errorf("list radar scans: %w", err)
	}
	defer rows.Close()
	out := make([]ScanListItem, 0)
	for rows.Next() {
		var item ScanListItem
		var mode, started, finished, summaryJSON string
		if err := rows.Scan(&item.ID, &mode, &item.Subnet, &item.Interface, &item.Status, &started, &finished, &item.DurationMS, &summaryJSON); err != nil {
			continue
		}
		item.Mode = ScanMode(mode)
		if t, err := time.Parse(time.RFC3339Nano, started); err == nil {
			item.StartedAt = t
		}
		if finished != "" {
			if t, err := time.Parse(time.RFC3339Nano, finished); err == nil {
				item.FinishedAt = &t
			}
		}
		_ = json.Unmarshal([]byte(summaryJSON), &item.Summary)
		out = append(out, item)
	}
	return out, nil
}

// DeleteScan removes a stored historical scan by ID.
func (s *Store) DeleteScan(id string) (bool, error) {
	if s == nil || id == "" {
		return false, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return false, fmt.Errorf("radar store is closed")
	}
	res, err := s.db.Exec(`DELETE FROM radar_scans WHERE id = ?`, id)
	if err != nil {
		return false, fmt.Errorf("delete radar scan: %w", err)
	}
	affected, _ := res.RowsAffected()
	return affected > 0, nil
}

// GetAllHostMeta loads all persisted user labels/notes/trusted markers keyed by host_key.
func (s *Store) GetAllHostMeta() (map[string]HostMeta, error) {
	out := make(map[string]HostMeta)
	if s == nil {
		return out, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return out, nil
	}
	rows, err := s.db.Query(`SELECT host_key, mac, ip, custom_label, notes, trusted, first_seen, last_seen, updated_at FROM radar_host_meta`)
	if err != nil {
		return out, fmt.Errorf("list radar host meta: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var m HostMeta
		var trusted int
		var firstSeen, lastSeen, updatedAt string
		if err := rows.Scan(&m.HostKey, &m.MAC, &m.IP, &m.CustomLabel, &m.Notes, &trusted, &firstSeen, &lastSeen, &updatedAt); err != nil {
			continue
		}
		m.Trusted = trusted != 0
		if t, err := time.Parse(time.RFC3339, firstSeen); err == nil {
			m.FirstSeen = t
		}
		if t, err := time.Parse(time.RFC3339, lastSeen); err == nil {
			m.LastSeen = t
		}
		if t, err := time.Parse(time.RFC3339, updatedAt); err == nil {
			m.UpdatedAt = t
		}
		out[m.HostKey] = m
	}
	return out, nil
}

// UpsertHostMeta saves user-editable label, note, and trusted state for a host key.
func (s *Store) UpsertHostMeta(hostKey, mac, ip, label, notes string, trusted bool) (*HostMeta, error) {
	cleanKey := strings.TrimSpace(hostKey)
	if cleanKey == "" || len(cleanKey) > 128 {
		return nil, fmt.Errorf("invalid host key")
	}
	cleanLabel := sanitizeText(label, 120)
	cleanNotes := sanitizeText(notes, 1000)
	normMAC := normalizeMAC(mac)
	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)
	tInt := 0
	if trusted {
		tInt = 1
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil, fmt.Errorf("radar store is closed")
	}
	_, err := s.db.Exec(`
		INSERT INTO radar_host_meta (host_key, mac, ip, custom_label, notes, trusted, first_seen, last_seen, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(host_key) DO UPDATE SET
			mac = CASE WHEN excluded.mac != '' THEN excluded.mac ELSE radar_host_meta.mac END,
			ip = CASE WHEN excluded.ip != '' THEN excluded.ip ELSE radar_host_meta.ip END,
			custom_label = excluded.custom_label,
			notes = excluded.notes,
			trusted = excluded.trusted,
			updated_at = excluded.updated_at`,
		cleanKey, normMAC, strings.TrimSpace(ip), cleanLabel, cleanNotes, tInt, nowStr, nowStr, nowStr,
	)
	if err != nil {
		return nil, fmt.Errorf("upsert radar host meta: %w", err)
	}
	return &HostMeta{
		HostKey:     cleanKey,
		MAC:         normMAC,
		IP:          strings.TrimSpace(ip),
		CustomLabel: cleanLabel,
		Notes:       cleanNotes,
		Trusted:     trusted,
		UpdatedAt:   now,
	}, nil
}
