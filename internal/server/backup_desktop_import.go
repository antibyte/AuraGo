package server

import (
	"archive/zip"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"aurago/internal/desktopbackup"
	"aurago/internal/desktoprestore"
	"aurago/internal/restorepending"
)

// backupImportMargin is what an import leaves free beyond the data it writes.
const backupImportMargin = 64 << 20

// agoDesktopImport is what the import answer says about the desktop part.
type agoDesktopImport struct {
	Files     int   `json:"files"`
	Bytes     int64 `json:"bytes"`
	New       int   `json:"new"`
	Replaced  int   `json:"replaced"`
	Unchanged int   `json:"unchanged"`
	Projects  int   `json:"projects"`
	// ProjectsReplaced folders are swapped as a whole; MovedAside files exist only in them.
	ProjectsReplaced int                     `json:"projects_replaced"`
	MovedAside       int                     `json:"moved_aside"`
	Ignored          int                     `json:"ignored"`
	Skipped          []desktopbackup.Skipped `json:"skipped"`
	SkippedCounts    map[string]int          `json:"skipped_counts"`
}

// agoSplitDesktop separates the desktop entries. They never pass the rules of the other entries: their destinations
// come from desktopbackup alone, out of the verified index.
func agoSplitDesktop(files []*zip.File) (rest, desktop []*zip.File) {
	for _, f := range files {
		if strings.HasPrefix(f.Name, desktopbackup.PrefixDesktop) {
			desktop = append(desktop, f)
		} else {
			rest = append(rest, f)
		}
	}
	return rest, desktop
}

// agoDesktopSizes returns what the desktop entries count against the size limit (the index has its own) and what
// they take in the payload. ok is false above the limits.
func agoDesktopSizes(files []*zip.File) (content, compressed int64, ok bool) {
	for _, f := range files {
		if f.UncompressedSize64 > uint64(agoMaxExtractSize) || f.CompressedSize64 > uint64(agoMaxUploadSize) {
			return 0, 0, false
		}
		compressed += int64(f.CompressedSize64)
		if f.Name == desktopbackup.IndexPath {
			if f.UncompressedSize64 > desktopbackup.MaxIndexBytes {
				return 0, 0, false
			}
		} else {
			content += int64(f.UncompressedSize64)
		}
		if content > agoMaxExtractSize || compressed > agoMaxUploadSize {
			return 0, 0, false
		}
	}
	return content, compressed, true
}

