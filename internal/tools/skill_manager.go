package tools

import (
	"aurago/internal/dbutil"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

// SkillType distinguishes between agent-created, user-uploaded, and built-in skills.
type SkillType string

const (
	SkillTypeAgent   SkillType = "agent"
	SkillTypeUser    SkillType = "user"
	SkillTypeBuiltIn SkillType = "builtin"
)

// SecurityStatus represents the security scan result of a skill.
type SecurityStatus string

const (
	SecurityPending   SecurityStatus = "pending"
	SecurityClean     SecurityStatus = "clean"
	SecurityWarning   SecurityStatus = "warning"
	SecurityDangerous SecurityStatus = "dangerous"
	SecurityError     SecurityStatus = "error"
)

// SkillRegistryEntry extends SkillManifest with metadata for the Skill Manager.
type SkillRegistryEntry struct {
	ID                    string                 `json:"id"`
	Name                  string                 `json:"name"`
	Description           string                 `json:"description"`
	Executable            string                 `json:"executable"`
	Category              string                 `json:"category,omitempty"`
	Tags                  []string               `json:"tags,omitempty"`
	Parameters            map[string]interface{} `json:"parameters,omitempty"`
	Dependencies          []string               `json:"dependencies,omitempty"`
	VaultKeys             []string               `json:"vault_keys,omitempty"`
	InternalTools         []string               `json:"internal_tools,omitempty"`
	Type                  SkillType              `json:"type"`
	CreatedAt             time.Time              `json:"created_at"`
	UpdatedAt             time.Time              `json:"updated_at"`
	CreatedBy             string                 `json:"created_by"` // "agent", "user", "system"
	Origin                SkillOrigin            `json:"origin"`
	Usage                 SkillUsageStats        `json:"usage"`
	LastQualityReviewAt   *time.Time             `json:"last_quality_review_at,omitempty"`
	LastQualityVerdict    string                 `json:"last_quality_verdict,omitempty"`
	LastQualityConfidence float64                `json:"last_quality_confidence"`
	LastQualityHash       string                 `json:"-"`
	Enabled               bool                   `json:"enabled"`
	WarningApproved       bool                   `json:"warning_approved"`
	SecurityStatus        SecurityStatus         `json:"security_status"`
	SecurityReport        *SecurityReport        `json:"security_report,omitempty"`
	LastScanAt            *time.Time             `json:"last_scan_at,omitempty"`
	FilePath              string                 `json:"file_path"`
	FileHash              string                 `json:"file_hash"`
	IsDaemon              bool                   `json:"is_daemon,omitempty"`

	// Documentation: optional Markdown manual that explains how the agent
	// should call this skill (parameters, output schema, examples, gotchas).
	// The Markdown content lives on disk next to the manifest as <name>.md.
	// The DB only tracks the path and hash so drift can be detected.
	DocumentationPath string   `json:"documentation_path,omitempty"`
	DocumentationHash string   `json:"documentation_hash,omitempty"`
	HasDocumentation  bool     `json:"has_documentation"`
	CheatsheetIDs     []string `json:"cheatsheet_ids,omitempty"`
}

// SkillManager manages the skill registry and lifecycle.
type SkillManager struct {
	db                *sql.DB
	skillsDir         string
	workspaceDir      string
	logger            *slog.Logger
	qualityMutationMu sync.RWMutex

	// daemonSkillsCache is populated by SyncFromDisk and avoids re-reading
	// manifests from disk on every ListSkillsFiltered call.
	daemonSkillsMu    sync.RWMutex
	daemonSkillsCache map[string]bool
}

var (
	defaultSkillManagerMu sync.RWMutex
	defaultSkillManager   *SkillManager
)

// SetDefaultSkillManager registers a global SkillManager instance so that
// agent-side skill creation (CreateSkillFromTemplate) can automatically
// sync new skills to the database without threading the manager through
// the entire dispatch chain.
func SetDefaultSkillManager(mgr *SkillManager) {
	defaultSkillManagerMu.Lock()
	defer defaultSkillManagerMu.Unlock()
	defaultSkillManager = mgr
}

// DefaultSkillManager returns the globally registered SkillManager, or nil.
func DefaultSkillManager() *SkillManager {
	defaultSkillManagerMu.RLock()
	defer defaultSkillManagerMu.RUnlock()
	return defaultSkillManager
}

type SkillVersion struct {
	SkillID    string    `json:"skill_id"`
	Version    int       `json:"version"`
	CodeHash   string    `json:"code_hash"`
	Code       string    `json:"code"`
	CreatedAt  time.Time `json:"created_at"`
	CreatedBy  string    `json:"created_by"`
	ChangeNote string    `json:"change_note,omitempty"`
}

type SkillAuditEntry struct {
	ID        int64     `json:"id"`
	SkillID   string    `json:"skill_id"`
	SkillName string    `json:"skill_name"`
	Action    string    `json:"action"`
	Actor     string    `json:"actor"`
	Details   string    `json:"details,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

type SkillExportBundle struct {
	Format        string              `json:"format"`
	Exported      time.Time           `json:"exported_at"`
	Skill         *SkillRegistryEntry `json:"skill"`
	Manifest      SkillManifest       `json:"manifest"`
	Code          string              `json:"code"`
	Documentation string              `json:"documentation,omitempty"`
	Versions      []SkillVersion      `json:"versions,omitempty"`
	Audit         []SkillAuditEntry   `json:"audit,omitempty"`
}

// InitSkillsDB opens (or creates) the skills registry SQLite database and runs migrations.
func InitSkillsDB(dbPath string) (*sql.DB, error) {
	db, err := dbutil.Open(dbPath)
	if err != nil {
		return nil, fmt.Errorf("failed to open skills database: %w", err)
	}

	schema := `
	CREATE TABLE IF NOT EXISTS skills_registry (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		type TEXT CHECK(type IN ('agent', 'user', 'builtin')) DEFAULT 'agent',
		description TEXT,
		executable TEXT,
		category TEXT DEFAULT '',
		tags TEXT,
		parameters TEXT,
		dependencies TEXT,
		vault_keys TEXT,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		created_by TEXT DEFAULT 'agent',
		enabled INTEGER DEFAULT 1,
		security_status TEXT DEFAULT 'pending',
		security_report TEXT,
		last_scan_at DATETIME,
		file_path TEXT,
		file_hash TEXT
	);

	CREATE TABLE IF NOT EXISTS skills_scan_history (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		skill_id TEXT REFERENCES skills_registry(id) ON DELETE CASCADE,
		scanned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		scanner_type TEXT,
		score REAL,
		verdict TEXT,
		details TEXT
	);

	CREATE TABLE IF NOT EXISTS skill_versions (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		skill_id TEXT REFERENCES skills_registry(id) ON DELETE CASCADE,
		version_num INTEGER NOT NULL,
		code_hash TEXT,
		code TEXT NOT NULL,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		created_by TEXT DEFAULT 'system',
		change_note TEXT,
		UNIQUE(skill_id, version_num)
	);

	CREATE TABLE IF NOT EXISTS skill_audit_log (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		skill_id TEXT REFERENCES skills_registry(id) ON DELETE CASCADE,
		skill_name TEXT,
		action TEXT NOT NULL,
		actor TEXT DEFAULT 'system',
		details TEXT,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE INDEX IF NOT EXISTS idx_skills_type ON skills_registry(type);
	CREATE INDEX IF NOT EXISTS idx_skills_status ON skills_registry(security_status);
	CREATE INDEX IF NOT EXISTS idx_skills_enabled ON skills_registry(enabled);
	CREATE INDEX IF NOT EXISTS idx_skills_name ON skills_registry(name);
	CREATE INDEX IF NOT EXISTS idx_skills_created_at ON skills_registry(created_at);
	CREATE INDEX IF NOT EXISTS idx_skills_type_enabled ON skills_registry(type, enabled);
	CREATE INDEX IF NOT EXISTS idx_skill_versions_skill_id ON skill_versions(skill_id, version_num DESC);
	CREATE INDEX IF NOT EXISTS idx_skill_audit_skill_id ON skill_audit_log(skill_id, created_at DESC);
	`

	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, fmt.Errorf("failed to create skills schema: %w", err)
	}
	// Migrations: add columns and tables idempotently (duplicate column errors are ignored)
	migrations := []string{
		"ALTER TABLE skills_registry ADD COLUMN category TEXT DEFAULT ''",
		"ALTER TABLE skills_registry ADD COLUMN tags TEXT",
		// Daemon support columns
		"ALTER TABLE skills_registry ADD COLUMN daemon_enabled INTEGER DEFAULT 0",
		"ALTER TABLE skills_registry ADD COLUMN daemon_status TEXT DEFAULT 'stopped'",
		"ALTER TABLE skills_registry ADD COLUMN daemon_pid INTEGER DEFAULT 0",
		"ALTER TABLE skills_registry ADD COLUMN daemon_started_at DATETIME",
		"ALTER TABLE skills_registry ADD COLUMN daemon_restart_count INTEGER DEFAULT 0",
		"ALTER TABLE skills_registry ADD COLUMN daemon_last_error TEXT DEFAULT ''",
		"ALTER TABLE skills_registry ADD COLUMN daemon_auto_disabled INTEGER DEFAULT 0",
		"ALTER TABLE skills_registry ADD COLUMN internal_tools TEXT",
		// Skill documentation (agent manual) – content lives on disk as <name>.md.
		"ALTER TABLE skills_registry ADD COLUMN documentation_path TEXT DEFAULT ''",
		"ALTER TABLE skills_registry ADD COLUMN documentation_hash TEXT DEFAULT ''",
		"ALTER TABLE skills_registry ADD COLUMN cheatsheet_ids TEXT DEFAULT ''",
		"ALTER TABLE skills_registry ADD COLUMN warning_approved INTEGER DEFAULT 0",
	}
	for _, stmt := range migrations {
		if _, err := db.Exec(stmt); err != nil && !strings.Contains(strings.ToLower(err.Error()), "duplicate column name") {
			db.Close()
			return nil, fmt.Errorf("failed to migrate skills schema: %w", err)
		}
	}
	if err := migrateSkillQualityColumns(db, "skills_registry"); err != nil {
		db.Close()
		return nil, err
	}
	if err := backfillPythonSkillOrigins(db); err != nil {
		db.Close()
		return nil, err
	}

	// Create daemon wake-up log table
	daemonTables := `
	CREATE TABLE IF NOT EXISTS daemon_wakeup_log (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		skill_id TEXT NOT NULL,
		skill_name TEXT,
		event_type TEXT NOT NULL DEFAULT 'wake_agent',
		severity TEXT DEFAULT 'info',
		message TEXT,
		allowed INTEGER DEFAULT 1,
		deny_reason TEXT,
		deny_layer TEXT,
		cost_usd REAL DEFAULT 0,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);
	CREATE INDEX IF NOT EXISTS idx_daemon_wakeup_skill ON daemon_wakeup_log(skill_id, created_at DESC);
	CREATE INDEX IF NOT EXISTS idx_daemon_wakeup_created ON daemon_wakeup_log(created_at DESC);
	`
	if _, err := db.Exec(daemonTables); err != nil {
		db.Close()
		return nil, fmt.Errorf("failed to create daemon tables: %w", err)
	}

	return db, nil
}

// NewSkillManager creates a new SkillManager instance.
func NewSkillManager(db *sql.DB, skillsDir string, logger *slog.Logger, workspaceDirs ...string) *SkillManager {
	workspaceDir := skillsDir
	if len(workspaceDirs) > 0 && strings.TrimSpace(workspaceDirs[0]) != "" {
		workspaceDir = workspaceDirs[0]
	}
	return &SkillManager{
		db:           db,
		skillsDir:    skillsDir,
		workspaceDir: workspaceDir,
		logger:       logger,
	}
}

// GoSkillNames lists the execute_skill handlers compiled into AuraGo.
// TestSkillsInsideAuraGoAreComplete checks both dispatch switches.
func GoSkillNames() []string {
	return []string{"web_scraper", "wikipedia_search", "ddg_search", "virustotal_scan", "golangci_lint", "brave_search",
		"paperless", "paperless_ngx", "git_backup_restore", "google_workspace", "pdf_extractor"}
}

// SyncFromDisk scans the skills directory and reconciles with the database.
// New skills found on disk are inserted; skills still present are updated.
// Skills removed from disk are NOT automatically disabled — they remain in the
// registry with their last-known state.
func (m *SkillManager) SyncFromDisk() error {
	return m.SyncFromDiskWithOrigins(nil)
}

// SyncFromDiskWithOrigins reconciles disk skills and assigns provenance only
// for names whose creator is known by the caller. Unlisted discoveries remain
// legacy_unknown and can never be automatically mutated by maintenance.
func (m *SkillManager) SyncFromDiskWithOrigins(origins map[string]SkillOrigin) error {
	manifests, err := ListSkills(m.skillsDir)
	if err != nil {
		return fmt.Errorf("listing skills from disk: %w", err)
	}

	diskNames := make(map[string]struct{})
	for _, manifest := range manifests {
		diskNames[manifest.Name] = struct{}{}

		var fileHash string
		var codeBytes []byte
		readErr := error(nil)
		if manifest.Executable != "__builtin__" {
			if err := validateSkillExecutable(manifest.Executable); err != nil {
				m.logger.Warn("Skipping skill with invalid executable path", "name", manifest.Name, "executable", manifest.Executable, "error", err)
				continue
			}
			absSkillsDir, absErr := filepath.Abs(m.skillsDir)
			if absErr != nil {
				m.logger.Warn("Skipping skill due to invalid skills directory", "skills_dir", m.skillsDir, "error", absErr)
				continue
			}
			absExecPath, absErr := filepath.Abs(filepath.Join(m.skillsDir, manifest.Executable))
			if absErr != nil {
				m.logger.Warn("Skipping skill due to invalid executable path", "name", manifest.Name, "executable", manifest.Executable, "error", absErr)
				continue
			}
			rel, relErr := filepath.Rel(absSkillsDir, absExecPath)
			if relErr != nil || strings.HasPrefix(rel, "..") {
				m.logger.Warn("Skipping skill with path traversal executable", "name", manifest.Name, "executable", manifest.Executable)
				continue
			}

			execPath := filepath.Join(m.skillsDir, manifest.Executable)
			codeBytes, readErr = os.ReadFile(execPath)
			if readErr == nil {
				h := sha256.Sum256(codeBytes)
				fileHash = hex.EncodeToString(h[:])
			}
		}

		var existingID string
		var existingHash string
		err := m.db.QueryRow("SELECT id, file_hash FROM skills_registry WHERE name = ?", manifest.Name).Scan(&existingID, &existingHash)
		if err == sql.ErrNoRows {
			id := fmt.Sprintf("%s_%d", manifest.Name, time.Now().UnixMilli())
			skillType := detectSkillType(manifest.Name, m.skillsDir)
			origin := OriginLegacyUnknown
			if skillType == SkillTypeBuiltIn {
				origin = OriginSystem
			} else if explicit, ok := origins[manifest.Name]; ok {
				origin = explicit
				if explicit == OriginUser {
					skillType = SkillTypeUser
				}
			}

			deps, depsErr := json.Marshal(manifest.Dependencies)
			if depsErr != nil {
				m.logger.Warn("Failed to marshal dependencies", "name", manifest.Name, "error", depsErr)
			}
			params, paramsErr := json.Marshal(manifest.Parameters)
			if paramsErr != nil {
				m.logger.Warn("Failed to marshal parameters", "name", manifest.Name, "error", paramsErr)
			}
			vaultKeys, vkErr := json.Marshal(manifest.VaultKeys)
			if vkErr != nil {
				m.logger.Warn("Failed to marshal vault_keys", "name", manifest.Name, "error", vkErr)
			}
			internalTools, itErr := json.Marshal(manifest.InternalTools)
			if itErr != nil {
				m.logger.Warn("Failed to marshal internal_tools", "name", manifest.Name, "error", itErr)
			}
			cheatsheetIDsJSON, _ := json.Marshal(append([]string{}, manifest.CheatsheetIDs...))

			enabledByDefault := 0
			status := SecurityPending
			if manifest.Executable == "__builtin__" {
				enabledByDefault = 1
				// A Go handler has no script for the disk scanner to approve.
				if skillType == SkillTypeBuiltIn && slices.Contains(GoSkillNames(), manifest.Name) {
					status = SecurityClean
				}
			}

			_, err := m.db.Exec(`INSERT INTO skills_registry 
				(id, name, type, description, executable, category, tags, parameters, dependencies, vault_keys, internal_tools,
				 created_by, origin, enabled, security_status, file_path, file_hash, cheatsheet_ids)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				id, manifest.Name, string(skillType), manifest.Description,
				manifest.Executable, manifest.Category, mustJSONString(manifest.Tags), string(params), string(deps), string(vaultKeys), string(internalTools),
				string(origin), string(origin), enabledByDefault, string(status), manifest.Executable, fileHash, string(cheatsheetIDsJSON),
			)
			if err != nil {
				m.logger.Warn("Failed to insert skill", "name", manifest.Name, "error", err)
				continue
			}
			if readErr == nil && len(codeBytes) > 0 {
				m.runStaticScan(id, string(codeBytes))
			}
			if manifest.Executable != "__builtin__" {
				m.syncDocumentationForSkill(id, manifest.Executable)
			}
		} else if err == nil {
			if explicit, ok := origins[manifest.Name]; ok {
				if explicit == OriginUser {
					_, _ = m.db.Exec("UPDATE skills_registry SET origin = ?, type = ? WHERE id = ? AND origin = ?", string(explicit), string(SkillTypeUser), existingID, string(OriginLegacyUnknown))
				} else {
					_, _ = m.db.Exec("UPDATE skills_registry SET origin = ? WHERE id = ? AND origin = ?", string(explicit), existingID, string(OriginLegacyUnknown))
				}
			}
			// Always refresh manifest-derived fields that are not user-editable
			itJSON, _ := json.Marshal(manifest.InternalTools)
			m.db.Exec("UPDATE skills_registry SET internal_tools = ? WHERE id = ?", string(itJSON), existingID)

			// Cheatsheet links live in the manifest as the source of truth.
			csIDs := manifest.CheatsheetIDs
			if csIDs == nil {
				csIDs = []string{}
			}
			if csJSON, csErr := json.Marshal(csIDs); csErr == nil {
				m.db.Exec("UPDATE skills_registry SET cheatsheet_ids = ? WHERE id = ?", string(csJSON), existingID)
			}

			if manifest.Executable == "__builtin__" {
				m.db.Exec("UPDATE skills_registry SET type = ?, file_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
					string(SkillTypeBuiltIn), fileHash, existingID)
			} else {
				if existingHash != fileHash && fileHash != "" {
					m.db.Exec("UPDATE skills_registry SET file_hash = ?, security_status = ?, warning_approved = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
						fileHash, string(SecurityPending), existingID)
					if readErr == nil && len(codeBytes) > 0 {
						m.runStaticScan(existingID, string(codeBytes))
					}
				} else {
					m.db.Exec("UPDATE skills_registry SET file_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
						fileHash, existingID)
				}
			}

			// Refresh documentation tracking from disk (auto-detect <name>.md).
			if manifest.Executable != "__builtin__" {
				m.syncDocumentationForSkill(existingID, manifest.Executable)
			}
		}
	}

	// Refresh the daemon-skills cache so ListSkillsFiltered doesn't need to
	// call ListSkills on every request.
	daemonSet := make(map[string]bool, len(manifests))
	for _, mf := range manifests {
		if mf.Daemon != nil {
			daemonSet[mf.Name] = true
		}
	}
	m.daemonSkillsMu.Lock()
	m.daemonSkillsCache = daemonSet
	m.daemonSkillsMu.Unlock()

	return nil
}

