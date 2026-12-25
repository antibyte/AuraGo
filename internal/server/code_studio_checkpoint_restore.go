package server

import (
	"context"
	"errors"
	"io/fs"
	pathpkg "path"
	"slices"
	"strings"
	"sync"
	"time"

	"aurago/internal/codehistory"
)

// Undoing an agent turn, second part: the changes. Contents come back before anything is
// deleted, every step looks at its file once more, and what could not be done is named.

type codeStudioUndoResult struct {
	conflicts []string // nothing was changed if there are any
	// kept has the contents of the conflicts that the undo replaced with force and that are in
	// the local history. notKept has everything that it took away, or would take away with
	// force, and that is not in there: when it is empty, all of it can be brought back.
	kept        []codeStudioKeptFile
	notKept     codeStudioNotKept
	restored    []string
	failed      []codeStudioUndoFailure
	keptFolders []string // created by the turn, but others have put something in
	state       codehistory.CheckpointState
}

type codeStudioUndoFailure struct {
	Path string `json:"path"`
	Code string `json:"code"`
}

const (
	codeStudioUndoWorkers     = 8
	codeStudioUndoNoteTimeout = 30 * time.Second
)

var errCodeStudioUndoChanged = errors.New("the file changed during the undo")

func (u *codeStudioUndo) run(ctx context.Context, paths []string, force bool) (codeStudioUndoResult, error) {
	result := codeStudioUndoResult{kept: []codeStudioKeptFile{}, notKept: newCodeStudioKept().NotKept, restored: []string{},
		failed: []codeStudioUndoFailure{}, keptFolders: []string{}, state: u.c.State}
	chosen, unknown := u.choose(paths)
	for _, path := range unknown {
		result.failed = append(result.failed, codeStudioUndoFailure{path, "checkpoint_file_not_found"})
	}
	restorable := slices.DeleteFunc(slices.Clone(chosen), func(path string) bool { return !u.rows[path].file.Restorable })
	if len(restorable) > 0 {
		touched := slices.Clone(restorable) // also files that cannot come back themselves, but have the content of others
		for _, path := range restorable {
			for _, holder := range u.sources(u.rows[path]) {
				if !slices.Contains(touched, holder) {
					touched = append(touched, holder)
				}
			}
		}
		if err := u.look(ctx, touched...); err != nil {
			return result, err
		}
		if err := u.open(ctx); err != nil {
			return result, err
		}
		conflicts, losses := u.conflicts(touched), []codeStudioUndoLoss{}
		if len(conflicts) > 0 {
			result.kept, losses = u.keep(ctx, conflicts)
		}
		losses = append(losses, u.unkept(ctx, restorable, conflicts)...)
		if len(conflicts) > 0 && !force {
			losses = u.goesBack(losses, func(origin *codeStudioUndoRow) bool { return slices.Contains(restorable, origin.file.Path) })
			result.conflicts, result.notKept = conflicts, codeStudioLost(losses)
			return result, nil
		}
		u.restore(ctx, restorable)
		if u.stopped.Load() {
			u.lookAgain(ctx, restorable)
		}
		result.notKept = codeStudioLost(u.gone(ctx, losses))
	}
	u.report(chosen, paths == nil, &result)
	u.finish(ctx, chosen, &result)
	return result, nil
}

// open prepares the backend for the checked save.
func (u *codeStudioUndo) open(ctx context.Context) error {
	if u.c.Workspace != codeStudioLocalWorkspaceID {
		b, err := u.h.codeStudioBackendByID(ctx, u.c.Workspace)
		u.files = b
		return err
	}
	svc, _, err := u.h.server.getDesktopService(ctx)
	if err != nil {
		return codeStudioUnavailableError{err}
	}
	u.files = codeStudioDesktopFiles{svc: svc}
	return nil
}

