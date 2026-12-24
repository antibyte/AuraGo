package server

import (
	"context"
	"errors"
	"io/fs"
	"slices"
	"strings"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/desktop"
)

// Undoing an agent turn, third part: what is kept of the contents that it replaces, and
// what everybody is told about it.

// keep puts the contents that somebody else gave the files into the local history, before
// the undo can take them away: with the rules and the limits of a deletion by the user
// (code_studio_keep.go). It returns what is in there and what is not.
func (u *codeStudioUndo) keep(ctx context.Context, conflicts []string) ([]codeStudioKeptFile, codeStudioNotKept) {
	paths, contents := []string{}, map[string][]byte{}
	for _, path := range conflicts {
		if u.rows[path] != nil { // otherwise something in a folder that has to make room; the undo leaves it alone
			paths = append(paths, codeStudioRelativePath(path))
		}
	}
	removal := &codeStudioRemoval{h: u.h, b: u.files, paths: orderCodeStudioFiles(paths)}
	refusal := u.h.codeStudioHistoryRefusal(ctx)
	err := u.h.withCodeStudioDisk(ctx, u.c.Workspace, false, func(d codeStudioDisk) error {
		size, nothing := int64(0), map[string]bool{}
		for i, path := range removal.paths {
			limit, refusal := codehistory.DefaultLimits().VersionBytes, refusal
			if refusal == "" && (i >= codeStudioKeepRead || len(contents) == codeStudioKeepFiles || size >= codeStudioKeepBytes) {
				refusal = codeStudioLossLimit
			}
			if refusal != "" {
				limit = -1
			}
			state, err := lookAtCodeStudioFile(d, path, limit)
			switch {
			case err != nil:
				refusal = codeStudioLookReason(err)
			case !state.Exists || state.isFolder():
				nothing[path] = true
			case refusal == "":
				refusal = codeStudioStanding{state, path}.refusal(path)
			}
			if refusal != "" {
				removal.refuse(refusal, path)
			} else if !nothing[path] {
				size, contents[path] = size+state.Size, state.Content
			}
		}
		removal.paths = slices.DeleteFunc(removal.paths, func(path string) bool { return nothing[path] })
		return nil
	})
	if err != nil {
		u.h.reportNotKept(err)
	}
	removal.record(contents)
	answer := removal.answer(ctx, true)
	return answer.Kept, answer.NotKept
}

// report fills in what the page is told, in the entries of GET /checkpoints/{id}. A moved
// file is reported at its new path, a folder only if something about it went wrong.
func (u *codeStudioUndo) report(chosen []string, everything bool, result *codeStudioUndoResult) {
	for _, path := range chosen {
		row := u.rows[path]
		f, code, done := row.file, row.code, row.done
		if u.partOfMove(f) {
			continue
		}
		if source := u.rows[f.From]; f.Kind == codehistory.FileMoved && source != nil && !source.done {
			code, done = source.code, false
		}
		switch {
		case f.FolderOnly() && (done || code == "" && !everything):
		case f.FolderOnly() && code == "":
			result.keptFolders = append(result.keptFolders, path)
			row.done = true // there is nothing left to do about it
		case done:
			result.restored = append(result.restored, path)
		case !f.Restorable:
			result.failed = append(result.failed, codeStudioUndoFailure{path, "checkpoint_content_missing"})
		default:
			result.failed = append(result.failed, codeStudioUndoFailure{path, firstNonEmpty(code, "skipped")})
		}
	}
	for i, file := range result.kept {
		if row := u.rows[file.Path]; row.done && row.before.isFile() {
			result.kept[i].SHA = row.before.SHA
		} else if !row.done {
			result.kept[i].SHA = row.now.SHA // still there
		}
	}
}