// runStaticScan performs a lightweight static-analysis-only security scan.
func (m *SkillManager) runStaticScan(id string, code string) {
	report := &SecurityReport{
		StaticAnalysis: StaticCodeAnalysis(code),
		ScannedAt:      time.Now().UTC(),
	}
	status := DetermineSecurityStatus(report)
	if err := m.UpdateSkillSecurity(id, status, report); err != nil {
		m.logger.Warn("Failed to update security status after sync scan", "id", id, "error", err)
	}
}

// detectSkillType guesses the type based on naming conventions.
func detectSkillType(name string, skillsDir string) SkillType {
	jsonPath := filepath.Join(skillsDir, name+".json")
	data, err := os.ReadFile(jsonPath)
	if err != nil {
		return SkillTypeAgent
	}

	var manifest SkillManifest
	if json.Unmarshal(data, &manifest) != nil {
		return SkillTypeAgent
	}

	// Skills that delegate to a Go built-in tool are internal and should not
	// appear as user-visible skills in the Fähigkeiten page.
	if manifest.Executable == "__builtin__" {
		return SkillTypeBuiltIn
	}

	// Hardcoded built-in names shipped with the project
	builtins := map[string]bool{
		"pdf_extractor": true, "scan": true, "screenshot": true,
	}
	if builtins[name] {
		return SkillTypeBuiltIn
	}

	return SkillTypeAgent
}

