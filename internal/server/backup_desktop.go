package server

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"

	"aurago/internal/codehistory"
	"aurago/internal/config"
	"aurago/internal/cydcreator"
	"aurago/internal/desktop"
	"aurago/internal/desktopbackup"
	"aurago/internal/fileutil"
	"aurago/internal/gamemaker"
)

// The desktop part of a backup gets what the rest of the archive leaves over.
const (
	backupDesktopMargin = 32 << 20  // secrets, manifest and zip overhead
	backupDiskReserve   = 512 << 20 // left free on the temp volume

	agoReasonDatabaseUnreadable = "database_unreadable"
	agoManifestSkippedLines     = 50
	agoSnapshotFailedSuffix     = " skipped (snapshot failed)"

	agoCYDDatabase  = config.SQLiteArchivePrefix + "cyd_creator_path.db"
	agoGameDatabase = config.SQLiteArchivePrefix + "game_maker_path.db"
)

// backupFreeBytes is a seam so tests can simulate a full disk.
var backupFreeBytes = fileutil.FreeDiskBytes

// agoRealPath resolves links on the way to path like desktopbackup.RootsFromConfig does; missing parts are kept.
func agoRealPath(path string) string {
	abs, err := filepath.Abs(path)
	if err != nil {
		return filepath.Clean(path)
	}
	var missing []string
	for current := abs; ; {
		if real, err := filepath.EvalSymlinks(current); err == nil {
			return filepath.Join(append([]string{real}, missing...)...)
		}
		parent := filepath.Dir(current)
		if parent == current {
			return abs
		}
		missing = append([]string{filepath.Base(current)}, missing...)
		current = parent
	}
}

// agoPathKey is the comparison key of an already resolved path.
func agoPathKey(path string) string {
	return desktopbackup.FoldKey(filepath.ToSlash(filepath.Clean(path)), runtime.GOOS)
}

func agoKeyWithin(key, dir string) bool {
	return strings.HasPrefix(key, strings.TrimSuffix(dir, "/")+"/")
}

// desktopSources are the values of the running configuration that the desktop step needs.
type desktopSources struct {
	roots                           desktopbackup.Roots
	sqlite                          map[string]string // archive name to live database
	databases                       []string
	configPath, dataDir, configRoot string
}

func (s *Server) desktopSources() desktopSources {
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	src := desktopSources{
		roots:      desktopbackup.RootsFromConfig(s.Cfg),
		sqlite:     config.SQLiteArchivePaths(s.Cfg),
		databases:  config.SQLiteDatabasePaths(s.Cfg),
		configPath: s.Cfg.ConfigPath,
		dataDir:    s.Cfg.Directories.DataDir,
	}
	if src.configPath != "" {
		src.configRoot = filepath.Dir(src.configPath)
		if src.dataDir == "" {
			src.dataDir = filepath.Join(src.configRoot, "data")
		}
	}
	return src
}