// finish notes what is back, in the checkpoint and in the local history, and tells
// everybody who follows the workspace.
func (u *codeStudioUndo) finish(ctx context.Context, chosen []string, result *codeStudioUndoResult) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), codeStudioUndoNoteTimeout) // also after the time was up
	defer cancel()
	var done, changed []string
	for _, path := range chosen {
		row := u.rows[path]
		if row.done {
			done = append(done, path)
		}
		if (row.done || row.moved) && !row.file.FolderOnly() {
			changed = append(changed, path)
		}
	}
	if len(done) > 0 {
		if err := u.store.MarkRestored(ctx, u.c.Workspace, u.c.ID, done); err != nil {
			u.h.warnCodeStudioFiles("Code Studio could not note the undo of an agent turn", "error", err)
		}
	}
	if c, err := u.store.Checkpoint(ctx, u.c.Workspace, u.c.ID); err == nil {
		result.state = c.State
	}
	if len(changed) == 0 {
		return
	}
	u.h.notifyWorkspaceChange(u.c.Workspace, changed...)
	if u.c.Workspace == codeStudioLocalWorkspaceID {
		if _, hub, err := u.h.server.getDesktopService(ctx); err == nil { // file windows show the same folder
			broadcastDesktopEvent(u.h.server, hub, desktop.Event{Type: "desktop_changed", Payload: map[string]any{"operation": "undo_agent_turn",
				"path": codeStudioRelativePath(changed[0])}, CreatedAt: time.Now().UTC()})
		}
	}
	var job *codeStudioHistoryJob
	for part := range slices.Chunk(changed, 50) { // each job has a time limit
		job = u.h.queueCodeStudioChange(u.c.Workspace, false, func(ctx context.Context, store *codehistory.Store) error {
			return u.recordHistory(ctx, store, part)
		})
	}
	u.h.awaitCodeStudioHistory(ctx, job, codeStudioHistorySaveWait)
}

// recordHistory gives the files that are back a version, and lets the history of moved
// files move back.
func (u *codeStudioUndo) recordHistory(ctx context.Context, store *codehistory.Store, paths []string) error {
	on, failed := u.h.codeStudioHistoryEnabled(ctx)
	for _, path := range paths {
		switch row := u.rows[path]; {
		case row.file.Kind == codehistory.FileMoved:
			failed = errors.Join(failed, store.RenamePath(ctx, u.c.Workspace, path, row.file.From))
		case !row.before.isFile() || !row.done: // not done: only moved away
			failed = errors.Join(failed, store.MarkDeleted(ctx, u.c.Workspace, path))
		}
	}
	for _, path := range paths {
		row := u.rows[path]
		if !on || !row.done || !row.before.isFile() || row.before.SHA == "" {
			continue
		}
		content, err := store.GetBlob(ctx, row.before.SHA)
		if err == nil {
			_, _, err = store.Record(ctx, codehistory.NewVersion{Workspace: u.c.Workspace, Path: path, Content: content,
				Source: codehistory.SourceCheckpoint, Label: u.c.Label})
		}
		failed = errors.Join(failed, err)
	}
	return failed
}

// codeStudioUndoCode gives a failure the code that the page translates.
func codeStudioUndoCode(err error) string {
	var coded *codeStudioRemoteError
	var conflict *codeStudioFileConflict
	var unreadable codeStudioUnreadableError
	switch {
	case errors.As(err, &coded):
		return coded.Code
	case errors.Is(err, errCodeStudioUndoChanged), errors.As(err, &conflict), errors.As(err, &unreadable), errors.Is(err, errCodeStudioExists),
		errors.Is(err, errCodeStudioFileMoved), errors.Is(err, fs.ErrExist):
		return "file_changed"
	case errors.Is(err, codehistory.ErrBlobNotFound):
		return "checkpoint_content_missing"
	case errors.Is(err, codehistory.ErrBlobDamaged):
		return "checkpoint_content_lost"
	case errors.Is(err, errCodeStudioFolderNotEmpty):
		return "folder_not_empty"
	case errors.Is(err, errCodeStudioLastCopy):
		return "skipped"
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	case errors.Is(err, fs.ErrPermission), strings.Contains(err.Error(), "permission denied"):
		return "permission_denied"
	}
	return "write_failed"
}

// codeStudioConnectionLost recognises a workspace that does not answer any more.
func codeStudioConnectionLost(err error) bool {
	var coded *codeStudioRemoteError
	var unavailable codeStudioUnavailableError
	return errors.As(err, &unavailable) || errors.As(err, &coded) && strings.HasPrefix(coded.Code, "ssh_")
}
