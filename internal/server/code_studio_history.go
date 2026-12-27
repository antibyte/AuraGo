package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"aurago/internal/codehistory"
)

// Local history of files, stored by internal/codehistory: the hooks of the routes that
// change files, and the routes that show, restore and delete versions.

// ---- hooks ----

// keepCodeStudioFile stores what is on disk at a path that the caller is about to replace;
// code_studio_keep.go does it for contents that go without a new one. The file is read
// every time: a terminal, Git or an agent can have changed it since its last version. The
// read may take as long as any other of that workspace, and goes on without the client,
// because the change that follows may do so as well. Content that cannot be kept does not
// stop the change, but it is reported.
func (h codeStudioHandlers) keepCodeStudioFile(ctx context.Context, b codeStudioBackend, path string) {
	if h.server == nil || codehistory.IsSensitivePath(path) {
		return
	}
	ctx = context.WithoutCancel(ctx)
	if on, err := h.codeStudioHistoryEnabled(ctx); err == nil && !on { // the recording asks again after an error
		return
	}
	found, err := b.Look(ctx, path, codehistory.DefaultLimits().VersionBytes)
	switch {
	case err == nil:
		if found.isFile() && found.Content != nil { // the change refuses a folder or a link
			h.recordCodeStudioFile(ctx, b.Info().ID, found.version(path), 0)
		}
	case errors.Is(err, errCodeStudioSpecialFile) || errors.As(err, &codeStudioProbeRejection{}): // no content, or outside the workspace
	default:
		h.server.reportCodeStudioHistory(fmt.Errorf("the content of %s before a change is not kept: %w", path, err))
	}
}

// recordCodeStudioFile adds the content of a file to the history and waits up to the
// given time until it is there. A canceled request does not cancel the recording.
func (h codeStudioHandlers) recordCodeStudioFile(ctx context.Context, ws string, v codehistory.NewVersion, wait time.Duration) {
	h.awaitCodeStudioHistory(ctx, h.queueCodeStudioVersion(ws, v, nil), wait)
}

// secureCodeStudioFile is recordCodeStudioFile for content that the user may decide to
// overwrite next. It returns "" when the history promises to keep the content, otherwise
// the reason why it does not.
func (h codeStudioHandlers) secureCodeStudioFile(ctx context.Context, ws string, v codehistory.NewVersion) string {
	v.Keep = true
	refusal := ""
	job := h.queueCodeStudioVersion(ws, v, &refusal)
	if job == nil || !job.wait(ctx, codeStudioHistoryReadWait) || job.err != nil {
		return codeStudioLossUnavailable
	}
	return refusal
}

// queueCodeStudioVersion returns nil if the version is refused. refusal, if set, is valid
// when the job is done without an error: "" or why the content is not kept.
func (h codeStudioHandlers) queueCodeStudioVersion(ws string, v codehistory.NewVersion, refusal *string) *codeStudioHistoryJob {
	v.Workspace = ws
	if limit := int(codehistory.DefaultLimits().VersionBytes); len(v.Content) > limit {
		v.Content = bytes.Clone(v.Content[:limit+1]) // too large to be kept: enough for the note about it
	}
	return h.queueCodeStudioChange(ws, true, func(ctx context.Context, store *codehistory.Store) error {
		result := codeStudioLossOff
		on, err := h.codeStudioHistoryEnabled(ctx)
		if on && err == nil {
			var stored codehistory.Version
			var skip codehistory.Skip
			stored, skip, err = store.Record(ctx, v)
			if result = string(skip); skip == "" && !stored.Kept {
				result = codeStudioLossFull
			}
		}
		if refusal != nil {
			*refusal = result
		}
		return err
	})
}

// moveCodeStudioHistory follows a renamed file or folder.
func (h codeStudioHandlers) moveCodeStudioHistory(ctx context.Context, ws, from, to string) {
	h.changeCodeStudioHistory(ctx, ws, func(ctx context.Context, store *codehistory.Store) error {
		return store.RenamePath(ctx, ws, from, to)
	})
}