// ListSkillsFiltered returns skills from the registry with optional filters.
func (m *SkillManager) ListSkillsFiltered(skillType, status, search string, enabledFilter *bool) ([]SkillRegistryEntry, error) {
	query := "SELECT id, name, type, description, executable, category, tags, parameters, dependencies, vault_keys, internal_tools, " +
		"created_at, updated_at, created_by, enabled, COALESCE(warning_approved,0), security_status, security_report, last_scan_at, " +
		"file_path, file_hash, COALESCE(documentation_path,''), COALESCE(documentation_hash,''), COALESCE(cheatsheet_ids,''), " +
		"COALESCE(origin,'legacy_unknown'), COALESCE(usage_count,0), COALESCE(success_count,0), COALESCE(failure_count,0), last_used_at, last_quality_review_at, COALESCE(last_quality_verdict,''), COALESCE(last_quality_confidence,0), COALESCE(last_quality_hash,'') " +
		"FROM skills_registry WHERE 1=1"
	var args []interface{}

	if skillType != "" {
		query += " AND type = ?"
		args = append(args, skillType)
	} else {
		// By default, exclude built-in skills from listings
		query += " AND type != ?"
		args = append(args, SkillTypeBuiltIn)
	}
	if status != "" {
		query += " AND security_status = ?"
		args = append(args, status)
	}
	if enabledFilter != nil {
		query += " AND enabled = ?"
		if *enabledFilter {
			args = append(args, 1)
		} else {
			args = append(args, 0)
		}
	}
	if search != "" {
		query += " AND (name LIKE ? OR description LIKE ?)"
		searchParam := "%" + search + "%"
		args = append(args, searchParam, searchParam)
	}
	query += " ORDER BY name ASC"

	rows, err := m.db.Query(query, args...)
	if err != nil {
		return nil, fmt.Errorf("querying skills: %w", err)
	}
	defer rows.Close()

	var skills []SkillRegistryEntry
	for rows.Next() {
		var s SkillRegistryEntry
		var params, deps, vaultKeys, internalToolsRaw, secReport, tags, cheatsheetIDs sql.NullString
		var lastScan, lastUsed, lastReview sql.NullTime
		var enabled, warningApproved int
		var rawOrigin string
		var attempts, successes, failures int64
		var docPath, docHash string

		err := rows.Scan(&s.ID, &s.Name, &s.Type, &s.Description, &s.Executable, &s.Category, &tags,
			&params, &deps, &vaultKeys, &internalToolsRaw,
			&s.CreatedAt, &s.UpdatedAt, &s.CreatedBy, &enabled, &warningApproved,
			&s.SecurityStatus, &secReport, &lastScan,
			&s.FilePath, &s.FileHash, &docPath, &docHash, &cheatsheetIDs,
			&rawOrigin, &attempts, &successes, &failures, &lastUsed, &lastReview, &s.LastQualityVerdict, &s.LastQualityConfidence, &s.LastQualityHash)
		if err != nil {
			m.logger.Warn("Failed to scan skill row", "error", err)
			continue
		}
		s.WarningApproved = warningApproved != 0
		s.DocumentationPath = docPath
		s.DocumentationHash = docHash
		s.HasDocumentation = docPath != ""
		s.CheatsheetIDs = loadCheatsheetIDs(cheatsheetIDs)
		scanQualityMetadata(&s.Origin, &s.Usage, &s.LastQualityReviewAt, rawOrigin, attempts, successes, failures, lastUsed, lastReview)
		m.populateSkillFromScan(&s, params, deps, vaultKeys, internalToolsRaw, secReport, tags, lastScan, enabled)
		skills = append(skills, s)
	}

	// Enrich with daemon info from the cache populated by SyncFromDisk.
	// Fall back to a fresh disk read only when the cache is empty (e.g. first
	// call before SyncFromDisk has run).
	m.daemonSkillsMu.RLock()
	daemonSet := m.daemonSkillsCache
	m.daemonSkillsMu.RUnlock()
	if daemonSet == nil {
		if manifests, err := ListSkills(m.skillsDir); err == nil {
			daemonSet = make(map[string]bool, len(manifests))
			for _, mf := range manifests {
				if mf.Daemon != nil {
					daemonSet[mf.Name] = true
				}
			}
		}
	}
	for i := range skills {
		if daemonSet[skills[i].Name] {
			skills[i].IsDaemon = true
		}
	}

	return skills, nil
}