// restore changes the workspace. The order keeps a copy of every content at any moment:
// folders and files come back first, then what the turn created goes, and last come the
// files whose place was taken by something the turn created.
func (u *codeStudioUndo) restore(ctx context.Context, paths []string) {
	free, taken := []*codeStudioUndoRow{}, []*codeStudioUndoRow{}
	for _, path := range paths {
		if row := u.rows[path]; u.placeTaken(path) {
			taken = append(taken, row)
		} else {
			free = append(free, row)
		}
	}
	each := func(rows []*codeStudioUndoRow, wanted func(*codeStudioUndoRow) bool, step func(context.Context, *codeStudioUndoRow) error) {
		for _, row := range rows {
			if row.code == "" && !row.done && wanted(row) {
				u.step(ctx, row, step)
			}
		}
	}
	// Files do not depend on each other within one step. Side by side they take a fraction
	// of the time on a server that is far away.
	eachFile := func(rows []*codeStudioUndoRow, wanted func(*codeStudioUndoRow) bool, step func(context.Context, *codeStudioUndoRow) error) {
		var workers sync.WaitGroup
		queue := make(chan *codeStudioUndoRow)
		for range min(codeStudioUndoWorkers, len(rows)) {
			workers.Go(func() {
				for row := range queue {
					u.step(ctx, row, step)
				}
			})
		}
		each(rows, wanted, func(_ context.Context, row *codeStudioUndoRow) error { queue <- row; return nil })
		close(queue)
		workers.Wait()
	}
	folder := func(row *codeStudioUndoRow) bool { return row.before.isFolder() }
	file := func(row *codeStudioUndoRow) bool { return row.before.Exists && !row.before.isFolder() }
	each(free, folder, u.createFolder)
	each(free, func(row *codeStudioUndoRow) bool { return file(row) && len(u.sources(row)) > 0 }, u.restoreFile)
	eachFile(free, file, u.restoreFile)
	all := append(slices.Clone(free), taken...)
	eachFile(all, func(row *codeStudioUndoRow) bool { return !file(row) && row.after.Exists && !row.after.isFolder() }, u.removeFile)
	slices.SortFunc(all, func(a, b *codeStudioUndoRow) int { return strings.Compare(b.file.Path, a.file.Path) }) // from the inside out
	each(all, func(row *codeStudioUndoRow) bool { return !row.before.isFolder() && row.after.isFolder() }, u.removeFolder)
	each(taken, folder, u.createFolder)
	each(taken, func(row *codeStudioUndoRow) bool { return file(row) && len(u.sources(row)) > 0 }, u.restoreFile)
	eachFile(taken, file, u.restoreFile)
	each(all, func(row *codeStudioUndoRow) bool { return !row.before.Exists && !row.after.Exists }, u.removeFile) // the result is not known
	for _, row := range all {
		if row.aside != "" && !row.done { // nobody wanted it, because something has failed
			u.step(ctx, row, func(ctx context.Context, row *codeStudioUndoRow) error {
				return u.change(ctx, func(d codeStudioDisk) error { return d.Rename(row.aside, codeStudioRelativePath(row.file.Path)) })
			})
		}
		if row.mode != 0 && row.code == "" { // a folder without write permission can only get it now
			u.step(ctx, row, func(ctx context.Context, row *codeStudioUndoRow) error {
				return u.change(ctx, func(d codeStudioDisk) error { return d.Chmod(codeStudioRelativePath(row.file.Path), row.mode) })
			})
		}
	}
}

