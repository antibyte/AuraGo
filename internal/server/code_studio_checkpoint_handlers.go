package server

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"aurago/internal/codehistory"
)

// The routes of agent checkpoints. internal/codehistory stores them, an agent turn fills
// them (code_studio_agent_turn.go), code_studio_checkpoint_restore.go undoes a turn.

const (
	codeStudioCheckpointShown   = 1 << 20 // bytes of a content that GET ?path= returns
	codeStudioCheckpointCompare = 20 * time.Second
	codeStudioCheckpointLookers = 16 // files that are looked at side by side
)

// handleCheckpoints is POST /api/code-studio/checkpoints (opens a checkpoint for one agent
// turn) and GET ?path=&limit= (the checkpoints of the workspace, newest first).
func (h codeStudioHandlers) handleCheckpoints(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
			h.listCheckpoints(w, r)
		}
		return
	}
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		h.createCheckpoint(w, r)
	}
}

func (h codeStudioHandlers) createCheckpoint(w http.ResponseWriter, r *http.Request) {
	ws, err := h.previewWorkspaceID(r)
	if err != nil {
		h.writeCheckpointError(w, r, err)
		return
	}
	// The page sends the request of the user only when it has the checkpoint.
	ctx, cancel := context.WithTimeout(r.Context(), codeStudioTurnClaimWait)
	defer cancel()
	store, err := h.server.codeStudioHistoryStore(ctx)
	if err != nil {
		h.writeCheckpointError(w, r, err)
		return
	}
	c, err := store.CreateCheckpoint(ctx, ws, codehistory.NewCheckpoint{})
	if err != nil {
		h.writeCheckpointError(w, r, err)
		return
	}
	writeCodeStudioCoded(w, http.StatusCreated, map[string]any{"status": "ok", "id": c.ID, "state": c.State, "created_at": c.CreatedAt})
}

func (h codeStudioHandlers) listCheckpoints(w http.ResponseWriter, r *http.Request) {
	path, limit := "", 0
	if r.URL.Query().Get("path") != "" {
		var ok bool
		if path, ok = codeStudioHistoryPath(w, r); !ok {
			return
		}
	}
	if raw := r.URL.Query().Get("limit"); raw != "" {
		var err error
		if limit, err = strconv.Atoi(raw); err != nil || limit < 1 {
			writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "invalid_request", Message: "The limit must be a positive number."})
			return
		}
	}
	ws, store, ok := h.openHistory(w, r)
	if !ok {
		return
	}
	checkpoints, err := store.Checkpoints(r.Context(), ws, path, limit)
	if err != nil {
		h.writeCheckpointError(w, r, err)
		return
	}
	list := make([]map[string]any, 0, len(checkpoints))
	for _, c := range checkpoints {
		if c, err = h.settleCheckpoint(r.Context(), store, c); err != nil {
			h.writeCheckpointError(w, r, err)
			return
		}
		list = append(list, codeStudioCheckpointSummary(c))
	}
	writeJSON(w, map[string]any{"status": "ok", "path": path, "checkpoints": list})
}

// settleCheckpoint seals a checkpoint that is in use although its turn does not run: the
// store could not finish it. The state after the turn is then not known for every file.
func (h codeStudioHandlers) settleCheckpoint(ctx context.Context, store *codehistory.Store, c codehistory.Checkpoint) (codehistory.Checkpoint, error) {
	if c.State != codehistory.CheckpointOpen || !c.Claimed {
		return c, nil
	}
	if _, running := codeStudioTurns.Load(c.ID); running {
		return c, nil
	}
	// It can have been sealed between the two looks; Seal then returns it as it is.
	return store.Seal(ctx, c.Workspace, c.ID, nil)
}

// codeStudioCheckpointSummary is a checkpoint without its files, as in the list, in the
// event at the end of a turn and at the top of GET /checkpoints/{id}.
func codeStudioCheckpointSummary(c codehistory.Checkpoint) map[string]any {
	conversation, own := strings.CutPrefix(c.Turn, codeStudioSessionPrefix+c.Workspace+":")
	if !own {
		conversation = "" // no turn has used it yet
	}
	summary := map[string]any{"id": c.ID, "state": c.State, "conversation_id": conversation, "label": c.Label, "created_at": c.CreatedAt,
		"commands": c.Commands, "truncated": c.Truncated, "interrupted": c.Interrupted, "unlisted": c.Unlisted, "file_count": c.FileCount}
	if !c.SealedAt.IsZero() {
		summary["sealed_at"] = c.SealedAt
	}
	return summary
}