// GetSkill retrieves a single skill from the registry by ID.
func (m *SkillManager) GetSkill(id string) (*SkillRegistryEntry, error) {
	var s SkillRegistryEntry
	var params, deps, vaultKeys, internalToolsRaw, secReport, tags sql.NullString
	var lastScan, lastUsed, lastReview sql.NullTime
	var enabled, warningApproved int
	var rawOrigin string
	var attempts, successes, failures int64

	var cheatsheetIDs sql.NullString
	var docPath, docHash string
	err := m.db.QueryRow(`SELECT id, name, type, description, executable, category, tags, parameters, dependencies, vault_keys, internal_tools,
		created_at, updated_at, created_by, enabled, COALESCE(warning_approved,0), security_status, security_report, last_scan_at,
		file_path, file_hash, COALESCE(documentation_path,''), COALESCE(documentation_hash,''), COALESCE(cheatsheet_ids,''),
		COALESCE(origin,'legacy_unknown'), COALESCE(usage_count,0), COALESCE(success_count,0), COALESCE(failure_count,0), last_used_at, last_quality_review_at,
		COALESCE(last_quality_verdict,''), COALESCE(last_quality_confidence,0), COALESCE(last_quality_hash,'') FROM skills_registry WHERE id = ?`, id).
		Scan(&s.ID, &s.Name, &s.Type, &s.Description, &s.Executable, &s.Category, &tags,
			&params, &deps, &vaultKeys, &internalToolsRaw,
			&s.CreatedAt, &s.UpdatedAt, &s.CreatedBy, &enabled, &warningApproved,
			&s.SecurityStatus, &secReport, &lastScan,
			&s.FilePath, &s.FileHash, &docPath, &docHash, &cheatsheetIDs,
			&rawOrigin, &attempts, &successes, &failures, &lastUsed, &lastReview, &s.LastQualityVerdict, &s.LastQualityConfidence, &s.LastQualityHash)
	if err == sql.ErrNoRows {
		return nil, fmt.Errorf("skill not found: %s", id)
	}
	if err != nil {
		return nil, fmt.Errorf("querying skill: %w", err)
	}

	s.WarningApproved = warningApproved != 0
	s.DocumentationPath = docPath
	s.DocumentationHash = docHash
	s.HasDocumentation = docPath != ""
	s.CheatsheetIDs = loadCheatsheetIDs(cheatsheetIDs)
	scanQualityMetadata(&s.Origin, &s.Usage, &s.LastQualityReviewAt, rawOrigin, attempts, successes, failures, lastUsed, lastReview)
	m.populateSkillFromScan(&s, params, deps, vaultKeys, internalToolsRaw, secReport, tags, lastScan, enabled)

	// Enrich with daemon info from manifest
	manifestPath := filepath.Join(m.skillsDir, strings.TrimSuffix(s.Executable, filepath.Ext(s.Executable))+".json")
	if data, readErr := os.ReadFile(manifestPath); readErr == nil {
		var mf SkillManifest
		if json.Unmarshal(data, &mf) == nil && mf.Daemon != nil {
			s.IsDaemon = true
		}
	}

	return &s, nil
}