// lookAgain settles what became of the last steps before the connection was lost: they can
// have been done although the answer is missing. If the workspace does not answer now
// either, the files keep the code of the lost connection.
func (u *codeStudioUndo) lookAgain(ctx context.Context, paths []string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), codeStudioUndoNoteTimeout)
	defer cancel()
	for _, path := range paths {
		row := u.rows[path]
		if row.aside != "" && !row.done {
			_ = u.change(ctx, func(d codeStudioDisk) error { return d.Rename(row.aside, codeStudioRelativePath(path)) })
		}
	}
	unsure := slices.DeleteFunc(slices.Clone(paths), func(path string) bool {
		row := u.rows[path]
		return row.done || row.code == "" || row.mode != 0 // also the skipped ones: their file can have moved back
	})
	if len(unsure) == 0 || u.look(ctx, unsure...) != nil {
		return
	}
	for _, path := range unsure {
		row := u.rows[path]
		wanted := u.wantedMode(row, row.now.Mode)
		if row.failed == nil && row.now.same(row.before) && (wanted == 0 || wanted == row.now.Mode) {
			row.done, row.code = true, ""
		}
	}
}

// placeTaken reports whether the turn put a file where a folder was or the other way
// round, at the path or above it.
func (u *codeStudioUndo) placeTaken(path string) bool {
	for ; len(path) > len(codeStudioWorkspaceRoot); path = pathpkg.Dir(path) {
		if row := u.rows[path]; row != nil && row.before.Exists && row.after.Exists && row.before.isFolder() != row.after.isFolder() {
			return true
		}
	}
	return false
}

// step runs one step for a row. When the workspace is gone, the remaining steps are not
// even tried.
func (u *codeStudioUndo) step(ctx context.Context, row *codeStudioUndoRow, run func(context.Context, *codeStudioUndoRow) error) {
	if u.stopped.Load() {
		row.done, row.code = false, "skipped"
		return
	}
	row.tried = true
	err := run(ctx, row)
	if err == nil {
		return
	}
	ended := errors.Is(ctx.Err(), context.Canceled) // by a setting, see toTheEnd
	if ended {
		err = codeStudioEndedWork(ctx)
	}
	row.done, row.code = false, codeStudioUndoCode(err)
	if ended || codeStudioConnectionLost(err) || errors.Is(err, context.DeadlineExceeded) {
		u.stopped.Store(true)
	}
	u.h.warnCodeStudioFiles("Code Studio could not bring back a file of an agent turn", "code", row.code, "error", err)
}

// change runs one step on the files of the workspace.
func (u *codeStudioUndo) change(ctx context.Context, fn func(d codeStudioDisk) error) error {
	return u.h.withCodeStudioDisk(ctx, u.c.Workspace, true, fn)
}

// expect fails if the file is not what the undo has seen before.
func (u *codeStudioUndo) expect(d codeStudioDisk, row *codeStudioUndoRow) error {
	now, err := u.state(d, row)
	if err == nil && !now.same(row.now) {
		err = errCodeStudioUndoChanged
	}
	return err
}

// ---- steps ----

func (u *codeStudioUndo) createFolder(ctx context.Context, row *codeStudioUndoRow) error {
	if row.now.isFolder() {
		if mode := row.before.Mode; mode != 0 && mode|0o700 != mode && row.now.Mode == mode|0o700 {
			row.mode = mode // an undo that was interrupted has left it like this
		}
		row.done = true
		return nil
	}
	return u.change(ctx, func(d codeStudioDisk) error {
		path := codeStudioRelativePath(row.file.Path)
		if info, err := d.Lstat(path); err == nil && info.IsDir() {
			row.done = true
			return nil
		} else if err == nil {
			if err := u.expect(d, row); err != nil {
				return err
			}
			if u.holdsLastCopy(row) {
				return errCodeStudioLastCopy
			}
			if err := d.Remove(path); err != nil {
				return err
			}
		}
		mode := row.before.Mode
		if mode == 0 {
			mode = 0o755
		}
		if err := makeCodeStudioFolders(d, pathpkg.Dir(path)); err != nil {
			return err
		}
		if err := d.Mkdir(path, mode|0o700); err != nil {
			return err
		}
		if mode|0o700 != mode {
			row.mode = mode
		}
		row.done = true
		return nil
	})
}