// excludeFile skips AuraGo's own data wherever it lies in a walked folder. Everything is resolved here once, so the
// check per file is a lookup.
func (src desktopSources) excludeFile() func(string) bool {
	files := map[string]bool{}
	var folders, allowed []string
	add := func(path string) {
		if path != "" {
			files[agoPathKey(agoRealPath(path))] = true
		}
	}
	for _, list := range [][]string{src.databases, agoMapValues(src.sqlite)} {
		for _, db := range list {
			for _, suffix := range []string{"", "-wal", "-shm", "-journal"} {
				add(db + suffix)
			}
		}
	}
	add(src.configPath)
	dataDirs := []string{src.dataDir}
	if src.configRoot != "" {
		add(filepath.Join(src.configRoot, ".env"))
		dataDirs = append(dataDirs, filepath.Join(src.configRoot, "data"))
	}
	for _, dir := range dataDirs {
		if dir == "" {
			continue
		}
		add(filepath.Join(dir, "vault.bin"))
		add(filepath.Join(dir, "tokens.json"))
		for _, private := range []string{config.WhatsAppStoreDir(dir), codeStudioHistoryDir(dir)} {
			if private != "" {
				folders = append(folders, agoPathKey(agoRealPath(private)))
			}
		}
	}
	// The whole data folder, when somebody placed it inside a desktop folder.
	if src.dataDir != "" {
		data := agoPathKey(agoRealPath(src.dataDir))
		for _, root := range []string{src.roots.Workspace, src.roots.Games} {
			if root != "" && agoKeyWithin(data, agoPathKey(root)) {
				folders = append(folders, data)
				break
			}
		}
	}
	// Build artefacts are part of the backup although they live in the data folder.
	if src.roots.CYDData != "" {
		allowed = append(allowed, agoPathKey(filepath.Join(src.roots.CYDData, "artifacts")))
	}
	return func(abs string) bool {
		key := agoPathKey(abs)
		if files[key] {
			return true
		}
		for _, dir := range folders {
			if agoKeyWithin(key, dir) {
				for _, keep := range allowed {
					if agoKeyWithin(key, keep) {
						return false
					}
				}
				return true
			}
		}
		return false
	}
}

func agoMapValues(m map[string]string) []string {
	values := make([]string, 0, len(m))
	for _, v := range m {
		values = append(values, v)
	}
	return values
}

// options collects what one backup of the desktop part reads. database returns the SQLite URI from which an app's
// inventory is read, or "" when the app has no database. Services may be nil when an app is off.
func (src desktopSources) options(ctx context.Context, logger *slog.Logger, cyd *cydcreator.Service, games *gamemaker.Service,
	database func(name string) (string, error)) (desktopbackup.Options, []desktopbackup.Skipped) {
	o := desktopbackup.Options{Roots: src.roots, ExcludeFile: src.excludeFile()}
	var failed []desktopbackup.Skipped
	read := func(name, label string, inventory func(*sql.DB) error) {
		uri, err := database(name)
		if err == nil && uri != "" {
			var db *sql.DB
			if db, err = sql.Open("sqlite", uri); err == nil {
				err = errors.Join(inventory(db), db.Close())
			}
		}
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			// The project folders still travel as ordinary files; revisions and artefacts are missing.
			logger.Warn("[Backup] Could not list app projects", "database", label, "error", err)
			failed = append(failed, desktopbackup.Skipped{Path: label, Reason: agoReasonDatabaseUnreadable})
		}
	}
	read(agoCYDDatabase, "cyd_creator.db", func(db *sql.DB) error {
		inv, err := cydcreator.BackupInventory(ctx, db)
		if err != nil {
			return err
		}
		for _, p := range inv.Projects {
			project := desktopbackup.Project{Kind: desktopbackup.KindCYDProject, Slug: p.Slug}
			if cyd != nil {
				project.Lock = func(context.Context) (func(), error) { return cyd.LockProjectFiles(p.ID), nil }
			}
			o.Projects = append(o.Projects, project)
		}
		for _, b := range inv.Blobs {
			o.Blobs = append(o.Blobs, desktopbackup.Blob{Kind: desktopbackup.KindCYDBlob, SHA256: b.SHA256, Size: b.Size})
		}
		o.Builds = inv.Builds
		return nil
	})
	read(agoGameDatabase, "game_maker.db", func(db *sql.DB) error {
		inv, err := gamemaker.BackupInventory(ctx, db)
		if err != nil {
			return err
		}
		for _, p := range inv.Projects {
			project := desktopbackup.Project{Kind: desktopbackup.KindGameProject, Slug: p.Slug}
			if games != nil {
				project.Lock = func(context.Context) (func(), error) { return games.LockProjectFiles(), nil }
			}
			o.Projects = append(o.Projects, project)
		}
		for _, b := range inv.Blobs {
			o.Blobs = append(o.Blobs, desktopbackup.Blob{Kind: desktopbackup.KindGameBlob, SHA256: b.SHA256, Size: b.Size})
		}
		return nil
	})
	return o, failed
}