// GetSkillByName retrieves a single skill from the registry by name.
func (m *SkillManager) GetSkillByName(name string) (*SkillRegistryEntry, error) {
	var s SkillRegistryEntry
	var params, deps, vaultKeys, internalToolsRaw, secReport, tags sql.NullString
	var lastScan, lastUsed, lastReview sql.NullTime
	var enabled, warningApproved int
	var rawOrigin string
	var attempts, successes, failures int64

	var cheatsheetIDs sql.NullString
	var docPath, docHash string
	err := m.db.QueryRow(`SELECT id, name, type, description, executable, category, tags, parameters, dependencies, vault_keys, internal_tools,
		created_at, updated_at, created_by, enabled, COALESCE(warning_approved,0), security_status, security_report, last_scan_at,
		file_path, file_hash, COALESCE(documentation_path,''), COALESCE(documentation_hash,''), COALESCE(cheatsheet_ids,''),
		COALESCE(origin,'legacy_unknown'), COALESCE(usage_count,0), COALESCE(success_count,0), COALESCE(failure_count,0), last_used_at, last_quality_review_at,
		COALESCE(last_quality_verdict,''), COALESCE(last_quality_confidence,0), COALESCE(last_quality_hash,'') FROM skills_registry WHERE name = ?`, name).
		Scan(&s.ID, &s.Name, &s.Type, &s.Description, &s.Executable, &s.Category, &tags,
			&params, &deps, &vaultKeys, &internalToolsRaw,
			&s.CreatedAt, &s.UpdatedAt, &s.CreatedBy, &enabled, &warningApproved,
			&s.SecurityStatus, &secReport, &lastScan,
			&s.FilePath, &s.FileHash, &docPath, &docHash, &cheatsheetIDs,
			&rawOrigin, &attempts, &successes, &failures, &lastUsed, &lastReview, &s.LastQualityVerdict, &s.LastQualityConfidence, &s.LastQualityHash)
	if err == sql.ErrNoRows {
		return nil, fmt.Errorf("skill not found: %s", name)
	}
	if err != nil {
		return nil, fmt.Errorf("querying skill: %w", err)
	}

	s.WarningApproved = warningApproved != 0
	s.DocumentationPath = docPath
	s.DocumentationHash = docHash
	s.HasDocumentation = docPath != ""
	s.CheatsheetIDs = loadCheatsheetIDs(cheatsheetIDs)
	scanQualityMetadata(&s.Origin, &s.Usage, &s.LastQualityReviewAt, rawOrigin, attempts, successes, failures, lastUsed, lastReview)
	m.populateSkillFromScan(&s, params, deps, vaultKeys, internalToolsRaw, secReport, tags, lastScan, enabled)

	manifestPath := filepath.Join(m.skillsDir, strings.TrimSuffix(s.Executable, filepath.Ext(s.Executable))+".json")
	if data, readErr := os.ReadFile(manifestPath); readErr == nil {
		var mf SkillManifest
		if json.Unmarshal(data, &mf) == nil && mf.Daemon != nil {
			s.IsDaemon = true
		}
	}

	return &s, nil
}

// GetExecutableSkillByName verifies a script for the daemon and script test runners.
func (m *SkillManager) GetExecutableSkillByName(name string) (*SkillRegistryEntry, error) {
	return m.getExecutableSkillByName(name, false)
}

// CheckSkillDispatch also accepts exact Go handler names for execute_skill.
func (m *SkillManager) CheckSkillDispatch(name string) error {
	_, err := m.getExecutableSkillByName(name, slices.Contains(GoSkillNames(), name))
	return err
}

