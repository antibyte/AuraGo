package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"aurago/internal/desktop"
)

func handleDesktopBootstrap(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		svc, _, err := s.getDesktopService(r.Context())
		var payload desktop.BootstrapPayload
		if err != nil {
			payload = s.disabledDesktopBootstrap()
		} else if payload, err = svc.Bootstrap(r.Context()); err != nil {
			jsonError(w, "Failed to load desktop", http.StatusInternalServerError)
			return
		}
		s.enrichDesktopBootstrap(&payload)
		s.projectDashboardShortcuts(r, &payload)
		payload = filterDesktopBootstrap(s, r, payload)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(payload)
	}
}

func handleDesktopFiles(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		svc, _, err := s.getDesktopService(r.Context())
		if err != nil {
			writeDesktopUnavailable(w, err)
			return
		}
		query := r.URL.Query()
		if query.Get("recursive") == "true" {
			offset := parseDesktopFilesInt(query.Get("offset"), 0)
			limit := parseDesktopFilesInt(query.Get("limit"), 500)
			if limit > 1000 {
				limit = 1000
			}
			files, hasMore, err := svc.ListFilesRecursive(r.Context(), query.Get("path"), offset, limit)
			if err != nil {
				writeDesktopServiceError(w, err)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "files": files, "offset": offset, "limit": limit, "has_more": hasMore})
			return
		}
		files, err := svc.ListFiles(r.Context(), query.Get("path"))
		if err != nil {
			writeDesktopServiceError(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "files": files})
	}
}

func parseDesktopFilesInt(raw string, fallback int) int {
	if strings.TrimSpace(raw) == "" {
		return fallback
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < 0 {
		return fallback
	}
	return n
}

func desktopTargetContext(ctx context.Context, r *http.Request, dir string) context.Context {
	if r.Header.Get("X-AuraGo-Require-Directory") == "1" {
		return desktop.WithRequiredDirectory(ctx, dir)
	}
	return ctx
}

func handleDesktopFile(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopOperation(s, w, r, desktopMethodScope(r.Method), desktopMethodOperation(r.Method)) {
			return
		}
		svc, hub, err := s.getDesktopService(r.Context())
		if err != nil {
			writeDesktopUnavailable(w, err)
			return
		}
		switch r.Method {
		case http.MethodHead:
			data, entry, err := svc.ReadFileBytes(r.Context(), r.URL.Query().Get("path"))
			if err != nil {
				status, _ := desktopServiceErrorText(err)
				w.WriteHeader(status)
				return
			}
			w.Header().Set("ETag", desktop.NoteVersion(data))
			w.Header().Set("Content-Length", strconv.FormatInt(entry.Size, 10))
			w.WriteHeader(http.StatusOK)
		case http.MethodGet:
			content, entry, err := svc.ReadFile(r.Context(), r.URL.Query().Get("path"))
			if err != nil {
				writeDesktopServiceError(w, err)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			version := desktop.NoteVersion([]byte(content))
			w.Header().Set("ETag", version)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "entry": entry, "content": content, "version": version})
		case http.MethodPut:
			precondition, err := desktopFilePrecondition(r)
			if err != nil {
				writeDesktopFileError(w, err)
				return
			}
			var body struct {
				Path    string `json:"path"`
				Content string `json:"content"`
			}
			if err := decodeDesktopJSON(w, r, &body, desktopFileJSONBodyLimit(svc)); err != nil {
				jsonError(w, "Invalid JSON", http.StatusBadRequest)
				return
			}
			if body.Path == "" {
				body.Path = r.URL.Query().Get("path")
			}
			if _, err := svc.WriteFileBytesConditional(desktopTargetContext(r.Context(), r, filepath.Dir(body.Path)), body.Path, []byte(body.Content), desktop.SourceUser, precondition); err != nil {
				writeDesktopFileError(w, err)
				return
			}
			event := desktop.Event{Type: "desktop_changed", Payload: map[string]interface{}{"operation": "write_file", "path": body.Path}, CreatedAt: time.Now().UTC()}
			broadcastDesktopEvent(s, hub, event)
			w.Header().Set("Content-Type", "application/json")
			version := desktop.NoteVersion([]byte(body.Content))
			w.Header().Set("ETag", version)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "path": body.Path, "version": version})
		case http.MethodPatch:
			precondition, err := desktopFilePrecondition(r)
			if err != nil {
				writeDesktopFileError(w, err)
				return
			}
			var body struct {
				OldPath string `json:"old_path"`
				NewPath string `json:"new_path"`
			}
			if err := decodeDesktopJSON(w, r, &body, desktopSmallJSONBodyLimit); err != nil {
				jsonError(w, "Invalid JSON", http.StatusBadRequest)
				return
			}
			path, undoReceipt, err := svc.MovePathWithReceipt(desktopTargetContext(r.Context(), r, filepath.Dir(body.NewPath)), body.OldPath, body.NewPath, desktop.SourceUser, precondition)
			if err != nil {
				if errors.Is(err, desktop.ErrFileUndoUncertain) {
					broadcastDesktopEvent(s, hub, desktop.Event{Type: "desktop_changed", Payload: map[string]interface{}{"operation": "move_path_uncertain"}, CreatedAt: time.Now().UTC()})
				}
				writeDesktopUndoError(w, err)
				return
			}
			event := desktop.Event{Type: "desktop_changed", Payload: map[string]interface{}{"operation": "move_path", "old_path": body.OldPath, "new_path": path}, CreatedAt: time.Now().UTC()}
			broadcastDesktopEvent(s, hub, event)
			w.Header().Set("Content-Type", "application/json")
			response := map[string]interface{}{"status": "ok", "path": path}
			if undoReceipt != "" {
				response["undo_receipt"] = undoReceipt
			}
			_ = json.NewEncoder(w).Encode(response)
		case http.MethodDelete:
			path := r.URL.Query().Get("path")
			if err := svc.DeletePath(r.Context(), path, desktop.SourceUser); err != nil {
				writeDesktopServiceError(w, err)
				return
			}
			event := desktop.Event{Type: "desktop_changed", Payload: map[string]interface{}{"operation": "delete_path", "path": path}, CreatedAt: time.Now().UTC()}
			broadcastDesktopEvent(s, hub, event)
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok"})
		default:
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

