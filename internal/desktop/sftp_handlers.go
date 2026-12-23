package desktop

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"path"
	"strings"

	"aurago/internal/security"
)

// sftpEntry represents a file/directory entry in the SFTP listing.
type sftpEntry struct {
	Name    string `json:"name"`
	Size    int64  `json:"size"`
	Mode    string `json:"mode"`
	ModTime string `json:"mod_time"`
	IsDir   bool   `json:"is_dir"`
	// IsLink marks a symbolic link in a listing; is_dir and size then describe
	// its target when that could be resolved.
	IsLink bool `json:"is_link,omitempty"`
}

// jsonSFTPError writes a JSON error response.
func jsonSFTPError(w http.ResponseWriter, msg string, code int) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func validateSFTPDeviceID(w http.ResponseWriter, r *http.Request, bodyDeviceID string, requireQuery bool) bool {
	guardedDeviceID := strings.TrimSpace(r.URL.Query().Get("device_id"))
	if guardedDeviceID == "" {
		if !requireQuery {
			return true
		}
		jsonSFTPError(w, "missing device_id", http.StatusBadRequest)
		return false
	}
	if guardedDeviceID != bodyDeviceID {
		jsonSFTPError(w, "device_id mismatch", http.StatusBadRequest)
		return false
	}
	return true
}

// jsonOK writes a JSON success response.
func jsonOK(w http.ResponseWriter, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(data)
}

// writeRemoteOpError answers a failed file operation: coded errors keep their
// code, missing files and refused permissions get one, the rest stays 502.
func writeRemoteOpError(w http.ResponseWriter, prefix string, err error) {
	var fe *fileAccessError
	switch {
	case errors.As(err, &fe):
		writeRemoteFSError(w, err)
	case errors.Is(err, os.ErrNotExist):
		writeRemoteFSError(w, newFileAccessError(http.StatusNotFound, codeRemoteNotFound, fmt.Sprintf("%s: %v", prefix, err)))
	case errors.Is(err, os.ErrExist):
		writeRemoteFSError(w, newFileAccessError(http.StatusConflict, codeDestinationExists, fmt.Sprintf("%s: %v", prefix, err)))
	case errors.Is(err, os.ErrPermission):
		writeRemoteFSError(w, newFileAccessError(http.StatusForbidden, codePermissionDenied, fmt.Sprintf("%s: %v", prefix, err)))
	default:
		jsonSFTPError(w, fmt.Sprintf("%s: %v", prefix, err), http.StatusBadGateway)
	}
}

// remoteRequestPaths checks root and normalises the paths in place. It writes
// the error response itself when that fails.
func remoteRequestPaths(w http.ResponseWriter, root string, paths ...*string) (filesystem, ok bool) {
	filesystem, err := parseRemoteRoot(root)
	if err != nil {
		writeRemoteFSError(w, err)
		return false, false
	}
	for _, p := range paths {
		if *p, err = normalizeSFTPRemotePath(*p, filesystem); err != nil {
			jsonSFTPError(w, err.Error(), http.StatusBadRequest)
			return false, false
		}
	}
	return filesystem, true
}

// openFS opens the file backend for a request and writes the error response
// itself when that fails.
func openFS(w http.ResponseWriter, r *http.Request, deps remoteFilesDeps, deviceID string, filesystem bool) (remoteFS, bool) {
	deps.filesystem = filesystem
	fsys, err := remoteFSOpener(r, deviceID, deps)
	if err != nil {
		writeRemoteFSError(w, err)
		return nil, false
	}
	return fsys, true
}