// backupDesktopBudget is what the desktop part may take after used bytes of other entries.
func backupDesktopBudget(used int64, tempDir string) (int64, string) {
	budget, reason := agoMaxExtractSize-used-backupDesktopMargin, desktopbackup.ReasonTotalLimit
	if free, err := backupFreeBytes(tempDir); err == nil && free-backupDiskReserve < budget {
		budget, reason = free-backupDiskReserve, desktopbackup.ReasonNoSpace
	}
	return max(budget, 0), reason
}

// addDesktop writes the desktop part. Only an error of the archive or of the request aborts it.
func (a *agoArchive) addDesktop(s *Server, password, tempDir string) (desktopbackup.Report, *backupFailure) {
	fail := func(err error) (desktopbackup.Report, *backupFailure) {
		a.logger.Warn("[Backup] Failed to add desktop files", "error", err)
		return desktopbackup.Report{}, &backupFailure{agoBackupFailMsg("Failed to add desktop files to backup", err), 500}
	}
	o, failed := s.desktopSources().options(a.ctx, a.logger, s.CYDCreator, s.GameMaker, a.snapshotURI(s))
	o.StagingDir = filepath.Join(tempDir, "desktop")
	if err := os.Mkdir(o.StagingDir, 0o700); err != nil {
		return fail(err)
	}
	o.Budget, o.BudgetReason = backupDesktopBudget(a.totalBytes, tempDir)
	if o.Roots.Workspace != "" {
		o.Bundled = desktop.UnchangedBundled(o.Roots.Workspace)
	}
	if password == "" {
		o.Sensitive = codehistory.IsSensitivePath
	}
	selection, _, err := desktopbackup.Plan(a.ctx, o)
	if err != nil {
		return fail(err)
	}
	report, err := desktopbackup.Write(a.ctx, a.zw, selection)
	if err != nil {
		return fail(err)
	}
	a.totalBytes += report.Bytes
	a.contents = append(a.contents, fmt.Sprintf("desktop/ (%d Datei(en))", report.Files))
	// What the server itself found comes first, so that the capped list keeps it.
	var out desktopbackup.Report
	for _, f := range failed {
		out.Skip(f.Path, f.Reason, f.Size)
	}
	return agoMergeReports(out, report), nil
}

// agoMergeReports appends add to base, keeping the path list capped and the counts complete.
func agoMergeReports(base, add desktopbackup.Report) desktopbackup.Report {
	base.Files += add.Files
	base.Bytes += add.Bytes
	room := max(desktopbackup.MaxReportSkipped-len(base.Skipped), 0)
	base.Skipped = append(base.Skipped, add.Skipped[:min(room, len(add.Skipped))]...)
	for reason, n := range add.SkippedCounts {
		if base.SkippedCounts == nil {
			base.SkippedCounts = map[string]int{}
		}
		base.SkippedCounts[reason] += n
	}
	for key, n := range add.Omitted {
		if base.Omitted == nil {
			base.Omitted = map[string]int{}
		}
		base.Omitted[key] += n
	}
	return base
}

func agoSkippedTotal(report desktopbackup.Report) int {
	total := 0
	for _, n := range report.SkippedCounts {
		total += n
	}
	return total
}

var agoReasonTexts = map[string]string{
	desktopbackup.ReasonTooLarge:            "zu groß",
	desktopbackup.ReasonTotalLimit:          "Backup ist voll",
	desktopbackup.ReasonTooManyFiles:        "zu viele Dateien",
	desktopbackup.ReasonNoSpace:             "kein Speicherplatz",
	desktopbackup.ReasonUnreadable:          "nicht lesbar",
	desktopbackup.ReasonChangedWhileReading: "während des Lesens geändert",
	desktopbackup.ReasonLink:                "Verknüpfung",
	desktopbackup.ReasonMount:               "anderes Laufwerk",
	desktopbackup.ReasonSecretNoPassword:    "mögliche Zugangsdaten, ohne Passwort ausgelassen",
	desktopbackup.ReasonNameNotSupported:    "Name nicht unterstützt",
	desktopbackup.ReasonProjectUnavailable:  "Projekt nicht verfügbar",
}