// handleCheckpoint is GET /api/code-studio/checkpoints/{id}[?path=] and DELETE (keep the
// changes).
func (h codeStudioHandlers) handleCheckpoint(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodDelete {
		if h.permit(w, r, http.MethodDelete, desktopScopeWrite, desktopWrite) {
			h.deleteCheckpoint(w, r)
		}
		return
	}
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		h.showCheckpoint(w, r)
	}
}

// openCheckpoint returns the checkpoint of the request.
func (h codeStudioHandlers) openCheckpoint(w http.ResponseWriter, r *http.Request) (codehistory.Checkpoint, *codehistory.Store, bool) {
	ws, store, ok := h.openHistory(w, r)
	if !ok {
		return codehistory.Checkpoint{}, nil, false
	}
	c, err := store.Checkpoint(r.Context(), ws, r.PathValue("id"))
	if err == nil {
		c, err = h.settleCheckpoint(r.Context(), store, c)
	}
	if err != nil {
		h.writeCheckpointError(w, r, err)
		return codehistory.Checkpoint{}, nil, false
	}
	return c, store, true
}

func (h codeStudioHandlers) deleteCheckpoint(w http.ResponseWriter, r *http.Request) {
	c, store, ok := h.openCheckpoint(w, r)
	if !ok {
		return
	}
	if c.State == codehistory.CheckpointOpen && c.Claimed {
		h.writeCheckpointError(w, r, errCodeStudioCheckpointRunning)
		return
	}
	if err := store.DeleteCheckpoint(r.Context(), c.Workspace, c.ID); err != nil {
		h.writeCheckpointError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// codeStudioCheckpointEntry is a changed file. A moved file has one entry at its new path.
type codeStudioCheckpointEntry struct {
	Path       string               `json:"path"`
	Kind       codehistory.FileKind `json:"kind"`
	From       string               `json:"from,omitempty"`
	Restorable bool                 `json:"restorable"`
	Restored   bool                 `json:"restored"`
	Sensitive  bool                 `json:"sensitive"`
	Binary     bool                 `json:"binary"`
	SizeBefore int64                `json:"size_before"`
	SizeAfter  int64                `json:"size_after"`
	// Added and Deleted count changed lines; null where the contents cannot be compared.
	Added   *int `json:"added"`
	Deleted *int `json:"deleted"`
	// Stale says that the file is not as the turn left it, or that somebody else changed it
	// during the turn (Mixed). An undo would take that change away.
	Stale bool `json:"stale"`
	Mixed bool `json:"mixed"`
}

type codeStudioCheckpointFolder struct {
	Path string               `json:"path"`
	Kind codehistory.FileKind `json:"kind"`
}

func (h codeStudioHandlers) showCheckpoint(w http.ResponseWriter, r *http.Request) {
	c, store, ok := h.openCheckpoint(w, r)
	if !ok {
		return
	}
	if r.URL.Query().Has("path") {
		h.showCheckpointFile(w, r, store, c)
		return
	}
	undo := newCodeStudioUndo(h, c)
	compared := true
	if c.State != codehistory.CheckpointOpen {
		ctx, cancel := context.WithTimeout(r.Context(), codeStudioCheckpointCompare)
		defer cancel()
		if err := undo.look(ctx); err != nil {
			compared = false // the workspace does not answer; the list is still worth showing
		}
	}
	files, folders := []codeStudioCheckpointEntry{}, []codeStudioCheckpointFolder{}
	for _, f := range c.Files {
		folders = append(folders, codeStudioCheckpointFolders(f)...)
		if f.FolderOnly() || undo.partOfMove(f) {
			continue
		}
		entry := codeStudioCheckpointEntry{Path: f.Path, Kind: f.Kind, Restorable: f.Restorable, Restored: f.Restored, Sensitive: f.Sensitive,
			Binary: f.Binary, SizeBefore: f.SizeBefore, SizeAfter: f.SizeAfter, Added: f.Added, Deleted: f.Deleted, Mixed: f.Mixed}
		conflicts := undo.conflicts([]string{f.Path})
		if f.Kind == codehistory.FileMoved {
			source := undo.rows[f.From]
			entry.From, entry.SizeBefore = f.From, f.SizeAfter
			if source != nil {
				entry.SizeBefore, entry.Sensitive = source.file.SizeBefore, f.Sensitive || source.file.Sensitive
				entry.Restored = f.Restored && source.file.Restored
				conflicts = undo.conflicts([]string{f.Path, f.From})
			}
		}
		entry.Stale = compared && c.State != codehistory.CheckpointOpen && !entry.Restored && len(conflicts) > 0
		files = append(files, entry)
	}
	answer := codeStudioCheckpointSummary(c)
	answer["status"], answer["files"], answer["folders"], answer["compared"] = "ok", files, folders, compared
	writeJSON(w, answer)
}

// codeStudioCheckpointFolders returns the folders that the turn created or deleted at a
// path, also where a file took the place of a folder.
func codeStudioCheckpointFolders(f codehistory.CheckpointFile) []codeStudioCheckpointFolder {
	was, is := f.Existed && f.TypeBefore == codehistory.TypeFolder, f.Exists && f.TypeAfter == codehistory.TypeFolder
	switch {
	case !f.AfterKnown || was == is:
		return nil
	case was:
		return []codeStudioCheckpointFolder{{f.Path, codehistory.FileDeleted}}
	}
	return []codeStudioCheckpointFolder{{f.Path, codehistory.FileCreated}}
}

// showCheckpointFile answers with both contents of a file, as text. Secrets never leave
// the server; the answer only says that there are some.
func (h codeStudioHandlers) showCheckpointFile(w http.ResponseWriter, r *http.Request, store *codehistory.Store, c codehistory.Checkpoint) {
	path, ok := codeStudioHistoryPath(w, r)
	if !ok {
		return
	}
	undo := newCodeStudioUndo(h, c)
	row := undo.rows[path]
	if row == nil || row.file.FolderOnly() {
		h.writeCheckpointError(w, r, &codeStudioRemoteError{Status: http.StatusNotFound, Code: "checkpoint_file_not_found",
			Message: "This file is not part of the checkpoint."})
		return
	}
	f, old, from := row.file, row.file, ""
	if f.Kind == codehistory.FileMoved {
		from = f.From
		if source := undo.rows[from]; source != nil {
			old = source.file
		}
	}
	refuse := func(code, message string) {
		h.writeCheckpointError(w, r, &codeStudioRemoteError{Status: http.StatusConflict, Code: code, Message: message})
	}
	switch {
	case f.Sensitive || old.Sensitive || codehistory.IsSensitivePath(path):
		refuse("checkpoint_file_sensitive", "This file can contain secrets. Its content is not shown.")
		return
	case f.Binary || old.Binary:
		refuse("checkpoint_file_binary", "This file is not text.")
		return
	case old.SizeBefore > codeStudioCheckpointShown || f.SizeAfter > codeStudioCheckpointShown:
		refuse("checkpoint_file_too_large", "This file is too large to be shown.")
		return
	}
	before, after := []byte{}, []byte{}
	var err error
	if old.Existed && old.TypeBefore != codehistory.TypeFolder {
		if old.BeforeSHA == "" {
			refuse("checkpoint_content_missing", "The content of this file before the change was not kept.")
			return
		}
		if before, err = store.GetBlob(r.Context(), old.BeforeSHA); err != nil {
			h.writeCheckpointError(w, r, err)
			return
		}
	}
	if f.Exists && f.TypeAfter != codehistory.TypeFolder {
		if after, err = h.checkpointResult(r.Context(), store, c.Workspace, f); err != nil {
			h.writeCheckpointError(w, r, err)
			return
		}
	}
	if codehistory.HasPrivateKey(string(before)) || codehistory.HasPrivateKey(string(after)) {
		refuse("checkpoint_file_sensitive", "This file can contain secrets. Its content is not shown.")
		return
	}
	writeJSON(w, map[string]any{"status": "ok", "path": path, "from": from, "kind": f.Kind, "before": string(before), "after": string(after),
		"after_known": f.AfterKnown})
}

// checkpointResult returns the content that the turn left in a file: from the store, or
// from the workspace if it still has it.
func (h codeStudioHandlers) checkpointResult(ctx context.Context, store *codehistory.Store, ws string, f codehistory.CheckpointFile) ([]byte, error) {
	if f.AfterKept {
		return store.GetBlob(ctx, f.AfterSHA)
	}
	var found codeStudioFileState
	err := h.withCodeStudioDisk(ctx, ws, false, func(d codeStudioDisk) (err error) {
		found, err = lookAtCodeStudioFile(d, codeStudioRelativePath(f.Path), codeStudioCheckpointShown)
		return err
	})
	if err != nil {
		return nil, err
	}
	if f.AfterSHA == "" || found.SHA != f.AfterSHA {
		return nil, &codeStudioRemoteError{Status: http.StatusConflict, Code: "checkpoint_content_missing",
			Message: "The content of this file after the change was not kept."}
	}
	return found.Content, nil
}

// handleCheckpointRestore is POST /api/code-studio/checkpoints/{id}/restore {paths, force}:
// brings all or some files back to what they were before the turn.
func (h codeStudioHandlers) handleCheckpointRestore(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		return
	}
	var body struct {
		Paths *[]string `json:"paths"`
		Force bool      `json:"force"`
	}
	if err := decodeJSONRequest(w, r, &body, h.server); err != nil && !errors.Is(err, io.EOF) {
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: jsonDecodeStatus(err), Code: "invalid_request", Message: "Invalid JSON"})
		return
	}
	var paths []string
	if body.Paths != nil {
		paths = []string{}
		for _, raw := range *body.Paths {
			path, err := sanitizeCodeStudioPath(raw)
			if err != nil || strings.TrimSpace(raw) == "" || path == codeStudioWorkspaceRoot {
				writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "invalid_path",
					Message: "This path is not a file in the workspace."})
				return
			}
			paths = append(paths, path)
		}
	}
	// One undo after the other: two of them would take each other's files for foreign ones.
	ws, err := h.previewWorkspaceID(r)
	if err != nil {
		h.writeCheckpointError(w, r, err)
		return
	}
	unlock, err := lockCodeStudioUndo(r.Context(), ws)
	if err != nil {
		h.writeCheckpointError(w, r, err)
		return
	}
	defer unlock()
	c, store, ok := h.openCheckpoint(w, r)
	if !ok {
		return
	}
	if c.State == codehistory.CheckpointOpen {
		h.writeCheckpointError(w, r, errCodeStudioCheckpointRunning)
		return
	}
	if h.agentWorksIn(ws) {
		h.writeCheckpointError(w, r, errCodeStudioTurnRunning)
		return
	}
	// Goes on without the client: half an undo helps nobody.
	ctx, done, err := h.toTheEnd(r)
	if err != nil {
		h.writeCheckpointError(w, r, err)
		return
	}
	defer done()
	ctx, cancel := context.WithTimeout(ctx, codeStudioUndoTimeout)
	defer cancel()
	undo := newCodeStudioUndo(h, c)
	undo.store = store
	result, err := undo.run(ctx, paths, body.Force)
	if err != nil {
		h.writeCheckpointError(w, r, err)
		return
	}
	if len(result.conflicts) > 0 {
		writeCodeStudioCoded(w, http.StatusConflict, map[string]any{"error": "Files have changed since. Nothing was restored.",
			"code": "checkpoint_stale", "conflicts": result.conflicts, "not_kept": result.notKept})
		return
	}
	writeJSON(w, map[string]any{"status": "ok", "state": result.state, "restored": result.restored, "failed": result.failed,
		"kept_folders": result.keptFolders, "kept": result.kept, "not_kept": result.notKept})
}

