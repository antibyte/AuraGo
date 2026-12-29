package desktop

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	slashpath "path"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/dbutil"

	_ "modernc.org/sqlite"
)

const SchemaVersion = 4

var desktopIDPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{1,63}$`)
var stagedDeletePattern = regexp.MustCompile(`^.+\.delete-\d{14}\.\d{9}$`)

// desktopMutationMu serializes file mutations across all Service instances
// sharing the same workspace directory.  Kept at package level so that
// multiple Service objects (e.g. server singleton + tool singleton) cannot
// corrupt the workspace with concurrent writes.
// Read operations may use RLock for concurrent reads; write operations use Lock.
var desktopMutationMu sync.RWMutex

const (
	desktopCopyMaxDepth   = 64
	desktopCopyMaxEntries = 10000
	desktopCopyMaxBytes   = int64(512 * 1024 * 1024)
)

type desktopCopyStats struct {
	entries int
	bytes   int64
}

type mediaMount struct {
	Name      string
	Dir       string
	WebPrefix string
	Kind      string
}

// Service owns the virtual desktop workspace and registry database.
type Service struct {
	readOnlyOverride    atomic.Pointer[bool]
	plantMu             sync.Mutex   // Serializes actions for the one shared Leafy plant.
	appearanceMu        sync.RWMutex // Keeps validated package references alive through a settings commit.
	mu                  sync.Mutex
	cfg                 Config
	db                  *sql.DB
	mediaRegistryDB     *sql.DB
	imageGalleryDB      *sql.DB
	codeContainer       *CodeContainerService
	codeContainerGone   bool // to the next service, see HandOverCodeContainer
	openSCADContainer   *OpenSCADContainerService
	containerEnds       *ContainerEnds
	integritySecrets    IntegritySecretStore
	integrityPrivateKey []byte
	integrityPublicKey  []byte
	closed              bool
	bootstrapCache      BootstrapPayload
	bootstrapCacheMu    sync.RWMutex
	bootstrapCacheValid bool

	// Granular cache
	nasscadEntry       string            // Set during initialization when a managed CAD entry is available.
	appearanceAppIDs   map[string]string // Stable aliases only for registries with a name collision.
	cacheApps          []AppManifest
	cacheInstalledApps []AppManifest
	cacheWidgets       []Widget
	cacheAllWidgets    []Widget
	cacheShortcuts     []Shortcut
	cacheSettings      map[string]string
	cacheAppearance    *AppearanceLibrary
	cacheAppsValid     bool
	cacheWidgetsValid  bool
	cacheShortsValid   bool
	cacheSettingsValid bool

	// List cache
	listCache   map[string]listCacheEntry
	listCacheMu sync.Mutex

	capabilityMu sync.RWMutex
	capabilities CapabilityProvider

	fileUndoMu sync.Mutex
	fileUndo   map[string]*fileUndoReceipt

	// Notes index: per-file parse cache (see service_notes_index.go).
	notesIndexMu        sync.Mutex
	notesIndexCache     map[string]notesIndexCacheEntry
	notesIndexCacheHits int
	// beforeNoteLinkWrite is a test hook run between reading and rewriting a referencing note.
	beforeNoteLinkWrite func(path string)
}

type listCacheEntry struct {
	result []FileEntry
	expiry time.Time
}

// FileWriteState is the current target state observed while holding the shared desktop mutation lock.
type FileWriteState struct {
	Data []byte
	// Version is set for streamed files, whose bytes are intentionally not buffered.
	Version string
	Entry   FileEntry
	Exists  bool
}

// FileWritePrecondition can reject a write after observing the current target state under the shared desktop mutation lock.
type FileWritePrecondition func(FileWriteState) error

// NewService creates a desktop service. Call Init before using it.
func NewService(cfg Config) (*Service, error) {
	normalized, err := normalizeConfig(cfg)
	if err != nil {
		return nil, err
	}
	s := &Service{
		cfg:               normalized,
		codeContainer:     NewCodeContainerService(normalized, nil),
		openSCADContainer: NewOpenSCADContainerService(normalized, nil),
		listCache:         make(map[string]listCacheEntry),
	}
	s.SetContainerEnds(new(ContainerEnds))
	return s, nil
}

func normalizeConfig(cfg Config) (Config, error) {
	if strings.TrimSpace(cfg.WorkspaceDir) == "" {
		return cfg, fmt.Errorf("workspace directory is required")
	}
	if strings.TrimSpace(cfg.DBPath) == "" {
		return cfg, fmt.Errorf("desktop database path is required")
	}
	workspaceDir, err := filepath.Abs(cfg.WorkspaceDir)
	if err != nil {
		return cfg, fmt.Errorf("resolve workspace directory: %w", err)
	}
	dbPath, err := filepath.Abs(cfg.DBPath)
	if err != nil {
		return cfg, fmt.Errorf("resolve desktop database path: %w", err)
	}
	cfg.WorkspaceDir = filepath.Clean(workspaceDir)
	cfg.DBPath = filepath.Clean(dbPath)
	if strings.TrimSpace(cfg.DataDir) == "" {
		cfg.DataDir = filepath.Join(filepath.Dir(cfg.DBPath), "data")
	}
	dataDir, err := filepath.Abs(cfg.DataDir)
	if err != nil {
		return cfg, fmt.Errorf("resolve data directory: %w", err)
	}
	cfg.DataDir = filepath.Clean(dataDir)
	if strings.TrimSpace(cfg.DocumentDir) == "" {
		cfg.DocumentDir = filepath.Join(cfg.DataDir, "documents")
	}
	documentDir, err := filepath.Abs(cfg.DocumentDir)
	if err != nil {
		return cfg, fmt.Errorf("resolve document directory: %w", err)
	}
	cfg.DocumentDir = filepath.Clean(documentDir)
	if strings.TrimSpace(cfg.MediaRegistryPath) == "" {
		cfg.MediaRegistryPath = filepath.Join(cfg.DataDir, "media_registry.db")
	}
	mediaRegistryPath, err := filepath.Abs(cfg.MediaRegistryPath)
	if err != nil {
		return cfg, fmt.Errorf("resolve media registry database path: %w", err)
	}
	cfg.MediaRegistryPath = filepath.Clean(mediaRegistryPath)
	if strings.TrimSpace(cfg.ImageGalleryPath) == "" {
		cfg.ImageGalleryPath = filepath.Join(cfg.DataDir, "image_gallery.db")
	}
	imageGalleryPath, err := filepath.Abs(cfg.ImageGalleryPath)
	if err != nil {
		return cfg, fmt.Errorf("resolve image gallery database path: %w", err)
	}
	cfg.ImageGalleryPath = filepath.Clean(imageGalleryPath)
	if cfg.MaxFileSizeMB <= 0 {
		cfg.MaxFileSizeMB = 50
	}
	if cfg.MaxWSClients <= 0 {
		cfg.MaxWSClients = 8
	}
	return cfg, nil
}

// Config returns a copy of the service configuration.
func (s *Service) Config() Config {
	s.mu.Lock()
	defer s.mu.Unlock()
	cfg := s.cfg
	if value := s.readOnlyOverride.Load(); value != nil {
		cfg.ReadOnly = *value
	}
	return cfg
}

// SetReadOnly updates the live policy without closing stores or active readers.
func (s *Service) SetReadOnly(readOnly bool) {
	s.readOnlyOverride.Store(&readOnly)
	s.codeContainer.readOnly.Store(readOnly)
}

// Init creates workspace folders and opens the desktop registry database.
func (s *Service) Init(ctx context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return fmt.Errorf("desktop service is closed")
	}
	if s.db != nil {
		return nil
	}
	s.invalidateBootstrapCache()
	var createdDirs []string
	ensureDir := func(path string) error {
		_, err := os.Stat(path)
		exists := err == nil
		if err := os.MkdirAll(path, 0o700); err != nil {
			return err
		}
		_ = os.Chmod(path, 0o700)
		if !exists {
			createdDirs = append(createdDirs, path)
		}
		return nil
	}
	if err := ensureDir(s.cfg.WorkspaceDir); err != nil {
		return fmt.Errorf("create desktop workspace: %w", err)
	}
	for _, dir := range DefaultDirectories() {
		if isMediaMountName(dir) {
			continue
		}
		if err := ensureDir(filepath.Join(s.cfg.WorkspaceDir, dir)); err != nil {
			return fmt.Errorf("create desktop directory %s: %w", dir, err)
		}
	}
	for _, mount := range s.mediaMountsLocked() {
		if err := ensureDir(mount.Dir); err != nil {
			return fmt.Errorf("create desktop media mount %s: %w", mount.Name, err)
		}
	}
	if err := ensureDir(filepath.Dir(s.cfg.DBPath)); err != nil {
		return fmt.Errorf("create desktop database directory: %w", err)
	}
	cleanup := func() {
		for i := len(createdDirs) - 1; i >= 0; i-- {
			_ = os.Remove(createdDirs[i])
		}
	}
	db, err := dbutil.Open(s.cfg.DBPath)
	if err != nil {
		cleanup()
		return fmt.Errorf("open desktop database: %w", err)
	}
	s.db = db
	ready := false
	defer func() {
		if !ready {
			_ = db.Close()
			s.db = nil
			cleanup()
		}
	}()
	if err := s.migrateLocked(ctx); err != nil {
		return err
	}
	s.cleanupStaleDeletes()
	if err := s.seedDefaultPetLocked(ctx); err != nil {
		return fmt.Errorf("seed default pet: %w", err)
	}
	ready = true
	return nil
}

func (s *Service) cleanupStaleDeletes() {
	entries, err := os.ReadDir(s.cfg.WorkspaceDir)
	if err != nil {
		return
	}
	for _, e := range entries {
		if stagedDeletePattern.MatchString(e.Name()) {
			_ = os.RemoveAll(filepath.Join(s.cfg.WorkspaceDir, e.Name()))
		}
	}
}

// Close closes the desktop registry database. The Code Studio container, if it has not been
// handed over, and the OpenSCAD container stop in the background (ContainerEnds): the caller
// holds locks that every request to the desktop needs.
// It always attempts to close all resources even if an earlier step fails.
func (s *Service) Close() error {
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return nil
	}
	s.closed = true
	s.invalidateBootstrapCache()
	s.mu.Unlock()
	s.closeFileUndoReceipts()
	s.mu.Lock()
	defer s.mu.Unlock()

	var closeErr error

	if s.codeContainer != nil && !s.codeContainerGone {
		s.codeContainer.letGo(false)
	}
	if s.openSCADContainer != nil {
		s.openSCADContainer.letGo()
	}

	// Close DBs in a consistent order. Always attempt every close.
	if s.db != nil {
		if err := s.db.Close(); err != nil {
			closeErr = errors.Join(closeErr, fmt.Errorf("desktop registry db: %w", err))
		}
		s.db = nil
	}
	if s.mediaRegistryDB != nil {
		if err := s.mediaRegistryDB.Close(); err != nil {
			closeErr = errors.Join(closeErr, fmt.Errorf("media registry db: %w", err))
		}
		s.mediaRegistryDB = nil
	}
	if s.imageGalleryDB != nil {
		if err := s.imageGalleryDB.Close(); err != nil {
			closeErr = errors.Join(closeErr, fmt.Errorf("image gallery db: %w", err))
		}
		s.imageGalleryDB = nil
	}

	return closeErr
}

// CodeContainer returns the lazy Code Studio container service.
func (s *Service) CodeContainer() *CodeContainerService {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.codeContainer
}

// OpenSCADContainer returns the lazy OpenSCAD compiler container service.
func (s *Service) OpenSCADContainer() *OpenSCADContainerService {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.openSCADContainer
}

// DB returns the underlying SQLite database handle.
func (s *Service) DB() *sql.DB {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.db
}

// DBPath returns the resolved desktop registry database path.
func (s *Service) DBPath() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.cfg.DBPath
}

// getDB returns the SQLite database handle. Callers must ensure the service
// is initialized (via ensureReady) before calling this method. The DB handle
// is effectively immutable after Init(), so this does not acquire the mutex.
func (s *Service) getDB() *sql.DB {
	return s.db
}

// isReady reports whether the service is open, without ever initialising it.
func (s *Service) isReady() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.db != nil && !s.closed
}

func (s *Service) ensureReady(ctx context.Context) error {
	s.mu.Lock()
	ready := s.db != nil && !s.closed
	s.mu.Unlock()
	if ready {
		return nil
	}
	return s.Init(ctx)
}

func (s *Service) migrateLocked(ctx context.Context) error {
	const registryVersion = "6"
	var hasRegistry, hasMeta bool
	if err := s.db.QueryRowContext(ctx, `SELECT
		EXISTS(SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name IN
			('desktop_meta','desktop_apps','desktop_app_visibility','desktop_widgets','desktop_settings','desktop_shortcuts','desktop_audit')),
		EXISTS(SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'desktop_meta')`).Scan(&hasRegistry, &hasMeta); err != nil {
		return fmt.Errorf("inspect desktop registry: %w", err)
	}
	var version string
	if hasMeta {
		err := s.db.QueryRowContext(ctx, `SELECT value FROM desktop_meta WHERE key = 'schema_version'`).Scan(&version)
		if err != nil && err != sql.ErrNoRows {
			return fmt.Errorf("read desktop registry version: %w", err)
		}
	}
	if hasRegistry && version != registryVersion {
		if _, err := dbutil.BackupSQLite(ctx, s.db, s.cfg.DBPath+".registry-v"+registryVersion+".bak"); err != nil {
			return fmt.Errorf("back up desktop registry before migration: %w", err)
		}
	}
	stmts := []string{
		`CREATE TABLE IF NOT EXISTS desktop_meta (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS desktop_appearance (
			pack TEXT NOT NULL,
			item TEXT NOT NULL,
			data BLOB NOT NULL,
			PRIMARY KEY (pack, item)
		) WITHOUT ROWID`,
		`CREATE INDEX IF NOT EXISTS desktop_appearance_summary ON desktop_appearance(item)
			WHERE item IN ('info', 'override')`,
		`CREATE TABLE IF NOT EXISTS desktop_apps (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			version TEXT NOT NULL,
			icon TEXT NOT NULL,
			entry TEXT NOT NULL,
			manifest_json TEXT NOT NULL,
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS desktop_app_visibility (
			app_id TEXT PRIMARY KEY,
			dock_visible INTEGER NOT NULL DEFAULT 1,
			start_visible INTEGER NOT NULL DEFAULT 1,
			updated_at TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS desktop_widgets (
			id TEXT PRIMARY KEY,
			app_id TEXT,
			title TEXT NOT NULL,
			x INTEGER NOT NULL,
			y INTEGER NOT NULL,
			w INTEGER NOT NULL,
			h INTEGER NOT NULL,
			config_json TEXT NOT NULL,
			widget_json TEXT NOT NULL DEFAULT '{}',
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS desktop_settings (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL,
			updated_at TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS desktop_shortcuts (
			id TEXT PRIMARY KEY,
			target_type TEXT NOT NULL,
			target_id TEXT NOT NULL DEFAULT '',
			path TEXT NOT NULL DEFAULT '',
			name TEXT NOT NULL,
			icon TEXT NOT NULL,
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS desktop_audit (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			action TEXT NOT NULL,
			target TEXT,
			source TEXT,
			details_json TEXT NOT NULL,
			client_ip TEXT NOT NULL DEFAULT '',
			session_hash TEXT NOT NULL DEFAULT '',
			user_agent TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL
		)`,
	}
	for _, stmt := range stmts {
		if _, err := s.db.ExecContext(ctx, stmt); err != nil {
			return fmt.Errorf("migrate desktop database: %w", err)
		}
	}
	if err := s.ensureColumnLocked(ctx, "desktop_widgets", "widget_json", "TEXT NOT NULL DEFAULT '{}'"); err != nil {
		return err
	}
	if err := s.ensureColumnLocked(ctx, "desktop_widgets", "visible", "INTEGER NOT NULL DEFAULT 1"); err != nil {
		return err
	}
	if err := s.ensureColumnLocked(ctx, "desktop_widgets", "builtin", "INTEGER NOT NULL DEFAULT 0"); err != nil {
		return err
	}
	if err := s.ensureColumnLocked(ctx, "desktop_audit", "client_ip", "TEXT NOT NULL DEFAULT ''"); err != nil {
		return err
	}
	if err := s.ensureColumnLocked(ctx, "desktop_audit", "session_hash", "TEXT NOT NULL DEFAULT ''"); err != nil {
		return err
	}
	if err := s.ensureColumnLocked(ctx, "desktop_audit", "user_agent", "TEXT NOT NULL DEFAULT ''"); err != nil {
		return err
	}
	if err := s.migrateStoreAppsDockVisibilityLocked(ctx); err != nil {
		return err
	}
	if err := s.resolveAppearanceAppIDsLocked(ctx); err != nil {
		return fmt.Errorf("resolve desktop appearance launchers: %w", err)
	}
	if err := s.seedBuiltinWidgetsLocked(ctx); err != nil {
		return err
	}
	if err := s.seedBundledBuiltinAppsLocked(ctx); err != nil {
		return err
	}
	if err := s.seedDesktopShortcutsLocked(ctx); err != nil {
		return err
	}
	if version != registryVersion {
		if _, err := s.db.ExecContext(ctx, `INSERT INTO desktop_meta(key, value) VALUES('schema_version', ?)
			ON CONFLICT(key) DO UPDATE SET value = excluded.value`, registryVersion); err != nil {
			return fmt.Errorf("mark desktop registry migration: %w", err)
		}
	}
	return nil
}

func (s *Service) migrateStoreAppsDockVisibilityLocked(ctx context.Context) error {
	var migrated string
	err := s.db.QueryRowContext(ctx, `SELECT value FROM desktop_meta WHERE key = 'store_apps_dock_visibility_migrated'`).Scan(&migrated)
	if err == nil && migrated == "true" {
		return nil
	}
	if err != nil && err != sql.ErrNoRows {
		return fmt.Errorf("read store app dock visibility migration state: %w", err)
	}

	rows, err := s.db.QueryContext(ctx, `SELECT id, manifest_json FROM desktop_apps`)
	if err != nil {
		return fmt.Errorf("list desktop apps for store app dock visibility migration: %w", err)
	}
	var storeAppIDs []string
	for rows.Next() {
		var id, manifestJSON string
		if err := rows.Scan(&id, &manifestJSON); err != nil {
			rows.Close()
			return fmt.Errorf("scan desktop app for store app dock visibility migration: %w", err)
		}
		var app AppManifest
		if err := json.Unmarshal([]byte(manifestJSON), &app); err != nil {
			continue
		}
		if app.Metadata != nil && strings.TrimSpace(app.Metadata["store_app_id"]) != "" {
			storeAppIDs = append(storeAppIDs, id)
		}
	}
	if err := rows.Close(); err != nil {
		return fmt.Errorf("close store app dock visibility migration rows: %w", err)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate store app dock visibility migration rows: %w", err)
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin store app dock visibility migration: %w", err)
	}
	defer tx.Rollback()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	for _, id := range storeAppIDs {
		if _, err := tx.ExecContext(ctx, `UPDATE desktop_app_visibility SET dock_visible = 1, updated_at = ? WHERE app_id = ? AND dock_visible = 0`, now, id); err != nil {
			return fmt.Errorf("migrate store app %s dock visibility: %w", id, err)
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO desktop_meta(key, value) VALUES('store_apps_dock_visibility_migrated', 'true')
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`); err != nil {
		return fmt.Errorf("mark store app dock visibility migrated: %w", err)
	}
	return tx.Commit()
}

func (s *Service) seedDesktopShortcutsLocked(ctx context.Context) error {
	var seeded string
	err := s.db.QueryRowContext(ctx, `SELECT value FROM desktop_meta WHERE key = 'desktop_shortcuts_seeded'`).Scan(&seeded)
	if err == nil && seeded == "true" {
		return nil
	}
	if err != nil && err != sql.ErrNoRows {
		return fmt.Errorf("read desktop shortcuts seed state: %w", err)
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	defaults := []Shortcut{
		{ID: "app-files", TargetType: ShortcutTargetApp, TargetID: "files", Name: "Files", Icon: "folder"},
		{ID: "dir-Trash", TargetType: ShortcutTargetDirectory, Path: "Trash", Name: "Trash", Icon: "trash"},
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin desktop shortcuts seed: %w", err)
	}
	defer tx.Rollback()
	for _, shortcut := range defaults {
		if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO desktop_shortcuts(id, target_type, target_id, path, name, icon, created_at, updated_at)
			VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
			shortcut.ID, shortcut.TargetType, shortcut.TargetID, shortcut.Path, shortcut.Name, shortcut.Icon, now, now); err != nil {
			return fmt.Errorf("seed desktop shortcut %s: %w", shortcut.ID, err)
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO desktop_meta(key, value) VALUES('desktop_shortcuts_seeded', 'true')
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`); err != nil {
		return fmt.Errorf("mark desktop shortcuts seeded: %w", err)
	}
	return tx.Commit()
}

func (s *Service) seedDefaultPetLocked(ctx context.Context) error {
	var seeded string
	err := s.db.QueryRowContext(ctx, `SELECT value FROM desktop_meta WHERE key = 'desktop_default_pet_seeded'`).Scan(&seeded)
	if err != nil && err != sql.ErrNoRows {
		return fmt.Errorf("read default pet seed state: %w", err)
	}
	if err := ensureBundledDefaultPets(s.cfg.WorkspaceDir); err != nil {
		return err
	}
	if seeded != "true" {
		now := time.Now().UTC().Format(time.RFC3339Nano)
		_, err = s.db.ExecContext(ctx, `INSERT INTO desktop_meta(key, value) VALUES('desktop_default_pet_seeded', 'true')
			ON CONFLICT(key) DO UPDATE SET value = excluded.value`, now)
		if err != nil {
			return fmt.Errorf("mark default pet seeded: %w", err)
		}
	}
	// Activate the default pet if nothing is active yet.
	var activeID string
	_ = s.db.QueryRowContext(ctx, `SELECT value FROM desktop_settings WHERE key = 'pet.active_id'`).Scan(&activeID)
	if activeID == "" {
		now := time.Now().UTC().Format(time.RFC3339Nano)
		if _, err := s.db.ExecContext(ctx, `INSERT INTO desktop_settings(key, value, updated_at) VALUES('pet.active_id', 'openpets-default', ?)
			ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, now); err != nil {
			return fmt.Errorf("activate default pet: %w", err)
		}
	}
	s.InvalidateSettings()
	return nil
}

func (s *Service) seedBuiltinWidgetsLocked(ctx context.Context) error {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	defaults := []Widget{
		{ID: "builtin-leafy", Title: "Leafy", Icon: "leafy", Type: "builtin", Runtime: BuiltinRuntime, W: 200, H: 200, Visible: false, Builtin: true},
		{ID: "builtin-printer", Title: "3D Printer", Icon: "printer", Type: "builtin", Runtime: BuiltinRuntime, W: 300, H: 340, Visible: false, Builtin: true},
		{ID: "builtin-analog-clock", Title: "Analog Clock", Icon: "calculator", Type: "builtin", Runtime: BuiltinRuntime, X: 0, Y: 0, W: 320, H: 220, Visible: false, Builtin: true},
		{ID: "builtin-quickchat", Title: "Quick Chat", Icon: "chat", Type: "builtin", Runtime: BuiltinRuntime, X: 0, Y: 0, W: 320, H: 56, Visible: true, Builtin: true},
		{ID: "builtin-weather", Title: "Weather", Icon: "weather", Type: "builtin", Runtime: BuiltinRuntime, X: 0, Y: 0, W: 320, H: 220, Visible: true, Builtin: true},
		{ID: "builtin-sysmon", Title: "System Monitor", Icon: "analytics", Type: "builtin", Runtime: BuiltinRuntime, X: 0, Y: 0, W: 320, H: 220, Visible: true, Builtin: true},
		{ID: "builtin-meshcore", Title: "MeshCore", Icon: "radio", AppID: "meshcore", Type: "builtin", Runtime: BuiltinRuntime, X: 0, Y: 0, W: 320, H: 220, Visible: false, Builtin: true},
		{ID: "builtin-fritzbox", Title: "Fritz!Box", Icon: "network", Type: "builtin", Runtime: BuiltinRuntime, X: 0, Y: 0, W: 320, H: 300, Visible: false, Builtin: true},
		{ID: "builtin-network-cameras", Title: "Network Cameras", Icon: "camera", AppID: "network-cameras", Type: "builtin", Runtime: BuiltinRuntime, X: 0, Y: 0, W: 320, H: 260, Visible: false, Builtin: true},
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin desktop builtin widgets seed: %w", err)
	}
	defer tx.Rollback()
	for _, widget := range defaults {
		widgetJSON, _ := json.Marshal(widget)
		configJSON, _ := json.Marshal(widget.Config)
		if _, err := tx.ExecContext(ctx, `INSERT INTO desktop_widgets(id, app_id, title, x, y, w, h, config_json, widget_json, visible, builtin, created_at, updated_at)
			VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO NOTHING`,
			widget.ID, widget.AppID, widget.Title, widget.X, widget.Y, widget.W, widget.H, string(configJSON), string(widgetJSON),
			boolToInt(widget.Visible), boolToInt(widget.Builtin), now, now); err != nil {
			return fmt.Errorf("seed desktop builtin widget %s: %w", widget.ID, err)
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO desktop_meta(key, value) VALUES('desktop_builtin_widgets_seeded', 'true')
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`); err != nil {
		return fmt.Errorf("mark desktop builtin widgets seeded: %w", err)
	}
	return tx.Commit()
}

func (s *Service) ensureColumnLocked(ctx context.Context, table, column, definition string) error {
	rows, err := s.db.QueryContext(ctx, fmt.Sprintf("PRAGMA table_info(%s)", table))
	if err != nil {
		return fmt.Errorf("inspect desktop table %s: %w", table, err)
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, columnType string
		var notNull int
		var defaultValue interface{}
		var pk int
		if err := rows.Scan(&cid, &name, &columnType, &notNull, &defaultValue, &pk); err != nil {
			return fmt.Errorf("scan desktop table %s: %w", table, err)
		}
		if strings.EqualFold(name, column) {
			return nil
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("inspect desktop table %s: %w", table, err)
	}
	if _, err := s.db.ExecContext(ctx, fmt.Sprintf("ALTER TABLE %s ADD COLUMN %s %s", table, column, definition)); err != nil {
		return fmt.Errorf("add desktop column %s.%s: %w", table, column, err)
	}
	return nil
}

func isMediaMountName(name string) bool {
	for _, mountName := range []string{"Music", "Photos", "Videos", "AuraGo Documents"} {
		if strings.EqualFold(name, mountName) {
			return true
		}
	}
	return false
}

func (s *Service) mediaMountsLocked() []mediaMount {
	cfg := s.cfg
	return []mediaMount{
		{Name: "Music", Dir: filepath.Join(cfg.DataDir, "audio"), WebPrefix: "/files/audio/", Kind: "audio"},
		{Name: "Photos", Dir: filepath.Join(cfg.DataDir, "generated_images"), WebPrefix: "/files/generated_images/", Kind: "image"},
		{Name: "Videos", Dir: filepath.Join(cfg.DataDir, "generated_videos"), WebPrefix: "/files/generated_videos/", Kind: "video"},
		{Name: "AuraGo Documents", Dir: cfg.DocumentDir, WebPrefix: "/files/documents/", Kind: "document"},
	}
}

func (s *Service) mediaMounts() []mediaMount {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]mediaMount(nil), s.mediaMountsLocked()...)
}

// Bootstrap returns all state needed to render the virtual desktop shell.
func (s *Service) Bootstrap(ctx context.Context) (BootstrapPayload, error) {
	s.bootstrapCacheMu.Lock()
	defer s.bootstrapCacheMu.Unlock()

	if err := s.ensureReady(ctx); err != nil {
		return BootstrapPayload{}, err
	}

	appVisibility, err := s.listAppVisibility(ctx)
	if err != nil {
		return BootstrapPayload{}, err
	}

	if !s.cacheAppsValid {
		apps, err := s.listApps(ctx)
		if err != nil {
			return BootstrapPayload{}, err
		}
		for i := range apps {
			apps[i] = s.validateGeneratedAppEntry(ctx, apps[i])
		}
		s.cacheApps = s.builtinApps()
		if s.nasscadEntry != "" {
			for i := range s.cacheApps {
				if s.cacheApps[i].ID == "nasscad" {
					s.cacheApps[i].Metadata["workspace_entry"] = s.nasscadEntry
				}
			}
		}
		s.cacheInstalledApps = apps
		s.cacheAppsValid = true
	}

	if !s.cacheWidgetsValid {
		widgets, err := s.listWidgets(ctx)
		if err != nil {
			return BootstrapPayload{}, err
		}
		var visibleWidgets []Widget
		for _, w := range widgets {
			if w.Visible {
				visibleWidgets = append(visibleWidgets, w)
			}
		}
		s.cacheWidgets = visibleWidgets
		s.cacheAllWidgets = widgets
		s.cacheWidgetsValid = true
	}

	if !s.cacheShortsValid {
		shortcuts, err := s.listShortcuts(ctx)
		if err != nil {
			return BootstrapPayload{}, err
		}
		s.cacheShortcuts = shortcuts
		s.cacheShortsValid = true
	}

	if !s.cacheSettingsValid {
		settings, err := s.listSettings(ctx)
		if err != nil {
			return BootstrapPayload{}, err
		}
		s.cacheSettings = settings
		s.cacheAppearance, err = s.appearanceLibrary(ctx)
		if err != nil {
			return BootstrapPayload{}, err
		}
		s.cacheSettingsValid = true
	}

	provider := s.capabilityProvider()
	cfg := s.Config()
	payload := BootstrapPayload{
		Enabled:            cfg.Enabled,
		ReadOnly:           cfg.ReadOnly,
		AllowAgentControl:  cfg.AllowAgentControl,
		AllowGeneratedApps: cfg.AllowGeneratedApps,
		AllowPythonJobs:    cfg.AllowPythonJobs,
		Workspace: WorkspaceInfo{
			Root:        "/",
			Directories: DefaultDirectories(),
			MaxFileSize: int64(cfg.MaxFileSizeMB) * 1024 * 1024,
		},
		BuiltinApps:   applyAppVisibility(FilterAvailableApps(s.cacheApps, provider), true, appVisibility),
		InstalledApps: applyAppVisibility(s.cacheInstalledApps, false, appVisibility),
		Shortcuts:     filterUnavailableAppShortcuts(s.cacheShortcuts, s.cacheApps, provider),
		Widgets:       s.cacheWidgets,
		AllWidgets:    s.cacheAllWidgets,
		Settings:      s.cacheSettings,
		Appearance:    s.cacheAppearance,
		IconCatalog:   DesktopIconCatalog(s.cacheSettings),
	}

	pets, err := s.listPetsWithDefaultRepair(s.cfg.WorkspaceDir)
	if err != nil {
		return BootstrapPayload{}, err
	}
	payload.Pets = pets
	payload.ActivePetID = s.cacheSettings["pet.active_id"]
	if spriteID := retiredModelSpriteID(payload.ActivePetID); spriteID != "" {
		payload.ActivePetID = spriteID
	}

	// Include Desktop directory entries so the shell can render icons without
	// a second HTTP round-trip. Listing is cheap; failures are non-fatal.
	if cfg.Enabled {
		if files, listErr := s.ListFiles(ctx, "Desktop"); listErr == nil {
			payload.DesktopFiles = files
		}
	}

	return payload, nil
}

func (s *Service) invalidateBootstrapCache() {
	s.bootstrapCacheMu.Lock()
	s.cacheAppsValid = false
	s.cacheWidgetsValid = false
	s.cacheShortsValid = false
	s.cacheSettingsValid = false
	s.bootstrapCacheMu.Unlock()
}

func (s *Service) InvalidateApps() {
	s.bootstrapCacheMu.Lock()
	s.cacheAppsValid = false
	s.bootstrapCacheMu.Unlock()
}

func (s *Service) InvalidateWidgets() {
	s.bootstrapCacheMu.Lock()
	s.cacheWidgetsValid = false
	s.bootstrapCacheMu.Unlock()
}

func (s *Service) InvalidateShortcuts() {
	s.bootstrapCacheMu.Lock()
	s.cacheShortsValid = false
	s.bootstrapCacheMu.Unlock()
}

func (s *Service) InvalidateSettings() {
	s.bootstrapCacheMu.Lock()
	s.cacheSettingsValid = false
	s.bootstrapCacheMu.Unlock()
}

// ResolvePath returns an absolute path that is guaranteed to remain inside the workspace.
func (s *Service) ResolvePath(rawPath string) (string, error) {
	cfg := s.Config()
	cleaned := cleanDesktopPath(rawPath)
	var candidate string
	if filepath.IsAbs(cleaned) {
		candidate = filepath.Clean(cleaned)
	} else {
		candidate = filepath.Join(cfg.WorkspaceDir, cleaned)
	}
	candidateAbs, err := filepath.Abs(candidate)
	if err != nil {
		return "", fmt.Errorf("resolve desktop path: %w", err)
	}
	rootAbs, err := filepath.Abs(cfg.WorkspaceDir)
	if err != nil {
		return "", fmt.Errorf("resolve desktop root: %w", err)
	}
	if !isWithinPath(rootAbs, candidateAbs) {
		return "", fmt.Errorf("desktop path escapes workspace")
	}
	if err := validatePathComponentsWithinRoot(rootAbs, candidateAbs, "workspace"); err != nil {
		return "", err
	}
	return candidateAbs, nil
}

func (s *Service) resolveRenamePath(rawPath string) (string, error) {
	cfg := s.Config()
	cleaned := cleanDesktopPath(rawPath)
	var candidate string
	if filepath.IsAbs(cleaned) {
		candidate = filepath.Clean(cleaned)
	} else {
		candidate = filepath.Join(cfg.WorkspaceDir, cleaned)
	}
	candidateAbs, err := filepath.Abs(candidate)
	if err != nil {
		return "", fmt.Errorf("resolve desktop path: %w", err)
	}
	rootAbs, err := filepath.Abs(cfg.WorkspaceDir)
	if err != nil {
		return "", fmt.Errorf("resolve desktop root: %w", err)
	}
	if !isWithinPath(rootAbs, candidateAbs) {
		return "", fmt.Errorf("desktop path escapes workspace")
	}
	parentAbs := filepath.Dir(candidateAbs)
	if candidateAbs == rootAbs {
		parentAbs = rootAbs
	}
	if err := validatePathComponentsWithinRoot(rootAbs, parentAbs, "workspace"); err != nil {
		return "", err
	}
	return candidateAbs, nil
}

func cleanDesktopPath(rawPath string) string {
	p := strings.TrimSpace(rawPath)
	if p == "" || p == "/" || p == `\` {
		return "."
	}
	p = strings.ReplaceAll(p, "\\", "/")
	return filepath.Clean(filepath.FromSlash(p))
}

func cleanDesktopPathSlash(rawPath string) string {
	p := strings.TrimSpace(rawPath)
	if p == "" || p == "/" || p == `\` {
		return "."
	}
	p = strings.ReplaceAll(p, "\\", "/")
	return slashpath.Clean(p)
}

func desktopPathHasParentSegment(rawPath string) bool {
	p := strings.ReplaceAll(strings.TrimSpace(rawPath), "\\", "/")
	for _, part := range strings.Split(p, "/") {
		if part == ".." {
			return true
		}
	}
	return false
}

func isStandaloneWidgetHTMLPath(rawPath string) bool {
	p := filepath.ToSlash(cleanDesktopPath(rawPath))
	return strings.EqualFold(slashpath.Dir(p), "Widgets") && strings.EqualFold(slashpath.Ext(p), ".html")
}

func isWithinPath(root, candidate string) bool {
	rel, err := filepath.Rel(root, candidate)
	if err != nil {
		return false
	}
	return rel == "." || (rel != ".." && !strings.HasPrefix(rel, ".."+string(os.PathSeparator)) && !filepath.IsAbs(rel))
}

func validatePathComponentsWithinRoot(rootAbs, candidateAbs, label string) error {
	rootAbs, err := filepath.Abs(rootAbs)
	if err != nil {
		return fmt.Errorf("resolve desktop %s root: %w", label, err)
	}
	candidateAbs, err = filepath.Abs(candidateAbs)
	if err != nil {
		return fmt.Errorf("resolve desktop %s path: %w", label, err)
	}
	if !isWithinPath(rootAbs, candidateAbs) {
		return fmt.Errorf("desktop path escapes %s", label)
	}
	rel, err := filepath.Rel(rootAbs, candidateAbs)
	if err != nil {
		return fmt.Errorf("resolve desktop %s relative path: %w", label, err)
	}
	if rel == "." {
		return nil
	}
	current := rootAbs
	for _, part := range strings.Split(rel, string(os.PathSeparator)) {
		if part == "" || part == "." {
			continue
		}
		current = filepath.Join(current, part)
		info, err := os.Lstat(current)
		if err != nil {
			if os.IsNotExist(err) {
				return nil
			}
			return fmt.Errorf("inspect desktop %s path: %w", label, err)
		}
		if info.Mode()&os.ModeSymlink == 0 {
			continue
		}
		target, err := os.Readlink(current)
		if err != nil {
			return fmt.Errorf("read desktop %s symlink: %w", label, err)
		}
		if !filepath.IsAbs(target) {
			target = filepath.Join(filepath.Dir(current), target)
		}
		targetAbs, err := filepath.Abs(target)
		if err != nil {
			return fmt.Errorf("resolve desktop %s symlink: %w", label, err)
		}
		if !isWithinPath(rootAbs, targetAbs) {
			return fmt.Errorf("desktop path follows symlink outside %s", label)
		}
		evaluated, err := filepath.EvalSymlinks(targetAbs)
		if err != nil {
			return fmt.Errorf("desktop path follows invalid symlink in %s: %w", label, err)
		}
		if !isWithinPath(rootAbs, evaluated) {
			return fmt.Errorf("desktop path follows symlink outside %s", label)
		}
		current = evaluated
	}
	return nil
}

func (s *Service) relativePath(absPath string) string {
	cfg := s.Config()
	rel, err := filepath.Rel(cfg.WorkspaceDir, absPath)
	if err != nil {
		return filepath.ToSlash(filepath.Base(absPath))
	}
	return filepath.ToSlash(rel)
}

func (s *Service) workspaceFileEntry(path string, info os.FileInfo) FileEntry {
	return FileEntry{
		Name:      filepath.Base(path),
		Path:      s.relativePath(path),
		Type:      "file",
		Size:      info.Size(),
		ModTime:   info.ModTime(),
		Modified:  info.ModTime(),
		MIMEType:  MIMETypeForName(path),
		MediaKind: desktopMediaKindForName(path),
		Mode:      info.Mode().String(),
		Created:   getCreationTime(info),
	}
}

func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func normalizeDesktopRuntime(runtime string) string {
	runtime = strings.TrimSpace(runtime)
	if runtime == "" {
		return AuraDesktopRuntime
	}
	return runtime
}

func normalizeDesktopPermissions(permissions []string) ([]string, error) {
	seen := map[string]struct{}{}
	result := make([]string, 0, len(permissions))
	for _, permission := range permissions {
		permission = strings.ToLower(strings.TrimSpace(permission))
		if permission == "" {
			continue
		}
		if !allowedDesktopPermission(permission) {
			return nil, &manifestError{"permission_unknown", permission, fmt.Errorf("unsupported desktop permission %q", permission)}
		}
		if _, ok := seen[permission]; ok {
			continue
		}
		seen[permission] = struct{}{}
		result = append(result, permission)
	}
	return result, nil
}

func allowedDesktopPermission(permission string) bool {
	switch permission {
	case "apps:open",
		"files:read",
		"files:write",
		"filesystem:read",
		"filesystem:write",
		"notifications",
		"widgets:write":
		return true
	default:
		return false
	}
}
