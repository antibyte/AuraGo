package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"aurago/internal/codehistory"
)

// Local history of files, stored by internal/codehistory: the hooks of the routes that
// change files, and the routes that show, restore and delete versions.

// ---- hooks ----

// keepCodeStudioFile stores what is on disk at a path that the caller is about to replace
// or delete. A file that already has versions is not read again: its last save is there,
// and over SSH the read would cost every save a round trip. Nothing here holds up the
// caller for longer than codeStudioHistoryKeepWait, and a store that hangs only once.
func (h codeStudioHandlers) keepCodeStudioFile(ctx context.Context, b codeStudioBackend, path string) {
	if h.server == nil || codehistory.IsSensitivePath(path) || h.server.codeStudioHistory.keepPause.active() {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, codeStudioHistoryKeepWait)
	defer cancel()
	ws := b.Info().ID
	// Neither an SFTP read nor a hanging disk ends with its context. A late result is
	// dropped, because it may already be the new content.
	found := make(chan []byte, 1)
	var reading atomic.Bool
	go func() {
		known, err := h.codeStudioFileKnown(ctx, ws, path)
		if err != nil {
			h.server.reportCodeStudioHistory(err)
		}
		if err != nil || known {
			found <- nil
			return
		}
		reading.Store(true)
		content, err := b.Read(ctx, path, codehistory.DefaultLimits().VersionBytes)
		if err != nil { // no such file, a folder, or too large for the history
			content = nil
		}
		found <- content
	}()
	select {
	case content := <-found:
		if content != nil {
			h.recordCodeStudioFile(ctx, ws, codehistory.NewVersion{Path: path, Content: content, Source: codehistory.SourceBaseline}, 0)
		}
	case <-ctx.Done():
		if !reading.Load() && errors.Is(ctx.Err(), context.DeadlineExceeded) {
			h.server.codeStudioHistory.keepPause.start()
		}
	}
}

// codeStudioFileKnown reports whether there is nothing to keep: the file has versions, or
// the history is switched off.
func (h codeStudioHandlers) codeStudioFileKnown(ctx context.Context, ws, path string) (bool, error) {
	if on, err := h.codeStudioHistoryEnabled(ctx); err != nil || !on {
		return true, err
	}
	store, err := h.server.codeStudioHistoryStore(ctx)
	if err != nil {
		return true, err
	}
	return store.HasVersions(ctx, ws, path)
}

// recordCodeStudioFile adds the content of a file to the history and waits up to the
// given time until it is there. A canceled request does not cancel the recording.
func (h codeStudioHandlers) recordCodeStudioFile(ctx context.Context, ws string, v codehistory.NewVersion, wait time.Duration) {
	if h.server == nil {
		return
	}
	v.Workspace = ws
	if limit := int(codehistory.DefaultLimits().VersionBytes); len(v.Content) > limit {
		v.Content = bytes.Clone(v.Content[:limit+1]) // too large to be kept: enough for the note about it
	}
	h.changeCodeStudioHistory(ctx, ws, true, wait, func(ctx context.Context, store *codehistory.Store) error {
		if on, err := h.codeStudioHistoryEnabled(ctx); err != nil || !on {
			return err
		}
		_, _, err := store.Record(ctx, v)
		return err
	})
}

// moveCodeStudioHistory follows a renamed file or folder.
func (h codeStudioHandlers) moveCodeStudioHistory(ctx context.Context, ws, from, to string) {
	h.changeCodeStudioHistory(ctx, ws, false, codeStudioHistorySaveWait, func(ctx context.Context, store *codehistory.Store) error {
		return store.RenamePath(ctx, ws, from, to)
	})
}

// endCodeStudioHistory notes that a file or folder was deleted. Its versions stay for the
// usual time, so that it can be brought back.
func (h codeStudioHandlers) endCodeStudioHistory(ctx context.Context, ws, path string) {
	h.changeCodeStudioHistory(ctx, ws, false, codeStudioHistorySaveWait, func(ctx context.Context, store *codehistory.Store) error {
		return store.MarkDeleted(ctx, ws, path)
	})
}

// purgeCodeStudioHistory deletes everything about a removed workspace.
func (h codeStudioHandlers) purgeCodeStudioHistory(ctx context.Context, ws string) {
	h.changeCodeStudioHistory(ctx, ws, false, codeStudioHistorySaveWait, func(ctx context.Context, store *codehistory.Store) error {
		return store.PurgeWorkspace(ctx, ws)
	})
}

func (h codeStudioHandlers) changeCodeStudioHistory(ctx context.Context, ws string, version bool, wait time.Duration,
	run func(ctx context.Context, store *codehistory.Store) error) {
	if h.server == nil {
		return
	}
	job, err := h.server.queueCodeStudioHistory(ws, version, run)
	if err != nil {
		h.server.reportCodeStudioHistory(err)
		return
	}
	pause := &h.server.codeStudioHistory.waitPause
	if wait > 0 && !pause.active() && !job.wait(ctx, wait) && ctx.Err() == nil {
		pause.start()
	}
}