func handleDesktopDirectory(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopOperation(s, w, r, desktopScopeWrite, desktopWrite) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		svc, hub, err := s.getDesktopService(r.Context())
		if err != nil {
			writeDesktopUnavailable(w, err)
			return
		}
		var body struct {
			Path string `json:"path"`
		}
		if err := decodeDesktopJSON(w, r, &body, desktopSmallJSONBodyLimit); err != nil {
			jsonError(w, "Invalid JSON", http.StatusBadRequest)
			return
		}
		if err := svc.CreateDirectory(desktopTargetContext(r.Context(), r, filepath.Dir(body.Path)), body.Path, desktop.SourceUser); err != nil {
			writeDesktopServiceError(w, err)
			return
		}
		event := desktop.Event{Type: "desktop_changed", Payload: map[string]interface{}{"operation": "create_directory", "path": body.Path}, CreatedAt: time.Now().UTC()}
		broadcastDesktopEvent(s, hub, event)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok"})
	}
}

func handleDesktopCopy(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopOperation(s, w, r, desktopScopeWrite, desktopWrite) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		svc, hub, err := s.getDesktopService(r.Context())
		if err != nil {
			writeDesktopUnavailable(w, err)
			return
		}
		var body struct {
			SourcePath string `json:"source_path"`
			DestPath   string `json:"dest_path"`
		}
		if err := decodeDesktopJSON(w, r, &body, desktopSmallJSONBodyLimit); err != nil {
			jsonError(w, "Invalid JSON", http.StatusBadRequest)
			return
		}
		if body.SourcePath == "" || body.DestPath == "" {
			jsonError(w, "source_path and dest_path are required", http.StatusBadRequest)
			return
		}
		precondition, err := desktopFilePrecondition(r)
		if err != nil {
			writeDesktopFileError(w, err)
			return
		}
		if err := svc.CopyPathConditional(desktopTargetContext(r.Context(), r, filepath.Dir(body.DestPath)), body.SourcePath, body.DestPath, desktop.SourceUser, precondition); err != nil {
			writeDesktopFileError(w, err)
			return
		}
		event := desktop.Event{Type: "desktop_changed", Payload: map[string]interface{}{"operation": "copy_path", "source_path": body.SourcePath, "dest_path": body.DestPath}, CreatedAt: time.Now().UTC()}
		broadcastDesktopEvent(s, hub, event)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "path": body.DestPath})
	}
}

