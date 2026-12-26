package server

import (
	"context"
	"io/fs"
	pathpkg "path"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/codehistory"
)

// Undoing an agent turn, first part: what the files of a checkpoint are now, which of them
// belong together, and what stands against the undo.

const codeStudioUndoTimeout = 15 * time.Minute

// codeStudioUndo brings the files of a checkpoint back.
type codeStudioUndo struct {
	h       codeStudioHandlers
	c       codehistory.Checkpoint
	store   *codehistory.Store
	rows    map[string]*codeStudioUndoRow // by path in /workspace
	order   []string                      // of the rows; a folder comes before what is in it
	movedTo map[string][]string           // the new paths of a moved file
	holders map[string][]string           // the files that still have the content of another one

	files   codeStudioBackend // for the checked save
	stopped atomic.Bool       // the workspace is gone, nothing else can work
}

type codeStudioUndoRow struct {
	file     codehistory.CheckpointFile
	before   codeStudioFileState
	after    codeStudioFileState
	now      codeStudioFileState
	looked   bool
	failed   error    // the file could not be looked at
	blockers []string // entries of others in a folder that has to make room for a file

	done  bool
	tried bool        // a step of the undo has worked on the file
	code  string      // why the row could not be restored
	mode  fs.FileMode // that a folder gets at the end
	aside string      // where the undo has put the content of another file that was at the path
	moved bool        // the undo has moved the file away, because it is the old content of another one
}

func newCodeStudioUndo(h codeStudioHandlers, c codehistory.Checkpoint) *codeStudioUndo {
	u := &codeStudioUndo{h: h, c: c, rows: map[string]*codeStudioUndoRow{}, movedTo: map[string][]string{},
		holders: map[string][]string{}}
	for _, f := range c.Files {
		u.rows[f.Path] = &codeStudioUndoRow{file: f,
			before: codeStudioFileState{Exists: f.Existed, Type: f.TypeBefore, Mode: f.Mode, Size: f.SizeBefore, SHA: f.BeforeSHA},
			after:  codeStudioFileState{Exists: f.Exists, Type: f.TypeAfter, Mode: f.ModeAfter, Size: f.SizeAfter, SHA: f.AfterSHA, Modified: f.ModifiedAfter}}
		u.order = append(u.order, f.Path)
		if f.Kind == codehistory.FileMoved {
			u.movedTo[f.From] = append(u.movedTo[f.From], f.Path)
		}
		if f.Carried {
			u.holders[f.From] = append(u.holders[f.From], f.Path)
		}
	}
	for _, f := range c.Files {
		if source := u.rows[f.From]; f.Carried && source != nil {
			source.before.Modified = f.ModifiedAfter // moving a file back does not change it
		}
	}
	slices.Sort(u.order)
	return u
}

// partOfMove reports whether the row is only the old place of a moved file. Its new place
// stands for both.
func (u *codeStudioUndo) partOfMove(f codehistory.CheckpointFile) bool {
	return f.AfterKnown && !f.Exists && len(u.movedTo[f.Path]) > 0
}

// holdsLastCopy reports whether a file is the only one that still has what another file
// was before the turn. That one was too large to be kept and has to move back first.
func (u *codeStudioUndo) holdsLastCopy(row *codeStudioUndoRow) bool {
	origin := u.rows[row.file.From]
	return row.file.Carried && origin != nil && origin.before.isFile() && origin.before.SHA == "" && !origin.done && row.now.same(row.after)
}

// look looks at the files of the rows, all of them without paths. An error means that the
// workspace does not answer.
func (u *codeStudioUndo) look(ctx context.Context, paths ...string) error {
	if len(paths) == 0 {
		paths = u.order
	}
	return u.h.withCodeStudioDisk(ctx, u.c.Workspace, false, func(d codeStudioDisk) error {
		var workers sync.WaitGroup
		var mu sync.Mutex
		var broken error
		queue := make(chan *codeStudioUndoRow)
		for range min(codeStudioCheckpointLookers, len(paths)) {
			workers.Go(func() {
				for row := range queue {
					if err := u.lookAt(d, row); codeStudioConnectionLost(err) {
						mu.Lock()
						broken = err
						mu.Unlock()
					}
				}
			})
		}
		for _, path := range paths {
			mu.Lock()
			stop := broken != nil || ctx.Err() != nil
			mu.Unlock()
			if stop {
				break
			}
			queue <- u.rows[path]
		}
		close(queue)
		workers.Wait()
		if broken != nil {
			return broken
		}
		return ctx.Err()
	})
}

func (u *codeStudioUndo) lookAt(d codeStudioDisk, row *codeStudioUndoRow) error {
	row.now, row.failed = u.state(d, row)
	row.looked = true
	if row.failed == nil && row.now.isFolder() && row.before.Exists && !row.before.isFolder() {
		row.blockers = u.othersIn(d, row.file.Path)
	}
	return row.failed
}