func (m *SkillManager) getExecutableSkillByName(name string, goHandler bool) (*SkillRegistryEntry, error) {
	name = strings.TrimSpace(strings.TrimSuffix(name, ".py"))
	if name == "" {
		return nil, fmt.Errorf("skill name is required")
	}
	skill, err := m.GetSkillByName(name)
	if err != nil {
		return nil, err
	}
	if !skill.Enabled {
		return nil, fmt.Errorf("skill %q is disabled", skill.Name)
	}
	switch skill.SecurityStatus {
	case SecurityClean, SecurityWarning:
		if skill.SecurityStatus == SecurityWarning && !skill.WarningApproved {
			return nil, fmt.Errorf("skill %q warning status requires approval", skill.Name)
		}
		if skill.Executable == "__builtin__" {
			if !goHandler || skill.Type != SkillTypeBuiltIn || skill.Origin != OriginSystem || skill.FileHash != "" {
				return nil, fmt.Errorf("skill %q requires a matching built-in handler", skill.Name)
			}
			return skill, nil
		}
		code, readErr := m.GetSkillCode(skill.ID)
		if readErr != nil {
			return nil, fmt.Errorf("skill %q source cannot be verified: %w", skill.Name, readErr)
		}
		currentHash := sha256.Sum256([]byte(code))
		if skill.FileHash == "" || hex.EncodeToString(currentHash[:]) != skill.FileHash {
			return nil, fmt.Errorf("skill %q source changed on disk; security re-scan required", skill.Name)
		}
		return skill, nil
	case SecurityPending:
		return nil, fmt.Errorf("skill %q security status pending cannot execute", skill.Name)
	case SecurityDangerous:
		return nil, fmt.Errorf("skill %q security status dangerous cannot execute", skill.Name)
	case SecurityError:
		return nil, fmt.Errorf("skill %q security status error cannot execute", skill.Name)
	default:
		return nil, fmt.Errorf("skill %q security status %s cannot execute", skill.Name, skill.SecurityStatus)
	}
}

// SkillExecutionListing reports the registry gate the agent should see before execute_skill.
func (m *SkillManager) SkillExecutionListing(name string) (enabled bool, status SecurityStatus, executable bool, found bool) {
	if m == nil {
		return false, "", false, false
	}
	skill, err := m.GetSkillByName(name)
	if err != nil {
		return false, "", false, false
	}
	return skill.Enabled, skill.SecurityStatus, m.CheckSkillDispatch(name) == nil, true
}

// ApprovePythonSkillWarning records an operator acceptance of a warning status.
// A later scan or a changed file hash clears it.
func (m *SkillManager) ApprovePythonSkillWarning(id, actor string) error {
	skill, err := m.GetSkill(id)
	if err != nil {
		return err
	}
	if skill.SecurityStatus != SecurityWarning {
		return fmt.Errorf("only warning skills can be approved")
	}
	result, err := m.db.Exec(`UPDATE skills_registry SET warning_approved = 1, updated_at = CURRENT_TIMESTAMP
		WHERE id = ? AND security_status = ? AND file_hash = ?`, id, string(SecurityWarning), skill.FileHash)
	if err != nil {
		return fmt.Errorf("approving skill warning: %w", err)
	}
	changed, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("checking skill warning approval: %w", err)
	}
	if changed != 1 {
		return fmt.Errorf("skill changed during warning approval; review its current state before approving")
	}
	m.recordSkillAudit(id, skill.Name, "approve_warning", actor, "")
	return nil
}

// GetSkillCode reads the Python source code of a skill.
func (m *SkillManager) GetSkillCode(id string) (string, error) {
	s, err := m.GetSkill(id)
	if err != nil {
		return "", err
	}
	codePath := filepath.Join(m.skillsDir, s.Executable)
	data, err := os.ReadFile(codePath)
	if err != nil {
		return "", fmt.Errorf("reading skill code: %w", err)
	}
	return string(data), nil
}

// populateSkillFromScan deserializes the scanned SQL columns into a SkillRegistryEntry.
func (m *SkillManager) populateSkillFromScan(s *SkillRegistryEntry, params, deps, vaultKeys, internalTools, secReport, tags sql.NullString, lastScan sql.NullTime, enabled int) {
	s.Enabled = enabled == 1
	if params.Valid {
		json.Unmarshal([]byte(params.String), &s.Parameters)
	}
	if deps.Valid {
		json.Unmarshal([]byte(deps.String), &s.Dependencies)
	}
	if tags.Valid {
		json.Unmarshal([]byte(tags.String), &s.Tags)
	}
	if vaultKeys.Valid {
		json.Unmarshal([]byte(vaultKeys.String), &s.VaultKeys)
	}
	if internalTools.Valid {
		json.Unmarshal([]byte(internalTools.String), &s.InternalTools)
	}
	if secReport.Valid {
		var report SecurityReport
		if json.Unmarshal([]byte(secReport.String), &report) == nil {
			s.SecurityReport = &report
		}
	}
	if lastScan.Valid {
		s.LastScanAt = &lastScan.Time
	}
}

// UpdateVaultKeys updates the vault_keys list for an existing skill in the DB and on-disk manifest.
func (m *SkillManager) UpdateVaultKeys(id string, keys []string) error {
	s, err := m.GetSkill(id)
	if err != nil {
		return err
	}

	keysJSON, err := json.Marshal(normalizeVaultKeyList(keys))
	if err != nil {
		return fmt.Errorf("serializing vault_keys: %w", err)
	}

	if _, err := m.db.Exec("UPDATE skills_registry SET vault_keys = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
		string(keysJSON), id); err != nil {
		return fmt.Errorf("updating vault_keys in db: %w", err)
	}

	// Also update the on-disk JSON manifest so the file stays in sync
	manifestPath := filepath.Join(m.skillsDir, strings.TrimSuffix(s.Executable, filepath.Ext(s.Executable))+".json")
	if raw, readErr := os.ReadFile(manifestPath); readErr == nil {
		var manifest map[string]json.RawMessage
		if jsonErr := json.Unmarshal(raw, &manifest); jsonErr == nil {
			manifest["vault_keys"] = keysJSON
			if updated, marshalErr := json.MarshalIndent(manifest, "", "  "); marshalErr == nil {
				_ = os.WriteFile(manifestPath, updated, 0o600)
			}
		}
	}

	m.logger.Info("Skill vault_keys updated", "id", id, "name", s.Name, "keys", keys)
	m.recordSkillAudit(id, s.Name, "vault_keys_updated", "user", fmt.Sprintf("updated %d vault key bindings", len(keys)))
	InvalidateSkillsCache(m.skillsDir)
	return nil
}

// UpdateInternalTools updates the internal_tools list for an existing skill in the DB and on-disk manifest.
func (m *SkillManager) UpdateInternalTools(id string, toolNames []string) error {
	s, err := m.GetSkill(id)
	if err != nil {
		return err
	}

	if toolNames == nil {
		toolNames = []string{}
	}
	toolsJSON, err := json.Marshal(toolNames)
	if err != nil {
		return fmt.Errorf("serializing internal_tools: %w", err)
	}

	if _, err := m.db.Exec("UPDATE skills_registry SET internal_tools = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
		string(toolsJSON), id); err != nil {
		return fmt.Errorf("updating internal_tools in db: %w", err)
	}

	// Also update the on-disk JSON manifest so the file stays in sync
	manifestPath := filepath.Join(m.skillsDir, strings.TrimSuffix(s.Executable, filepath.Ext(s.Executable))+".json")
	if raw, readErr := os.ReadFile(manifestPath); readErr == nil {
		var manifest map[string]json.RawMessage
		if jsonErr := json.Unmarshal(raw, &manifest); jsonErr == nil {
			manifest["internal_tools"] = toolsJSON
			if updated, marshalErr := json.MarshalIndent(manifest, "", "  "); marshalErr == nil {
				_ = os.WriteFile(manifestPath, updated, 0o600)
			}
		}
	}

	m.logger.Info("Skill internal_tools updated", "id", id, "name", s.Name, "tools", toolNames)
	m.recordSkillAudit(id, s.Name, "internal_tools_updated", "user", fmt.Sprintf("updated %d internal tool bindings", len(toolNames)))
	InvalidateSkillsCache(m.skillsDir)
	return nil
}