// agoManifestSkipped are the lines of manifest.Skipped. The import reads the manifest with a 1 MiB limit.
func agoManifestSkipped(report desktopbackup.Report) []string {
	var lines []string
	for _, sk := range report.Skipped {
		if len(lines) == agoManifestSkippedLines {
			break
		}
		path := sk.Path
		if runes := []rune(path); len(runes) > 300 {
			path = "…" + string(runes[len(runes)-300:])
		}
		if sk.Reason == agoReasonDatabaseUnreadable && strings.HasPrefix(path, "sqlite/") {
			lines = append(lines, path+agoSnapshotFailedSuffix)
			continue
		}
		text := agoReasonTexts[sk.Reason]
		if text == "" {
			text = sk.Reason
		}
		lines = append(lines, fmt.Sprintf("%s (%s)", path, text))
	}
	if total := agoSkippedTotal(report); total > len(lines) {
		lines = append(lines, fmt.Sprintf("insgesamt %d Dateien oder Ordner fehlen", total))
	}
	return lines
}

// desktopOwned are the folders whose files the desktop part carries, so that the ordinary walks leave them out: the
// restore would otherwise write them twice, once without keeping the replaced file.
type desktopOwned struct {
	folders []string // path keys
	data    string   // the data folder inside a desktop folder: its files stay ordinary entries
}

func (s *Server) desktopOwnedFolders() *desktopOwned {
	src := s.desktopSources()
	o := &desktopOwned{}
	if src.roots.Workspace != "" {
		o.folders = append(o.folders, agoPathKey(src.roots.Workspace))
	}
	if src.dataDir != "" {
		data := agoPathKey(agoRealPath(src.dataDir))
		for _, folder := range o.folders {
			if agoKeyWithin(data, folder) {
				o.data = data
			}
		}
	}
	return o
}

// addProjects adds the game project folders of a games folder apart from the workspace. Its other content is not
// part of the desktop part.
func (o *desktopOwned) addProjects(ctx context.Context, a *agoArchive, s *Server) {
	if o == nil {
		return
	}
	src := s.desktopSources()
	options, _ := src.options(ctx, a.logger, nil, nil, a.snapshotURI(s))
	for _, p := range options.Projects {
		if p.Kind == desktopbackup.KindGameProject && src.roots.Games != "" {
			o.folders = append(o.folders, agoPathKey(filepath.Join(src.roots.Games, "Games", p.Slug)))
		}
	}
}

// has takes a path whose links are resolved.
func (o *desktopOwned) has(path string) bool {
	if o == nil {
		return false
	}
	key := agoPathKey(path)
	if o.data != "" && agoKeyWithin(key, o.data) {
		return false
	}
	return slices.ContainsFunc(o.folders, func(folder string) bool { return agoKeyWithin(key, folder) })
}

// snapshotURI reads an app's inventory from its staged snapshot.
func (a *agoArchive) snapshotURI(s *Server) func(string) (string, error) {
	dirs := s.restoreDirs()
	return func(name string) (string, error) {
		database := dirs.SQLite[name]
		if database == "" {
			return "", nil
		}
		abs, err := filepath.Abs(database)
		if err != nil {
			return "", err
		}
		snapshot, ok := a.snapshots[restoreDestinationKey(abs)]
		if !ok || snapshot.err != nil {
			return "", snapshot.err
		}
		return agoSQLiteURI(snapshot.path, "mode=ro&immutable=1"), nil
	}
}