// state reads the file of a row. The content is only read if it can be the one before or
// after the turn, and only its hash stays.
func (u *codeStudioUndo) state(d codeStudioDisk, row *codeStudioUndoRow) (codeStudioFileState, error) {
	path := codeStudioRelativePath(row.file.Path)
	info, err := d.Lstat(path)
	if codeStudioNothingThere(err) || err == nil && u.otherCase(row.file) && !codeStudioDiskHas(d, path) {
		return codeStudioFileState{}, nil
	}
	if err != nil {
		return codeStudioFileState{}, err
	}
	limit := int64(-1)
	if info.Size() == row.before.Size || info.Size() == row.after.Size {
		limit = codehistory.DefaultLimits().CheckpointFileBytes
	}
	state, err := codeStudioStateOf(d, path, info, limit)
	state.Content = nil
	if err == errCodeStudioSpecialFile {
		return codeStudioFileState{Exists: true, Type: "special"}, nil
	}
	return state, err
}

// otherCase reports whether the turn only changed upper and lower case in the name.
func (u *codeStudioUndo) otherCase(f codehistory.CheckpointFile) bool {
	return f.From != "" && f.From != f.Path && strings.EqualFold(f.From, f.Path) ||
		slices.ContainsFunc(u.movedTo[f.Path], func(to string) bool { return strings.EqualFold(to, f.Path) })
}

// othersIn returns what is in a folder that the turn did not put there.
func (u *codeStudioUndo) othersIn(d codeStudioDisk, folder string) []string {
	var others []string
	var visit func(path string)
	visit = func(path string) {
		entries, err := d.ReadDir(codeStudioRelativePath(path))
		if err != nil {
			others = append(others, path)
			return
		}
		for _, entry := range entries {
			child := pathpkg.Join(path, entry.Name())
			if row := u.rows[child]; row == nil || !row.after.Exists {
				others = append(others, child)
			} else if entry.IsDir() {
				visit(child)
			}
		}
	}
	visit(folder)
	return others
}

// conflicts returns the paths where the workspace is not as the turn left it, so that
// undoing would take somebody else's work away.
func (u *codeStudioUndo) conflicts(paths []string) []string {
	var found []string
	for _, path := range paths {
		row := u.rows[path]
		if row == nil || !row.looked {
			continue
		}
		switch f := row.file; {
		case row.failed != nil:
			found = append(found, path)
		case row.now.same(row.before): // nothing to do, whoever did it
		case len(row.blockers) > 0:
			found = append(found, row.blockers...)
		case f.FolderOnly():
			if f.Existed && row.now.Exists { // something else took the place of a deleted folder
				found = append(found, path)
			}
		case !f.AfterKnown || f.Mixed || !row.now.same(row.after):
			found = append(found, path)
		}
	}
	return found
}

// choose returns the rows for the given paths, all that are not restored yet if paths is
// nil, and the paths that the checkpoint does not know. Rows that need each other come
// along: both ends of a move, the folders around a file, and what has to make room.
func (u *codeStudioUndo) choose(paths []string) (chosen, unknown []string) {
	picked := map[string]bool{}
	var pick func(path string)
	pick = func(path string) {
		row := u.rows[path]
		if row == nil || picked[path] {
			return
		}
		picked[path] = true
		if row.file.Kind == codehistory.FileMoved {
			pick(row.file.From)
		}
		if u.partOfMove(row.file) {
			for _, to := range u.movedTo[path] {
				pick(to)
			}
		}
		if row.before.isFile() && row.before.SHA == "" {
			for _, holder := range u.holders[path] {
				pick(holder)
			}
		}
		if origin := u.rows[row.file.From]; row.file.Carried && origin != nil && origin.before.SHA == "" {
			pick(row.file.From)
		}
		for dir := pathpkg.Dir(path); dir != codeStudioWorkspaceRoot && len(dir) > 1; dir = pathpkg.Dir(dir) {
			pick(dir)
		}
		if row.before.Exists && !row.before.isFolder() && row.after.isFolder() {
			for _, below := range u.order {
				if strings.HasPrefix(below, path+"/") {
					pick(below)
				}
			}
		}
	}
	for _, path := range paths {
		row := u.rows[path]
		if row == nil {
			unknown = append(unknown, path)
			continue
		}
		pick(path)
		if row.file.FolderOnly() { // a folder stands for everything in it
			for _, below := range u.order {
				if strings.HasPrefix(below, path+"/") {
					pick(below)
				}
			}
		}
	}
	for _, path := range u.order {
		if picked[path] || paths == nil && !u.rows[path].file.Restored {
			chosen = append(chosen, path)
		}
	}
	return chosen, unknown
}