// UpdateSkillCode writes new Python source code for an existing skill and updates its file hash.
func (m *SkillManager) UpdateSkillCode(id, code, updatedBy string) error {
	if err := validateSkillCode(code); err != nil {
		return err
	}
	s, err := m.GetSkill(id)
	if err != nil {
		return err
	}
	if s.Type == SkillTypeBuiltIn {
		return fmt.Errorf("built-in skills cannot be edited")
	}

	codePath := filepath.Join(m.skillsDir, s.Executable)
	if err := os.WriteFile(codePath, []byte(code), 0o640); err != nil {
		return fmt.Errorf("writing skill code: %w", err)
	}

	h := sha256.Sum256([]byte(code))
	fileHash := hex.EncodeToString(h[:])
	if _, err := m.db.Exec("UPDATE skills_registry SET file_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
		fileHash, id); err != nil {
		return fmt.Errorf("updating skill hash: %w", err)
	}
	if err := m.appendSkillVersion(id, fileHash, code, updatedBy, "code updated"); err != nil {
		return err
	}

	// Reset security status since code changed
	if _, err := m.db.Exec("UPDATE skills_registry SET security_status = ? WHERE id = ?",
		string(SecurityPending), id); err != nil {
		m.logger.Warn("Failed to reset security status after code update", "id", id, "error", err)
	}

	m.logger.Info("Skill code updated", "id", id, "name", s.Name)
	m.recordSkillAudit(id, s.Name, "code_updated", updatedBy, fmt.Sprintf("updated code to hash %s", fileHash))
	InvalidateSkillsCache(m.skillsDir)
	return nil
}

// EnableSkill enables or disables a skill.
func (m *SkillManager) EnableSkill(id string, enabled bool, updatedBy string) error {
	result, err := m.db.Exec("UPDATE skills_registry SET enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
		boolToInt(enabled), id)
	if err != nil {
		return fmt.Errorf("updating skill: %w", err)
	}
	n, _ := result.RowsAffected()
	if n == 0 {
		return fmt.Errorf("skill not found: %s", id)
	}
	if skill, err := m.GetSkill(id); err == nil {
		action := "disabled"
		if enabled {
			action = "enabled"
		}
		m.recordSkillAudit(id, skill.Name, action, updatedBy, "")
	}
	return nil
}

// DeleteSkill removes a skill from the registry and optionally deletes its files.
func (m *SkillManager) DeleteSkill(id string, deleteFiles bool, deletedBy string) error {
	s, err := m.GetSkill(id)
	if err != nil {
		return err
	}
	m.recordSkillAudit(id, s.Name, "deleted", deletedBy, fmt.Sprintf("files_deleted=%t", deleteFiles))

	if _, err := m.db.Exec("DELETE FROM skills_registry WHERE id = ?", id); err != nil {
		return fmt.Errorf("deleting skill from registry: %w", err)
	}

	if deleteFiles {
		// Delete Python file
		pyPath := filepath.Join(m.skillsDir, s.Executable)
		os.Remove(pyPath)

		// Delete JSON manifest - derive from Executable (same as pyPath) not Name
		jsonPath := filepath.Join(m.skillsDir, strings.TrimSuffix(s.Executable, filepath.Ext(s.Executable))+".json")
		os.Remove(jsonPath)

		// Delete optional documentation manual (<basename>.md)
		if docName := SkillDocumentationFilename(s.Executable); docName != "" {
			os.Remove(filepath.Join(m.skillsDir, docName))
		}
	}

	m.logger.Info("Skill deleted", "id", id, "name", s.Name, "files_deleted", deleteFiles)
	InvalidateSkillsCache(m.skillsDir)
	return nil
}

// UpdateSkillSecurity updates the security status and report for a skill.
func (m *SkillManager) UpdateSkillSecurity(id string, status SecurityStatus, report *SecurityReport) error {
	now := time.Now().UTC()
	reportJSON, _ := json.Marshal(report)

	_, err := m.db.Exec(`UPDATE skills_registry 
		SET security_status = ?, security_report = ?, last_scan_at = ?, warning_approved = 0, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?`, string(status), string(reportJSON), now, id)
	if err != nil {
		return fmt.Errorf("updating skill security: %w", err)
	}

	// Record in scan history
	if report != nil {
		m.db.Exec(`INSERT INTO skills_scan_history (skill_id, scanner_type, score, verdict, details)
			VALUES (?, 'combined', ?, ?, ?)`, id, report.OverallScore, string(status), string(reportJSON))
	}
	if skill, err := m.GetSkill(id); err == nil {
		m.recordSkillAudit(id, skill.Name, "security_scanned", "system", fmt.Sprintf("status=%s", status))
	}
	return nil
}

// CreateSkillEntry inserts a new skill into the registry from uploaded code.
func (m *SkillManager) CreateSkillEntry(name, description, code string, skillType SkillType, createdBy, category string, tags []string) (*SkillRegistryEntry, error) {
	return m.createSkillEntry(SkillManifest{Name: name, Description: description, Category: category, Tags: tags}, code, skillType, createdBy)
}

