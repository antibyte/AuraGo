package server

// GET /api/wasbas/asset?path=WasBas/<project>/assets/… (P3 Part 0 section 5.2) hands one project asset to the WasBas
// IDE. The IDE forwards it to the sandboxed runner by postMessage, because the runner's CSP allows no network access.
// The file is read below the desktop workspace with the root-bound, regular-files-only file system of /files/desktop/.
// Symlinks that leave the root count as not found, and the size is checked before the bytes are read.

import (
	"io"
	"net/http"
	"path"
	"path/filepath"
	"strconv"
	"strings"

	"aurago/internal/wasbas/service"
)

const (
	wasbasAssetPath     = "/api/wasbas/asset"
	wasbasMaxAssetBytes = 16 << 20
)

// handleWasBasAsset serves GET /api/wasbas/asset. It answers 200 with the bytes, or {"error":code} with 400
// bad_path, 404 not_found, 413 too_large or 405 (Allow: GET).
func handleWasBasAsset(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet) {
			return
		}
		rel := r.URL.Query().Get("path")
		if !validWasBasAssetPath(rel) {
			writeWasBasError(w, http.StatusBadRequest, "bad_path", "")
			return
		}
		dir, ok := wasbasDesktopDir(s)
		if !ok {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		data, status, code := readWasBasAsset(dir, rel)
		if status != http.StatusOK {
			writeWasBasError(w, status, code, "")
			return
		}
		h := w.Header()
		h.Set("Content-Type", "application/octet-stream")
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Content-Security-Policy", "default-src 'none'")
		h.Set("Content-Length", strconv.Itoa(len(data)))
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(data)
	}
}

// validWasBasAssetPath is the path rule of section 5.2:
//   - project.ValidatePath, checked through service.Project because the server does not import project;
//   - the prefix WasBas/;
//   - assets as the third segment, with a file name after it.
//
// A backslash is refused too, so the segments the rule sees are the ones the file system sees.
func validWasBasAssetPath(p string) bool {
	if strings.ContainsRune(p, '\x5c') {
		return false
	}
	if _, err := service.Project([]service.File{{Path: p}}, ""); err != nil {
		return false
	}
	segs := strings.Split(p, "/")
	return len(segs) >= 4 && segs[0] == "WasBas" && segs[2] == "assets"
}

// wasbasDesktopDir is the folder /files/desktop/ serves (server_routes_ui.go), read under CfgMu. It reports false
// while the virtual desktop is off.
func wasbasDesktopDir(s *Server) (string, bool) {
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	if s.Cfg == nil || !s.Cfg.VirtualDesktop.Enabled {
		return "", false
	}
	dir := s.Cfg.VirtualDesktop.WorkspaceDir
	if strings.TrimSpace(dir) == "" {
		dir = filepath.Join(s.Cfg.Directories.WorkspaceDir, "virtual_desktop")
	}
	return dir, true
}

// readWasBasAsset opens rel below dir and reads it when it is at most wasbasMaxAssetBytes. It opens through the
// root-bound file system that readRootBoundFile uses, but checks the size before reading. It returns the bytes with
// 200, or the status and error code of the failure.
func readWasBasAsset(dir, rel string) ([]byte, int, string) {
	f, err := neuteredFileSystem{rootBoundFileSystem(dir)}.Open(path.Clean("/" + rel))
	if err != nil {
		return nil, http.StatusNotFound, "not_found"
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, http.StatusNotFound, "not_found"
	}
	if info.Size() > wasbasMaxAssetBytes {
		return nil, http.StatusRequestEntityTooLarge, "too_large"
	}
	data, err := io.ReadAll(io.LimitReader(f, wasbasMaxAssetBytes+1))
	if err != nil {
		return nil, http.StatusNotFound, "not_found"
	}
	if len(data) > wasbasMaxAssetBytes {
		return nil, http.StatusRequestEntityTooLarge, "too_large"
	}
	return data, http.StatusOK, ""
}