func handleDesktopPreview(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		svc, _, err := s.getDesktopService(r.Context())
		if err != nil {
			writeDesktopUnavailable(w, err)
			return
		}
		file, entry, mimeType, err := svc.OpenPreviewFile(r.Context(), r.URL.Query().Get("path"))
		if err != nil {
			writeDesktopServiceError(w, err)
			return
		}
		defer file.Close()
		if !isDesktopPreviewImageMIME(mimeType) {
			jsonError(w, "desktop preview only supports image files", http.StatusUnsupportedMediaType)
			return
		}
		maxSize := int64(svc.Config().MaxFileSizeMB) * 1024 * 1024
		if maxSize <= 0 {
			maxSize = 50 * 1024 * 1024
		}
		if entry.Size > maxSize {
			jsonError(w, "desktop preview file exceeds max size", http.StatusRequestEntityTooLarge)
			return
		}
		hash := sha256.New()
		n, err := io.Copy(hash, io.LimitReader(file, maxSize+1))
		if err != nil || n > maxSize {
			jsonError(w, "Could not read image", http.StatusBadRequest)
			return
		}
		if _, err := file.Seek(0, io.SeekStart); err != nil {
			jsonError(w, "Could not read image", http.StatusBadRequest)
			return
		}
		w.Header().Set("ETag", fmt.Sprintf(`"%x"`, hash.Sum(nil)))
		w.Header().Set("Content-Type", mimeType)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=120")
		w.Header().Set("Content-Disposition", fmt.Sprintf(`inline; filename="%s"`, sanitizeContentDisposition(entry.Name)))
		http.ServeContent(w, r, entry.Name, entry.ModTime, file)
	}
}

func isDesktopPreviewImageMIME(mimeType string) bool {
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "image/avif", "image/bmp", "image/gif", "image/jpeg", "image/png", "image/webp":
		return true
	default:
		return false
	}
}

// sanitizeUploadFilename sanitizes a filename from a multipart upload to prevent path traversal.
// It extracts the base name, removes null bytes, strips remaining path separators,
// and falls back to a safe default if the result is empty or only dots.
func sanitizeUploadFilename(name string) string {
	// Extract base name only to strip any directory components
	base := filepath.Base(name)

	// Remove null bytes
	base = strings.ReplaceAll(base, "\x00", "")

	// Replace any remaining path separators
	base = strings.ReplaceAll(base, "/", "")
	base = strings.ReplaceAll(base, "\\", "")

	// Validate the result is not empty or just dots
	if base == "" || base == "." || base == ".." {
		return "unnamed_file"
	}

	return base
}

var errDesktopUploadTargetExists = errors.New("desktop upload target exists")

func desktopUploadNameCandidate(name string, index int) string {
	if index <= 0 {
		return name
	}
	ext := filepath.Ext(name)
	base := strings.TrimSuffix(name, ext)
	if ext == "" {
		return fmt.Sprintf("%s (%d)", base, index)
	}
	return fmt.Sprintf("%s (%d)%s", base, index, ext)
}

func writeDesktopUploadFile(ctx context.Context, svc *desktop.Service, destDir, safeName string, content []byte, unique bool, conditions ...desktop.FileWritePrecondition) (string, error) {
	destDir = strings.TrimRight(destDir, "/")
	if destDir != "" {
		destDir += "/"
	}
	if !unique {
		destPath := destDir + safeName
		condition := func(state desktop.FileWriteState) error {
			if state.Exists {
				return errDesktopUploadTargetExists
			}
			return nil
		}
		if len(conditions) > 0 && conditions[0] != nil {
			condition = conditions[0]
		}
		if _, err := svc.WriteFileBytesConditional(ctx, destPath, content, desktop.SourceUser, condition); err != nil {
			return "", err
		}
		return destPath, nil
	}
	for index := 0; index < 1000; index++ {
		candidateName := desktopUploadNameCandidate(safeName, index)
		destPath := destDir + candidateName
		_, err := svc.WriteFileBytesConditional(ctx, destPath, content, desktop.SourceUser, func(state desktop.FileWriteState) error {
			if state.Exists {
				return errDesktopUploadTargetExists
			}
			return nil
		})
		if err == nil {
			return destPath, nil
		}
		if errors.Is(err, errDesktopUploadTargetExists) {
			continue
		}
		return "", err
	}
	return "", fmt.Errorf("could not find a free upload filename")
}