// HandleSFTPList returns a handler that lists directory contents.
func HandleSFTPList(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, opts ...RemoteFilesOptions) http.HandlerFunc {
	deps := newRemoteFilesDeps(inventoryDB, vault, logger, opts)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonSFTPError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		deviceID := strings.TrimSpace(r.URL.Query().Get("device_id"))
		dirPath := r.URL.Query().Get("path")
		if deviceID == "" {
			jsonSFTPError(w, "missing device_id", http.StatusBadRequest)
			return
		}
		if dirPath == "" {
			dirPath = "/"
		}
		filesystem, ok := remoteRequestPaths(w, r.URL.Query().Get("root"), &dirPath)
		if !ok {
			return
		}

		fsys, ok := openFS(w, r, deps, deviceID, filesystem)
		if !ok {
			return
		}
		defer fsys.Close()

		entries, err := fsys.ReadDir(r.Context(), dirPath)
		if err != nil {
			writeRemoteOpError(w, "read directory", err)
			return
		}
		if entries == nil {
			entries = []sftpEntry{}
		}
		root, label := remoteRootHome, fsys.RootLabel()
		if filesystem {
			root, label = remoteRootFilesystem, "/"
		}
		roots := []string{remoteRootHome}
		if leased, ok := fsys.(interface{ Roots() []string }); ok {
			roots = leased.Roots()
		}
		jsonOK(w, map[string]interface{}{
			"entries": entries, "backend": fsys.Backend(), "root_label": label,
			"root": root, "roots": roots, "upload_max_bytes": maxSFTPUploadBytes,
		})
	}
}

// HandleSFTPStat returns a handler that stats a single file/directory.
func HandleSFTPStat(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, opts ...RemoteFilesOptions) http.HandlerFunc {
	deps := newRemoteFilesDeps(inventoryDB, vault, logger, opts)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonSFTPError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		deviceID := strings.TrimSpace(r.URL.Query().Get("device_id"))
		filePath := r.URL.Query().Get("path")
		if deviceID == "" || filePath == "" {
			jsonSFTPError(w, "missing device_id or path", http.StatusBadRequest)
			return
		}
		filesystem, ok := remoteRequestPaths(w, r.URL.Query().Get("root"), &filePath)
		if !ok {
			return
		}

		fsys, ok := openFS(w, r, deps, deviceID, filesystem)
		if !ok {
			return
		}
		defer fsys.Close()

		entry, err := fsys.Stat(r.Context(), filePath)
		if err != nil {
			writeRemoteOpError(w, "stat", err)
			return
		}
		jsonOK(w, entry)
	}
}

// HandleSFTPMkdir returns a handler that creates a directory.
func HandleSFTPMkdir(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, opts ...RemoteFilesOptions) http.HandlerFunc {
	deps := newRemoteFilesDeps(inventoryDB, vault, logger, opts)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonSFTPError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			DeviceID string `json:"device_id"`
			Path     string `json:"path"`
			Root     string `json:"root"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			jsonSFTPError(w, "invalid request body", http.StatusBadRequest)
			return
		}
		req.DeviceID = strings.TrimSpace(req.DeviceID)
		if req.DeviceID == "" || req.Path == "" {
			jsonSFTPError(w, "missing device_id or path", http.StatusBadRequest)
			return
		}
		if !validateSFTPDeviceID(w, r, req.DeviceID, true) {
			return
		}
		filesystem, ok := remoteRequestPaths(w, req.Root, &req.Path)
		if !ok {
			return
		}

		fsys, ok := openFS(w, r, deps, req.DeviceID, filesystem)
		if !ok {
			return
		}
		defer fsys.Close()

		if err := fsys.Mkdir(r.Context(), req.Path); err != nil {
			// SFTP only answers "failure" for a name that is taken. A refusal
			// of our own already says what is wrong.
			var refused *fileAccessError
			if !errors.As(err, &refused) {
				if _, lerr := fsys.Lstat(r.Context(), req.Path); lerr == nil {
					err = destinationExistsError()
				}
			}
			writeRemoteOpError(w, "mkdir", err)
			return
		}
		jsonOK(w, map[string]bool{"ok": true})
	}
}

// HandleSFTPDelete returns a handler that deletes a file or directory.
func HandleSFTPDelete(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, opts ...RemoteFilesOptions) http.HandlerFunc {
	deps := newRemoteFilesDeps(inventoryDB, vault, logger, opts)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonSFTPError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			DeviceID string `json:"device_id"`
			Path     string `json:"path"`
			Root     string `json:"root"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			jsonSFTPError(w, "invalid request body", http.StatusBadRequest)
			return
		}
		req.DeviceID = strings.TrimSpace(req.DeviceID)
		if req.DeviceID == "" || req.Path == "" {
			jsonSFTPError(w, "missing device_id or path", http.StatusBadRequest)
			return
		}
		if !validateSFTPDeviceID(w, r, req.DeviceID, true) {
			return
		}
		filesystem, ok := remoteRequestPaths(w, req.Root, &req.Path)
		if !ok {
			return
		}

		fsys, ok := openFS(w, r, deps, req.DeviceID, filesystem)
		if !ok {
			return
		}
		defer fsys.Close()

		// Not Stat: a link is removed itself, never what it points to.
		info, err := fsys.Lstat(r.Context(), req.Path)
		if err != nil {
			writeRemoteOpError(w, "stat", err)
			return
		}
		if err := fsys.Remove(r.Context(), req.Path, info.IsDir); err != nil {
			label := "remove"
			if info.IsDir {
				label = "remove directory"
			}
			writeRemoteOpError(w, label, err)
			return
		}
		jsonOK(w, map[string]bool{"ok": true})
	}
}