// codeStudioHistoryEnabled reads the desktop setting. If it cannot be read, nothing is
// recorded: the user may have switched the history off.
func (h codeStudioHandlers) codeStudioHistoryEnabled(ctx context.Context) (bool, error) {
	if h.server == nil || h.server.Cfg == nil {
		return false, nil
	}
	svc, _, err := h.server.getDesktopService(ctx)
	if err != nil {
		return false, err
	}
	return svc.CodeStudioHistoryEnabled(ctx)
}

// ---- routes ----

// handleHistory is GET /api/code-studio/history?path= (the versions of one file) and
// DELETE (the versions of ?path=, or of the whole workspace without it).
func (h codeStudioHandlers) handleHistory(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodDelete {
		if h.permit(w, r, http.MethodDelete, desktopScopeWrite, desktopWrite) {
			h.clearHistory(w, r)
		}
		return
	}
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		h.listHistory(w, r)
	}
}

func (h codeStudioHandlers) listHistory(w http.ResponseWriter, r *http.Request) {
	path, ok := codeStudioHistoryPath(w, r)
	if !ok {
		return
	}
	ws, store, ok := h.openHistory(w, r)
	if !ok {
		return
	}
	versions, skipped, err := store.List(r.Context(), ws, path, 0)
	if err != nil {
		h.writeHistoryError(w, r, err)
		return
	}
	enabled, err := h.codeStudioHistoryEnabled(r.Context())
	if err != nil {
		h.writeHistoryError(w, r, err)
		return
	}
	writeJSON(w, map[string]any{"status": "ok", "path": path, "enabled": enabled, "versions": versions, "skipped": skipped})
}

// clearHistory deletes versions. Agent checkpoints stay: they belong to the undo of a
// turn and have their own route.
func (h codeStudioHandlers) clearHistory(w http.ResponseWriter, r *http.Request) {
	path := ""
	if r.URL.Query().Has("path") { // an empty path is a mistake, not a wish to delete everything
		var ok bool
		if path, ok = codeStudioHistoryPath(w, r); !ok {
			return
		}
	}
	ws, err := h.previewWorkspaceID(r)
	if err != nil {
		h.writeHistoryError(w, r, err)
		return
	}
	deleted := 0
	// In line with the saves before it, so that none of them appears afterwards.
	job, err := h.server.queueCodeStudioHistory(ws, false, func(ctx context.Context, store *codehistory.Store) (err error) {
		deleted, err = store.ClearVersions(ctx, ws, path)
		return err
	})
	if err != nil {
		h.writeHistoryError(w, r, err)
		return
	}
	select {
	case <-job.done:
	case <-r.Context().Done():
		return
	}
	if job.err != nil {
		h.writeHistoryError(w, r, job.err)
		return
	}
	writeJSON(w, map[string]any{"status": "ok", "path": path, "deleted": deleted})
}

// handleHistoryVersion is GET /api/code-studio/history/{id}: the content of one version.
func (h codeStudioHandlers) handleHistoryVersion(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	ws, store, ok := h.openHistory(w, r)
	if !ok {
		return
	}
	version, content, err := store.Get(r.Context(), ws, r.PathValue("id"))
	if err != nil {
		h.writeHistoryError(w, r, err)
		return
	}
	writeJSON(w, struct {
		Status string `json:"status"`
		codehistory.Version
		Content string `json:"content"`
	}{"ok", version, string(content)})
}

// handleHistoryRestore is POST /api/code-studio/history/restore {id, expected_sha}: writes
// a version back to its file, unless the file is not what the caller has seen. An empty
// expected_sha says that the file does not exist.
func (h codeStudioHandlers) handleHistoryRestore(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		return
	}
	var body struct {
		ID          string `json:"id"`
		ExpectedSHA string `json:"expected_sha"`
	}
	if err := decodeJSONRequest(w, r, &body, h.server); err != nil {
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: jsonDecodeStatus(err), Code: "invalid_request", Message: "Invalid JSON"})
		return
	}
	ws, store, ok := h.openHistory(w, r)
	if !ok {
		return
	}
	version, content, err := store.Get(r.Context(), ws, body.ID)
	if err != nil {
		h.writeHistoryError(w, r, err)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		h.writeHistoryError(w, r, err)
		return
	}
	path := version.Path
	current, err := b.Read(r.Context(), path, h.maxFileSizeBytes())
	exists := err == nil
	if err != nil && !codeStudioFileMissing(err) {
		h.writeHistoryError(w, r, codeStudioHistoryFileError(err))
		return
	}
	sha := ""
	if exists {
		sha = codehistory.SHA256(current)
	}
	if !strings.EqualFold(strings.TrimSpace(body.ExpectedSHA), sha) {
		writeCodeStudioHistoryConflict(w, sha)
		return
	}
	if exists && sha != version.SHA {
		h.recordCodeStudioFile(r.Context(), ws, codehistory.NewVersion{Path: path, Content: current, Source: codehistory.SourceBaseline}, 0)
	}
	// A file that appears after the check is not overwritten.
	if err := b.Write(r.Context(), path, content, !exists); err != nil {
		if errors.Is(err, errCodeStudioExists) {
			writeCodeStudioHistoryConflict(w, "")
			return
		}
		h.writeHistoryError(w, r, codeStudioHistoryFileError(err))
		return
	}
	h.notifyWorkspaceChange(ws, path)
	h.recordCodeStudioFile(r.Context(), ws, codehistory.NewVersion{Path: path, Content: content, Source: codehistory.SourceRestore,
		Label: version.CreatedAt.Format(time.RFC3339)}, codeStudioHistorySaveWait)
	writeJSON(w, map[string]any{"status": "ok", "path": path, "sha": version.SHA, "size": version.Size})
}