func handleDesktopUpload(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopOperation(s, w, r, desktopScopeWrite, desktopWrite) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		precondition, err := desktopFilePrecondition(r)
		if err != nil {
			writeDesktopFileError(w, err)
			return
		}
		svc, hub, err := s.getDesktopService(r.Context())
		if err != nil {
			writeDesktopUnavailable(w, err)
			return
		}
		maxSize := int64(svc.Config().MaxFileSizeMB) * 1024 * 1024
		if maxSize <= 0 {
			maxSize = 50 * 1024 * 1024
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxSize+1024)
		if err := r.ParseMultipartForm(maxSize); err != nil {
			jsonError(w, "File too large or invalid form data", http.StatusBadRequest)
			return
		}
		defer r.MultipartForm.RemoveAll()
		file, header, err := r.FormFile("file")
		if err != nil {
			jsonError(w, "Missing file field", http.StatusBadRequest)
			return
		}
		defer file.Close()
		destDir := r.FormValue("path")
		content, readErr := io.ReadAll(file)
		if readErr != nil {
			jsonError(w, "Failed to read upload", http.StatusBadRequest)
			return
		}
		safeName := sanitizeUploadFilename(header.Filename)
		unique := r.FormValue("unique") == "1"
		destPath, err := writeDesktopUploadFile(desktopTargetContext(r.Context(), r, destDir), svc, destDir, safeName, content, unique, precondition)
		if err != nil {
			if strings.Contains(err.Error(), "could not find a free upload filename") {
				jsonError(w, err.Error(), http.StatusConflict)
				return
			}
			writeDesktopFileError(w, err)
			return
		}
		event := desktop.Event{Type: "desktop_changed", Payload: map[string]interface{}{"operation": "upload_file", "path": destPath}, CreatedAt: time.Now().UTC()}
		broadcastDesktopEvent(s, hub, event)
		w.Header().Set("Content-Type", "application/json")
		version := desktop.NoteVersion(content)
		w.Header().Set("ETag", version)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "path": destPath, "version": version})
	}
}

func handleDesktopDownload(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		svc, _, err := s.getDesktopService(r.Context())
		if err != nil {
			writeDesktopUnavailable(w, err)
			return
		}
		data, entry, err := svc.ReadFileBytes(r.Context(), r.URL.Query().Get("path"))
		if err != nil {
			writeDesktopServiceError(w, err)
			return
		}
		mimeType := entry.MIMEType
		if mimeType == "" {
			mimeType = desktop.MIMETypeForName(entry.Name)
		}
		if mimeType == "" {
			mimeType = "application/octet-stream"
		}
		contentDisposition := "attachment"
		if r.URL.Query().Get("inline") == "1" && isDesktopDownloadInlineMIME(mimeType) {
			contentDisposition = "inline"
		}
		w.Header().Set("Content-Type", mimeType)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Disposition", fmt.Sprintf(`%s; filename="%s"`, contentDisposition, sanitizeContentDisposition(entry.Name)))
		w.Header().Set("ETag", desktop.NoteVersion(data))
		http.ServeContent(w, r, entry.Name, entry.ModTime, bytes.NewReader(data))
	}
}

func isDesktopDownloadInlineMIME(mimeType string) bool {
	mimeType = strings.ToLower(strings.TrimSpace(mimeType))
	return strings.HasPrefix(mimeType, "audio/") || strings.HasPrefix(mimeType, "video/")
}

// sanitizeContentDisposition strips characters that could inject HTTP headers
// from a Content-Disposition filename parameter.
func sanitizeContentDisposition(name string) string {
	replacer := strings.NewReplacer(`"`, ``, "\r", ``, "\n", ``, `\`, ``)
	return replacer.Replace(name)
}