// HandleSFTPRename returns a handler that renames a file or directory.
func HandleSFTPRename(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, opts ...RemoteFilesOptions) http.HandlerFunc {
	deps := newRemoteFilesDeps(inventoryDB, vault, logger, opts)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonSFTPError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			DeviceID string `json:"device_id"`
			OldPath  string `json:"old_path"`
			NewPath  string `json:"new_path"`
			Root     string `json:"root"`
			// Overwrite: missing means false.
			Overwrite bool `json:"overwrite"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			jsonSFTPError(w, "invalid request body", http.StatusBadRequest)
			return
		}
		req.DeviceID = strings.TrimSpace(req.DeviceID)
		if req.DeviceID == "" || req.OldPath == "" || req.NewPath == "" {
			jsonSFTPError(w, "missing device_id, old_path, or new_path", http.StatusBadRequest)
			return
		}
		if !validateSFTPDeviceID(w, r, req.DeviceID, true) {
			return
		}
		filesystem, ok := remoteRequestPaths(w, req.Root, &req.OldPath, &req.NewPath)
		if !ok {
			return
		}

		fsys, ok := openFS(w, r, deps, req.DeviceID, filesystem)
		if !ok {
			return
		}
		defer fsys.Close()

		if err := moveRemoteEntry(r.Context(), fsys, req.OldPath, req.NewPath, req.Overwrite); err != nil {
			writeRemoteOpError(w, "rename", err)
			return
		}
		jsonOK(w, map[string]bool{"ok": true})
	}
}

// copyRemoteFile streams src to dst on one backend and reports the first error
// including the destination's close error (SMB reports write failures there).
func copyRemoteFile(ctx context.Context, fsys remoteFS, src, dst string, overwrite bool) error {
	info, err := fsys.Stat(ctx, src)
	if err != nil {
		return fmt.Errorf("open source: %w", err)
	}
	if info.IsDir {
		return newFileAccessError(http.StatusBadRequest, codeCopyDirUnsupported, "folders cannot be copied")
	}
	in, _, err := fsys.Open(ctx, src)
	if err != nil {
		return fmt.Errorf("open source: %w", err)
	}
	defer in.Close()
	if err := writeRemoteFileSafely(ctx, fsys, dst, in, remoteWrite{noReplace: !overwrite}); err != nil {
		return fmt.Errorf("copy: %w", err)
	}
	return nil
}

// HandleSFTPCopy returns a handler that copies a file (read + write through the server).
func HandleSFTPCopy(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, opts ...RemoteFilesOptions) http.HandlerFunc {
	deps := newRemoteFilesDeps(inventoryDB, vault, logger, opts)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonSFTPError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			DeviceID string `json:"device_id"`
			SrcPath  string `json:"src_path"`
			DstPath  string `json:"dst_path"`
			Root     string `json:"root"`
			// Overwrite: missing means true for copy and false for move.
			Overwrite *bool `json:"overwrite"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			jsonSFTPError(w, "invalid request body", http.StatusBadRequest)
			return
		}
		req.DeviceID = strings.TrimSpace(req.DeviceID)
		if req.DeviceID == "" || req.SrcPath == "" || req.DstPath == "" {
			jsonSFTPError(w, "missing device_id, src_path, or dst_path", http.StatusBadRequest)
			return
		}
		if !validateSFTPDeviceID(w, r, req.DeviceID, true) {
			return
		}
		filesystem, ok := remoteRequestPaths(w, req.Root, &req.SrcPath, &req.DstPath)
		if !ok {
			return
		}

		fsys, ok := openFS(w, r, deps, req.DeviceID, filesystem)
		if !ok {
			return
		}
		defer fsys.Close()

		overwrite := req.Overwrite == nil || *req.Overwrite
		if err := copyRemoteFile(r.Context(), fsys, req.SrcPath, req.DstPath, overwrite); err != nil {
			var fe *fileAccessError
			if errors.As(err, &fe) || errors.Is(err, os.ErrNotExist) || errors.Is(err, os.ErrExist) || errors.Is(err, os.ErrPermission) {
				writeRemoteOpError(w, "copy", err)
				return
			}
			jsonSFTPError(w, err.Error(), http.StatusBadGateway)
			return
		}
		jsonOK(w, map[string]bool{"ok": true})
	}
}