// endCodeStudioHistory notes that a file or folder was deleted. Its versions stay for the
// usual time, so that it can be brought back.
func (h codeStudioHandlers) endCodeStudioHistory(ctx context.Context, ws, path string) {
	h.changeCodeStudioHistory(ctx, ws, func(ctx context.Context, store *codehistory.Store) error {
		return store.MarkDeleted(ctx, ws, path)
	})
}

// purgeCodeStudioHistory deletes everything about a removed workspace.
func (h codeStudioHandlers) purgeCodeStudioHistory(ctx context.Context, ws string) {
	h.changeCodeStudioHistory(ctx, ws, func(ctx context.Context, store *codehistory.Store) error {
		return store.PurgeWorkspace(ctx, ws)
	})
}

func (h codeStudioHandlers) changeCodeStudioHistory(ctx context.Context, ws string, run func(ctx context.Context, store *codehistory.Store) error) {
	h.awaitCodeStudioHistory(ctx, h.queueCodeStudioChange(ws, false, run), codeStudioHistorySaveWait)
}

func (h codeStudioHandlers) queueCodeStudioChange(ws string, version bool, run func(ctx context.Context, store *codehistory.Store) error) *codeStudioHistoryJob {
	if h.server == nil {
		return nil
	}
	job, err := h.server.queueCodeStudioHistory(ws, version, run)
	if err != nil {
		h.server.reportCodeStudioHistory(err)
		return nil
	}
	return job
}

// awaitCodeStudioHistory waits for a change, unless an earlier one took too long.
func (h codeStudioHandlers) awaitCodeStudioHistory(ctx context.Context, job *codeStudioHistoryJob, wait time.Duration) {
	if job == nil || wait <= 0 {
		return
	}
	if pause := &h.server.codeStudioHistory.waitPause; !pause.active() && !job.wait(ctx, wait) && ctx.Err() == nil {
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
	if r.URL.Query().Has("recovery") {
		if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
			return
		}
		ws, store, ok := h.openHistory(w, r)
		if !ok {
			return
		}
		items, truncated, err := store.Recovery(r.Context(), ws, strings.TrimSpace(r.URL.Query().Get("recovery")))
		if err != nil {
			h.writeHistoryError(w, r, err)
			return
		}
		writeJSON(w, map[string]any{"status": "ok", "items": items, "truncated": truncated})
		return
	}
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
	if err := h.saveCodeStudioFile(r.Context(), b, path, content, body.ExpectedSHA); err != nil {
		if conflict := (*codeStudioFileConflict)(nil); errors.As(err, &conflict) {
			writeCodeStudioConflict(w, "history_file_changed", conflict)
			return
		}
		h.writeHistoryError(w, r, codeStudioHistoryFileError(err))
		return
	}
	if version.Mode != 0 && strings.TrimSpace(body.ExpectedSHA) == "" { // it was gone: a script that comes back can be run again
		if err := permitCodeStudioFile(r.Context(), b, codeStudioRelativePath(path), version.Mode); err != nil {
			h.server.reportCodeStudioHistory(fmt.Errorf("permissions of a file that is back: %w", err))
		}
	}
	h.notifyWorkspaceChange(ws, path)
	h.recordCodeStudioFile(r.Context(), ws, codehistory.NewVersion{Path: path, Content: content, Source: codehistory.SourceRestore,
		Label: version.CreatedAt.Format(time.RFC3339)}, codeStudioHistorySaveWait)
	writeJSON(w, map[string]any{"status": "ok", "path": path, "sha": version.SHA, "size": version.Size})
}

// writeCodeStudioCoded answers with fields that codeStudioRemoteError does not have.
func writeCodeStudioCoded(w http.ResponseWriter, status int, payload map[string]any) {
	if status >= http.StatusBadRequest {
		code, _ := payload["code"].(string)
		if why := codeStudioCause(w, &codeStudioRemoteError{Code: code}); why.Code != code {
			writeCodeStudioRemoteError(w, why)
			return
		}
	}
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