func (m *SkillManager) createSkillEntry(meta SkillManifest, code string, skillType SkillType, createdBy string) (*SkillRegistryEntry, error) {
	name, err := validateSkillName(meta.Name)
	if err != nil {
		return nil, err
	}
	description, err := normalizeSkillDescription(meta.Description)
	if err != nil {
		return nil, err
	}
	category, err := normalizeSkillCategory(meta.Category)
	if err != nil {
		return nil, err
	}
	tags, err := normalizeSkillTags(meta.Tags)
	if err != nil {
		return nil, err
	}
	if err := validateSkillCode(code); err != nil {
		return nil, err
	}

	pyPath := filepath.Join(m.skillsDir, name+".py")
	jsonPath := filepath.Join(m.skillsDir, name+".json")

	// Write Python file
	if err := os.MkdirAll(m.skillsDir, 0o750); err != nil {
		return nil, fmt.Errorf("creating skills directory: %w", err)
	}
	if err := writeFileExclusive(pyPath, []byte(code), 0o640); err != nil {
		if os.IsExist(err) {
			return nil, fmt.Errorf("skill '%s' already exists", name)
		}
		return nil, fmt.Errorf("writing skill file: %w", err)
	}

	// Compute hash
	h := sha256.Sum256([]byte(code))
	fileHash := hex.EncodeToString(h[:])

	// Write JSON manifest
	manifest := SkillManifest{
		Name:        name,
		Description: description,
		Executable:  name + ".py",
		Category:    category,
		Tags:        tags,
		Parameters:  meta.Parameters,
		Returns:     meta.Returns,
	}

	// Detect dependencies from imports
	deps, err := normalizeSkillDependencies(extractImportsFromCode(code))
	if err != nil {
		os.Remove(pyPath)
		return nil, err
	}
	manifest.Dependencies = deps

	manifestJSON, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		os.Remove(pyPath)
		return nil, fmt.Errorf("encoding skill manifest: %w", err)
	}
	if err := writeFileExclusive(jsonPath, manifestJSON, 0o640); err != nil {
		os.Remove(pyPath)
		if os.IsExist(err) {
			return nil, fmt.Errorf("skill '%s' already exists", name)
		}
		return nil, fmt.Errorf("writing skill manifest: %w", err)
	}

	// Create registry entry
	id := fmt.Sprintf("%s_%s_%d", string(skillType), name, time.Now().UnixMilli())
	now := time.Now().UTC()

	depsJSON, _ := json.Marshal(deps)
	tagsJSON, _ := json.Marshal(tags)
	origin := originForCreation(skillType, createdBy)
	_, err = m.db.Exec(`INSERT INTO skills_registry
		(id, name, type, description, executable, category, tags, parameters, dependencies, created_at, updated_at,
		 created_by, origin, enabled, security_status, file_path, file_hash)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
		id, name, string(skillType), description, name+".py", category, string(tagsJSON), mustJSONString(manifest.Parameters),
		string(depsJSON), now, now, createdBy, string(origin), string(SecurityPending),
		name+".py", fileHash)
	if err != nil {
		os.Remove(pyPath)
		os.Remove(jsonPath)
		return nil, fmt.Errorf("inserting skill into registry: %w", err)
	}
	if err := m.appendSkillVersion(id, fileHash, code, createdBy, "initial version"); err != nil {
		os.Remove(pyPath)
		os.Remove(jsonPath)
		m.db.Exec("DELETE FROM skills_registry WHERE id = ?", id)
		return nil, err
	}
	m.recordSkillAudit(id, name, "created", createdBy, fmt.Sprintf("type=%s category=%s", skillType, category))
	InvalidateSkillsCache(m.skillsDir)

	return &SkillRegistryEntry{
		ID:             id,
		Name:           name,
		Description:    description,
		Executable:     name + ".py",
		Category:       category,
		Tags:           tags,
		Parameters:     manifest.Parameters,
		Dependencies:   deps,
		Type:           skillType,
		CreatedAt:      now,
		UpdatedAt:      now,
		CreatedBy:      createdBy,
		Origin:         origin,
		Enabled:        false,
		SecurityStatus: SecurityPending,
		FilePath:       name + ".py",
		FileHash:       fileHash,
	}, nil
}

func (m *SkillManager) UpdateSkillMetadata(id, description, category string, tags []string, updatedBy string) error {
	skill, err := m.GetSkill(id)
	if err != nil {
		return err
	}
	description, err = normalizeSkillDescription(description)
	if err != nil {
		return err
	}
	category, err = normalizeSkillCategory(category)
	if err != nil {
		return err
	}
	tags, err = normalizeSkillTags(tags)
	if err != nil {
		return err
	}
	tagsJSON := mustJSONString(tags)
	if _, err := m.db.Exec(`UPDATE skills_registry SET description = ?, category = ?, tags = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
		description, category, tagsJSON, id); err != nil {
		return fmt.Errorf("updating skill metadata: %w", err)
	}

	manifestPath := filepath.Join(m.skillsDir, strings.TrimSuffix(skill.Executable, filepath.Ext(skill.Executable))+".json")
	if raw, readErr := os.ReadFile(manifestPath); readErr == nil {
		var manifest map[string]json.RawMessage
		if jsonErr := json.Unmarshal(raw, &manifest); jsonErr == nil {
			descJSON, _ := json.Marshal(description)
			catJSON, _ := json.Marshal(category)
			manifest["description"] = descJSON
			manifest["category"] = catJSON
			manifest["tags"] = []byte(tagsJSON)
			if updated, marshalErr := json.MarshalIndent(manifest, "", "  "); marshalErr == nil {
				_ = os.WriteFile(manifestPath, updated, 0o600)
			}
		}
	}
	m.recordSkillAudit(id, skill.Name, "metadata_updated", updatedBy, fmt.Sprintf("category=%s tags=%s", category, strings.Join(tags, ",")))
	InvalidateSkillsCache(m.skillsDir)
	return nil
}

// GetStats returns counts for dashboard display.
func (m *SkillManager) GetStats() (total, agent, user, pending int, err error) {
	err = m.db.QueryRow("SELECT COUNT(*) FROM skills_registry WHERE type != 'builtin'").Scan(&total)
	if err != nil {
		return
	}
	m.db.QueryRow("SELECT COUNT(*) FROM skills_registry WHERE type = 'agent'").Scan(&agent)
	m.db.QueryRow("SELECT COUNT(*) FROM skills_registry WHERE type = 'user'").Scan(&user)
	m.db.QueryRow("SELECT COUNT(*) FROM skills_registry WHERE type != 'builtin' AND security_status = 'pending'").Scan(&pending)
	return
}

// Close closes the database connection.
func (m *SkillManager) Close() error {
	if m.db != nil {
		return m.db.Close()
	}
	return nil
}

func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

// extractImportsFromCode extracts top-level Python import names from source code.
// Returns only third-party package names (excludes stdlib).
func extractImportsFromCode(code string) []string {
	seen := make(map[string]bool)
	var deps []string
	for _, line := range strings.Split(code, "\n") {
		line = strings.TrimSpace(line)
		matches := importRe.FindStringSubmatch(line)
		if matches == nil {
			continue
		}
		mod := matches[1]
		if mod == "" {
			mod = matches[2]
		}
		if mod == "" || pythonStdlib[mod] || seen[mod] {
			continue
		}
		seen[mod] = true
		// Map import name to PyPI package if known
		if pypi, ok := importToPyPI[mod]; ok {
			deps = append(deps, pypi)
		} else {
			deps = append(deps, mod)
		}
	}
	return deps
}