var codeStudioUndoLocks sync.Map // workspace -> chan struct{} with one place

// lockCodeStudioUndo waits until nobody else brings files of the workspace back.
func lockCodeStudioUndo(ctx context.Context, ws string) (unlock func(), err error) {
	place, _ := codeStudioUndoLocks.LoadOrStore(ws, make(chan struct{}, 1))
	lock := place.(chan struct{})
	select {
	case lock <- struct{}{}:
		return func() { <-lock }, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// An undo and a turn of the agent never run in one workspace at the same time.
var (
	errCodeStudioTurnRunning = &codeStudioRemoteError{Status: http.StatusConflict, Code: "agent_working", Message: "The agent is working in this workspace. Files can be brought back when it is done."}
	errCodeStudioUndoRunning = &codeStudioRemoteError{Status: http.StatusConflict, Code: "restore_running", Message: "Files of this workspace are being brought back. Try again when that is done."}
)

var errCodeStudioCheckpointRunning = &codeStudioRemoteError{Status: http.StatusConflict, Code: "checkpoint_running", Message: "The agent still works on this request."}

// writeCheckpointError answers {error, code} and keeps the details in the log.
func (h codeStudioHandlers) writeCheckpointError(w http.ResponseWriter, r *http.Request, err error) {
	var coded *codeStudioRemoteError
	var unavailable codeStudioUnavailableError
	switch {
	case errors.As(err, &coded), errors.As(err, &unavailable):
	case errors.Is(err, codehistory.ErrNotFound):
		err = &codeStudioRemoteError{Status: http.StatusNotFound, Code: "checkpoint_not_found", Message: "This checkpoint does not exist."}
	case errors.Is(err, codehistory.ErrBlobDamaged), errors.Is(err, codehistory.ErrBlobNotFound):
		err = &codeStudioRemoteError{Status: http.StatusGone, Code: "checkpoint_content_lost", Message: "The content of this file is lost.", Err: err}
	default:
		err = &codeStudioRemoteError{Status: http.StatusInternalServerError, Code: "checkpoint_failed", Message: "The checkpoint could not be used.", Err: err}
	}
	h.writeHistoryError(w, r, err)
}