func writeBackupError(w http.ResponseWriter, status int, code, message string, extra map[string]any) {
	body := map[string]any{"error": code, "message": message}
	for k, v := range extra {
		body[k] = v
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func agoFormatBytes(n int64) string {
	value, unit := float64(n)/(1<<20), "MB"
	if value >= 1024 {
		value, unit = value/1024, "GB"
	}
	return strings.Replace(fmt.Sprintf("%.1f %s", value, unit), ".", ",", 1)
}

// agoHasSpace writes backup_no_space when the volume of dir cannot take need bytes. An unknown free space passes.
func agoHasSpace(w http.ResponseWriter, dir string, need int64) bool {
	free, err := backupFreeBytes(dir)
	if err != nil || free >= need {
		return true
	}
	writeNoSpace(w, need)
	return false
}

func writeNoSpace(w http.ResponseWriter, need int64) {
	writeBackupError(w, http.StatusInsufficientStorage, "backup_no_space",
		"Nicht genug freier Speicherplatz. Benötigt werden etwa "+agoFormatBytes(need)+".", map[string]any{"needed_bytes": need})
}

// stageDesktop verifies the desktop entries, keeps them as the payload of the pending restore and says what they
// would change. It answers and returns ok=false on failure.
func (s *Server) stageDesktop(ctx context.Context, w http.ResponseWriter, stagingRoot string, files []*zip.File) (
	payload *restorepending.DesktopPayload, answer *agoDesktopImport, apps desktoprestore.AppChanges, ok bool) {
	fail := func(err error) (*restorepending.DesktopPayload, *agoDesktopImport, desktoprestore.AppChanges, bool) {
		s.Logger.Warn("[Backup] Desktop part of the import rejected", "error", err)
		switch {
		case errors.Is(err, desktopbackup.ErrFormatUnsupported):
			writeBackupError(w, http.StatusBadRequest, desktopbackup.CodeFormatUnsupported,
				"Dieses Backup stammt aus einer neueren AuraGo-Version. Aktualisiere AuraGo zuerst.", nil)
		case errors.Is(err, desktopbackup.ErrIndexInvalid):
			writeBackupError(w, http.StatusBadRequest, desktopbackup.CodeIndexInvalid,
				"Der Desktop-Teil des Backups ist beschädigt. Es wurde nichts geändert.", nil)
		default:
			jsonError(w, "Failed to stage the desktop files", http.StatusInternalServerError)
		}
		return nil, nil, desktoprestore.AppChanges{}, false
	}
	file := filepath.Join(stagingRoot, desktoprestore.PayloadName)
	info, err := desktoprestore.WritePayload(ctx, file, files)
	if err != nil {
		return fail(err)
	}
	opened, err := desktoprestore.OpenPayload(file)
	if err != nil {
		return fail(err)
	}
	sources := s.desktopSources()
	changes, err := opened.Classify(ctx, sources.roots, sources.excludeFile())
	// Closed before staging: Windows cannot move an open file.
	if err = errors.Join(err, opened.Close()); err != nil {
		return fail(err)
	}
	if short := changes.CheckSpace(backupFreeBytes); short != nil {
		writeNoSpace(w, short.Need)
		return nil, nil, desktoprestore.AppChanges{}, false
	}
	// A part without a single entry changes nothing and is not kept.
	if info.Entries == 0 {
		if err := os.Remove(file); err != nil {
			return fail(err)
		}
	} else {
		payload = &restorepending.DesktopPayload{File: file, SHA256: info.SHA256, Bytes: info.Bytes, Entries: info.Entries}
	}
	answer = &agoDesktopImport{
		Files: changes.Files, Bytes: changes.Bytes, New: changes.New, Replaced: changes.Replaced, Unchanged: changes.Unchanged,
		Projects: changes.Projects, ProjectsReplaced: changes.ProjectsReplaced, MovedAside: changes.MovedAside, Ignored: info.Ignored, Skipped: changes.Skipped, SkippedCounts: changes.SkippedCounts,
	}
	return payload, answer, changes.Apps, true
}

// agoAddDesktopApps adds apps and widgets to the changes that need confirmation: their code runs inside AuraGo.
func agoAddDesktopApps(changes *restorepending.SecurityChanges, apps desktoprestore.AppChanges) {
	if len(apps.New)+len(apps.Changed) == 0 {
		return
	}
	examples := slices.Concat(apps.New, apps.Changed)
	changes.Files = append(changes.Files, restorepending.FileChange{
		Category: "desktop_apps", New: len(apps.New), Changed: len(apps.Changed),
		Examples: examples[:min(len(examples), securityChangeExampleCap)],
	})
}

// agoBringsProjects reports a staged CYD Creator or Game Maker database with projects.
func agoBringsProjects(entries []agoImportEntry, sqlitePaths map[string]string) bool {
	for _, app := range []struct{ archive, plain, table string }{
		{agoCYDDatabase, "data/cyd_creator.db", "cc_projects"},
		{agoGameDatabase, "data/game_maker.db", "gm_projects"},
	} {
		for _, e := range entries {
			clean := filepath.ToSlash(e.clean)
			if e.isDir || !(clean == app.archive || clean == app.plain || sqlitePaths[app.archive] != "" && sameRestorePath(e.dest, sqlitePaths[app.archive])) {
				continue
			}
			db, err := sql.Open("sqlite", agoSQLiteURI(e.stage, "mode=ro&immutable=1"))
			if err != nil {
				continue
			}
			var n int
			err = db.QueryRow("SELECT COUNT(*) FROM " + app.table).Scan(&n)
			_ = db.Close()
			if err == nil && n > 0 {
				return true
			}
		}
	}
	return false
}

// agoReadEntry reads a small archive entry.
func agoReadEntry(f *zip.File, limit int64) ([]byte, error) {
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	return io.ReadAll(io.LimitReader(rc, limit))
}

// agoStagedConfigData returns the config.yaml of the archive, or nil.
func agoStagedConfigData(entries []agoImportEntry) []byte {
	for _, e := range entries {
		if e.file != nil && !e.isDir && filepath.ToSlash(e.clean) == "config.yaml" {
			data, err := agoReadEntry(e.file, 8<<20)
			if err != nil {
				return nil
			}
			return data
		}
	}
	return nil
}

func agoFileExists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}