// makeCodeStudioFolders creates the folders above a path that somebody else has removed.
func makeCodeStudioFolders(d codeStudioDisk, path string) error {
	if path == "." {
		return nil
	}
	if _, err := d.Lstat(path); !codeStudioNothingThere(err) {
		return err
	}
	if err := makeCodeStudioFolders(d, pathpkg.Dir(path)); err != nil {
		return err
	}
	err := d.Mkdir(path, 0o755)
	if info, failed := d.Lstat(path); err != nil && failed == nil && info.IsDir() {
		return nil // the undo of another file was faster
	}
	return err
}

func (u *codeStudioUndo) restoreFile(ctx context.Context, row *codeStudioUndoRow) error {
	path := row.file.Path
	if sources := u.sources(row); len(sources) > 0 && !row.now.same(row.before) {
		if err := u.moveBack(ctx, row, u.rows[sources[0]]); err != nil {
			return err
		}
	}
	switch {
	case row.now.same(row.before):
		row.done = true
		return u.setMode(ctx, row, row.now.Mode)
	case row.before.SHA == "":
		return codehistory.ErrBlobNotFound
	case u.holdsLastCopy(row):
		return errCodeStudioLastCopy
	}
	content, err := u.store.GetBlob(ctx, row.before.SHA)
	if err != nil {
		return err
	}
	replaced := row.now.isFile() && row.before.isFile() && row.now.SHA != "" && row.now.Size <= u.h.maxFileSizeBytes()
	if row.now.Exists && !replaced {
		err := u.change(ctx, func(d codeStudioDisk) error {
			if _, err := d.Lstat(codeStudioRelativePath(path)); codeStudioNothingThere(err) {
				return nil // a folder that this undo has removed
			}
			if err := u.expect(d, row); err != nil {
				return err
			}
			return d.Remove(codeStudioRelativePath(path))
		})
		if err != nil {
			return err
		}
	}
	if row.before.Type == codehistory.TypeLink {
		err := u.change(ctx, func(d codeStudioDisk) error {
			if err := makeCodeStudioFolders(d, pathpkg.Dir(codeStudioRelativePath(path))); err != nil {
				return err
			}
			return d.Symlink(string(content), codeStudioRelativePath(path))
		})
		row.done = err == nil
		return err
	}
	expected, mode := "", row.before.Mode
	if replaced {
		expected, mode = row.now.SHA, row.now.Mode
	}
	if err := u.h.saveCodeStudioFile(ctx, u.files, path, content, expected); err != nil {
		return err
	}
	row.done = true
	if !replaced && mode != 0 {
		return u.change(ctx, func(d codeStudioDisk) error { return d.Chmod(codeStudioRelativePath(path), mode) })
	}
	return u.setMode(ctx, row, mode)
}

// wantedMode takes back what the turn changed about the permissions, and only that. now is
// what the file has. 0 means that nobody knows.
func (u *codeStudioUndo) wantedMode(row *codeStudioUndoRow, now fs.FileMode) fs.FileMode {
	switch {
	case row.file.AfterKnown && !row.after.isFile(): // it was gone, so all of it comes from before
		return row.before.Mode
	case row.before.Mode == 0 || row.after.Mode == 0 || now == 0:
		return 0
	}
	changed := row.before.Mode ^ row.after.Mode
	return now&^changed | row.before.Mode&changed
}

func (u *codeStudioUndo) setMode(ctx context.Context, row *codeStudioUndoRow, now fs.FileMode) error {
	mode := u.wantedMode(row, now)
	if mode == 0 || mode == now {
		return nil
	}
	return u.change(ctx, func(d codeStudioDisk) error { return d.Chmod(codeStudioRelativePath(row.file.Path), mode) })
}