// writeCodeStudioHistoryConflict answers with the hash of the file as it is now, so that
// the page can ask the user and try again. The hash is empty when it is not known.
func writeCodeStudioHistoryConflict(w http.ResponseWriter, currentSHA string) {
	writeCodeStudioCoded(w, http.StatusConflict, map[string]any{"error": "The file has changed in the meantime.",
		"code": "history_file_changed", "current_sha": currentSHA})
}

// writeCodeStudioCoded answers with fields that codeStudioRemoteError does not have.
func writeCodeStudioCoded(w http.ResponseWriter, status int, payload map[string]any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

// codeStudioHistoryFileError gives a failure of the workspace a code, unless it has one,
// such as a lost SSH connection.
func codeStudioHistoryFileError(err error) error {
	var coded *codeStudioRemoteError
	if errors.As(err, &coded) {
		return err
	}
	return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "history_file_failed", Message: "The file could not be read or written.", Err: err}
}

// codeStudioFileMissing recognises a missing file by its text: both backends report it
// as an ordinary failure of the command or of SFTP.
func codeStudioFileMissing(err error) bool {
	return err != nil && strings.Contains(strings.ToLower(err.Error()), "no such file or directory")
}

// codeStudioHistoryPath reads ?path=, which must name something below the workspace root.
func codeStudioHistoryPath(w http.ResponseWriter, r *http.Request) (string, bool) {
	raw := r.URL.Query().Get("path")
	path, err := sanitizeCodeStudioPath(raw)
	if err != nil || strings.TrimSpace(raw) == "" || path == codeStudioWorkspaceRoot {
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "invalid_path",
			Message: "This path is not a file in the workspace."})
		return "", false
	}
	return path, true
}

// openHistory returns the workspace of the request, checked like everywhere else but
// without starting the local container, and the store with all earlier changes in it.
func (h codeStudioHandlers) openHistory(w http.ResponseWriter, r *http.Request) (string, *codehistory.Store, bool) {
	ws, err := h.previewWorkspaceID(r)
	if err != nil {
		h.writeHistoryError(w, r, err)
		return "", nil, false
	}
	if job, err := h.server.queueCodeStudioHistory(ws, false, func(context.Context, *codehistory.Store) error { return nil }); err == nil {
		job.wait(r.Context(), codeStudioHistoryReadWait)
	}
	ctx, cancel := context.WithTimeout(r.Context(), codeStudioHistoryReadWait)
	defer cancel()
	store, err := h.server.codeStudioHistoryStore(ctx)
	if err != nil {
		h.writeHistoryError(w, r, err)
		return "", nil, false
	}
	return ws, store, true
}

// writeHistoryError answers {error, code}. Errors without a code may name hosts and
// folders, so their text only goes to the log.
func (h codeStudioHandlers) writeHistoryError(w http.ResponseWriter, r *http.Request, err error) {
	var coded *codeStudioRemoteError
	var unavailable codeStudioUnavailableError
	switch {
	case errors.As(err, &coded):
	case errors.Is(err, codehistory.ErrNotFound):
		coded = &codeStudioRemoteError{Status: http.StatusNotFound, Code: "history_not_found", Message: "This version no longer exists."}
	case errors.Is(err, codehistory.ErrBlobDamaged):
		coded = &codeStudioRemoteError{Status: http.StatusGone, Code: "history_content_lost", Message: "The content of this version is lost.", Err: err}
	case errors.As(err, &unavailable):
		coded = &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "workspace_unavailable", Message: "The workspace did not answer.", Err: err}
	default:
		coded = &codeStudioRemoteError{Status: http.StatusInternalServerError, Code: "history_failed", Message: "The local history could not finish this step.", Err: err}
	}
	if coded.Err != nil && r.Context().Err() == nil && h.server != nil && h.server.Logger != nil {
		h.server.Logger.Warn("code studio history request failed", "route", r.URL.Path, "code", coded.Code, "error", coded.Err)
	}
	writeCodeStudioRemoteError(w, coded)
}