// HandleSFTPMove returns a handler that moves a file (a rename on the remote host).
func HandleSFTPMove(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, opts ...RemoteFilesOptions) http.HandlerFunc {
	deps := newRemoteFilesDeps(inventoryDB, vault, logger, opts)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonSFTPError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			DeviceID string `json:"device_id"`
			SrcPath  string `json:"src_path"`
			DstPath  string `json:"dst_path"`
			Root     string `json:"root"`
			// Overwrite: missing means true for copy and false for move.
			Overwrite *bool `json:"overwrite"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			jsonSFTPError(w, "invalid request body", http.StatusBadRequest)
			return
		}
		req.DeviceID = strings.TrimSpace(req.DeviceID)
		if req.DeviceID == "" || req.SrcPath == "" || req.DstPath == "" {
			jsonSFTPError(w, "missing device_id, src_path, or dst_path", http.StatusBadRequest)
			return
		}
		if !validateSFTPDeviceID(w, r, req.DeviceID, true) {
			return
		}
		filesystem, ok := remoteRequestPaths(w, req.Root, &req.SrcPath, &req.DstPath)
		if !ok {
			return
		}

		fsys, ok := openFS(w, r, deps, req.DeviceID, filesystem)
		if !ok {
			return
		}
		defer fsys.Close()

		overwrite := req.Overwrite != nil && *req.Overwrite
		if err := moveRemoteEntry(r.Context(), fsys, req.SrcPath, req.DstPath, overwrite); err != nil {
			writeRemoteOpError(w, "move", err)
			return
		}
		jsonOK(w, map[string]bool{"ok": true})
	}
}

// HandleSFTPDownload returns a handler that downloads a file from the remote host.
func HandleSFTPDownload(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, opts ...RemoteFilesOptions) http.HandlerFunc {
	deps := newRemoteFilesDeps(inventoryDB, vault, logger, opts)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonSFTPError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		deviceID := strings.TrimSpace(r.URL.Query().Get("device_id"))
		filePath := r.URL.Query().Get("path")
		if deviceID == "" || filePath == "" {
			jsonSFTPError(w, "missing device_id or path", http.StatusBadRequest)
			return
		}
		filesystem, ok := remoteRequestPaths(w, r.URL.Query().Get("root"), &filePath)
		if !ok {
			return
		}

		fsys, ok := openFS(w, r, deps, deviceID, filesystem)
		if !ok {
			return
		}
		defer fsys.Close()

		src, size, err := fsys.Open(r.Context(), filePath)
		if err != nil {
			writeRemoteOpError(w, "open remote file", err)
			return
		}
		defer src.Close()

		disposition := mime.FormatMediaType("attachment", map[string]string{"filename": path.Base(filePath)})
		if disposition == "" {
			disposition = "attachment"
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", disposition)
		w.Header().Set("Content-Length", fmt.Sprintf("%d", size))

		if _, err := io.Copy(w, src); err != nil {
			deps.logger.Warn("SFTP download stream error", "error", err)
		}
	}
}