// sources returns the files that can only come back by moving: those that were too large
// to be kept, and names that only changed in upper and lower case.
func (u *codeStudioUndo) sources(row *codeStudioUndoRow) []string {
	if row.before.SHA == "" {
		return u.holders[row.file.Path]
	}
	return slices.DeleteFunc(slices.Clone(u.movedTo[row.file.Path]), func(to string) bool { return !u.otherCase(u.rows[to].file) })
}

// moveBack gives a moved file its old name.
func (u *codeStudioUndo) moveBack(ctx context.Context, row, source *codeStudioUndoRow) error {
	from, to, content := codeStudioRelativePath(source.file.Path), codeStudioRelativePath(row.file.Path), source.now
	if source.aside != "" {
		from, content = source.aside, source.after
	}
	if !content.Exists || row.before.SHA == "" && !content.same(source.after) {
		return codehistory.ErrBlobNotFound // the only copy is gone, or somebody has changed it
	}
	return u.change(ctx, func(d codeStudioDisk) error {
		if source.aside == "" {
			if err := u.expect(d, source); err != nil {
				return err
			}
		}
		if row.now.Exists {
			if err := u.expect(d, row); err != nil {
				return err
			}
			if u.holdsLastCopy(row) { // two files changed places
				if err := d.Rename(to, to+codeStudioUndoAside); err != nil {
					return err
				}
				row.aside = to + codeStudioUndoAside
			} else if err := d.Remove(to); err != nil {
				return err
			}
		}
		if err := makeCodeStudioFolders(d, pathpkg.Dir(to)); err != nil {
			return err
		}
		if err := d.Rename(from, to); err != nil {
			return err
		}
		if row.now = content; source.aside != "" {
			source.aside = ""
		} else {
			source.now, source.done, source.moved = codeStudioFileState{}, !source.before.Exists, true
		}
		return nil
	})
}

func (u *codeStudioUndo) removeFile(ctx context.Context, row *codeStudioUndoRow) error {
	if source := u.rows[row.file.From]; row.file.Kind == codehistory.FileMoved && (source == nil || !source.done) {
		// This may be the only copy, unless the store has one and the old place is still taken.
		if source == nil || source.before.SHA == "" || !u.placeTaken(source.file.Path) {
			return errors.New("the file it was moved from is not back")
		}
		if _, err := u.store.GetBlob(ctx, source.before.SHA); err != nil {
			return err
		}
	}
	gone := func() {
		row.now, row.done = codeStudioFileState{}, !row.before.Exists // otherwise a folder still has to come back
	}
	if !row.now.Exists {
		gone()
		return nil
	}
	err := u.change(ctx, func(d codeStudioDisk) error {
		if err := u.expect(d, row); err != nil {
			return err
		}
		return d.Remove(codeStudioRelativePath(row.file.Path))
	})
	if err == nil {
		gone()
	}
	return err
}

// removeFolder removes a folder that the turn created, unless others have put something in.
func (u *codeStudioUndo) removeFolder(ctx context.Context, row *codeStudioUndoRow) error {
	return u.change(ctx, func(d codeStudioDisk) error {
		path := codeStudioRelativePath(row.file.Path)
		info, err := d.Lstat(path)
		if codeStudioNothingThere(err) || err == nil && !info.IsDir() {
			row.done = !row.before.Exists
			return nil
		}
		if err != nil {
			return err
		}
		if err := d.Remove(path); err != nil {
			if entries, listed := d.ReadDir(path); listed != nil || len(entries) == 0 {
				return err
			}
			if row.before.Exists {
				return errCodeStudioFolderNotEmpty
			}
			return nil // stays; see report
		}
		row.now = codeStudioFileState{}
		row.done = !row.before.Exists // a file still has to come back otherwise
		return nil
	})
}

var (
	errCodeStudioFolderNotEmpty = errors.New("others have put files into the folder")
	errCodeStudioLastCopy       = errors.New("the file is the last copy of another one that could not be restored")
)

const codeStudioUndoAside = ".aurago-undo" // added to a name for a moment
