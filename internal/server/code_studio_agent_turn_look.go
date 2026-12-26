package server

import (
	"context"
	"io/fs"
	pathpkg "path"
	"slices"
	"strings"

	"aurago/internal/codehistory"
	"aurago/internal/desktop"
)

// What the recorder of an agent turn looks at before and after a change, and how it learns
// about the changes of the local workspace.

// codeStudioTurnWalk bounds the entries that are counted beyond the limit of a checkpoint.
const codeStudioTurnWalk = 50000

// codeStudioTurnLook is what was at the paths of a change at one moment.
type codeStudioTurnLook struct {
	files   map[string]codeStudioFileState // also paths with nothing there
	unknown map[string]bool                // paths that could not be looked at
	closed  map[string]bool                // folders whose content could not be listed
	beyond  int                            // files that are only counted
	// foreign has the files with a content from before the change that nobody has seen, for
	// example out of a folder that Git ignores. Deleting such a file could destroy it.
	foreign map[string]bool
	// rewritten has the files whose content is another one than before the change. For large
	// files, size and time do not always tell: those of an unpacked archive are often equal.
	rewritten map[string]bool
}

func newCodeStudioTurnLook() *codeStudioTurnLook {
	return &codeStudioTurnLook{files: map[string]codeStudioFileState{}, unknown: map[string]bool{}, closed: map[string]bool{},
		foreign: map[string]bool{}, rewritten: map[string]bool{}}
}

func (l *codeStudioTurnLook) add(path string, state codeStudioFileState, err error) {
	switch {
	case err == nil || state.Exists: // a file that cannot be read is known by its size
		l.files[path] = state
	case err != errCodeStudioSpecialFile:
		l.unknown[path] = true
	}
}

// misses reports whether the look says nothing about a path.
func (l *codeStudioTurnLook) misses(path string) bool {
	if l.unknown[path] {
		return true
	}
	if len(l.unknown)+len(l.closed) == 0 {
		return false
	}
	for dir := pathpkg.Dir(path); dir != "."; dir = pathpkg.Dir(dir) {
		if l.unknown[dir] || l.closed[dir] {
			return true
		}
	}
	return false
}

// codeStudioTurnChange compares a path in two looks.
func codeStudioTurnChange(path string, before, after *codeStudioTurnLook) (was, is codeStudioFileState, known, changed bool) {
	was, is, known = before.files[path], after.files[path], !after.misses(path)
	if before.misses(path) {
		// Something may be lost here. It must not be taken for what was there before.
		was = codeStudioFileState{Exists: true}
	}
	return was, is, known, !known || !is.same(was) || !is.sameMode(was) || after.rewritten[path] && !is.hashed(was)
}

// hashed reports whether same compares contents. If not, the files are too large and only
// their size and time are known.
func (s codeStudioFileState) hashed(other codeStudioFileState) bool {
	return !s.isFile() || !other.isFile() || s.SHA != "" && other.SHA != ""
}

// look looks at the paths of a change. For the second look, before is the first one and
// written the content that the change gave the file, if that is known.
func (r *codeStudioTurnRecorder) look(d codeStudioDisk, m desktop.Mutation, before *codeStudioTurnLook, written []byte) *codeStudioTurnLook {
	look := newCodeStudioTurnLook()
	whole, single, created := []string{}, []string{}, "" // created is the path whose parents the change can create
	switch m.Kind {
	case desktop.MutationMove:
		whole, created = []string{m.Path, m.NewPath}, m.NewPath
	case desktop.MutationCopy:
		whole, created = []string{m.NewPath}, m.NewPath
	case desktop.MutationDelete:
		whole = []string{m.Path}
	case desktop.MutationReplace:
		whole, created = []string{m.Path}, m.Path
	default:
		single, created = []string{m.Path}, m.Path
	}
	if d == nil {
		for _, path := range append(whole, single...) {
			look.unknown[path] = true
		}
		return look
	}
	limit := codehistory.DefaultLimits().CheckpointFileBytes
	for _, path := range single {
		if written != nil {
			limit = -1
		}
		state, err := lookAtCodeStudioFile(d, path, limit)
		if written != nil && err == nil && state.isFile() {
			state.Content, state.Size, state.SHA = written, int64(len(written)), codehistory.SHA256(written)
		}
		look.add(path, state, err)
	}
	for _, path := range whole {
		r.walk(d, m, path, look, before)
	}
	for dir := pathpkg.Dir(created); created != "" && dir != "."; dir = pathpkg.Dir(dir) {
		if before != nil {
			if was, looked := before.files[dir]; !looked || was.Exists {
				break
			}
		}
		info, err := d.Lstat(dir)
		if before == nil && err == nil {
			break
		}
		if err == nil {
			state, err := codeStudioStateOf(d, dir, info, -1)
			look.add(dir, state, err)
		} else if codeStudioNothingThere(err) {
			look.files[dir] = codeStudioFileState{}
		} else {
			break // the change itself will fail
		}
	}
	return look
}

// codeStudioDiskHas reports whether the folder of the path has an entry with exactly this
// name. Where upper and lower case are the same, Lstat finds a file by either name.
func codeStudioDiskHas(d codeStudioDisk, path string) bool {
	entries, err := d.ReadDir(pathpkg.Dir(path))
	return err == nil && slices.ContainsFunc(entries, func(entry fs.FileInfo) bool { return entry.Name() == pathpkg.Base(path) })
}

// walk looks at a file, or at a folder with everything in it. The limits go to the files
// that somebody wrote first, like those of a deletion by the user (orderCodeStudioFiles).
func (r *codeStudioTurnRecorder) walk(d codeStudioDisk, m desktop.Mutation, top string, look, before *codeStudioTurnLook) {
	info, err := d.Lstat(top)
	if codeStudioNothingThere(err) {
		look.files[top] = codeStudioFileState{}
		return
	}
	if err != nil {
		look.unknown[top] = true
		return
	}
	r.mu.Lock()
	budget := r.kept // what is worth reading depends on what can still be kept
	if before != nil {
		budget = r.read
	}
	started := budget
	r.mu.Unlock()
	found := map[string]fs.FileInfo{}
	var paths []string
	var visit func(path string, info fs.FileInfo)
	visit = func(path string, info fs.FileInfo) {
		if len(paths) == codeStudioTurnWalk {
			return
		}
		paths, found[path] = append(paths, path), info
		if !info.IsDir() {
			return
		}
		children, err := d.ReadDir(path)
		if err != nil {
			look.closed[path] = true
			look.beyond++ // whatever is in there
			return
		}
		slices.SortFunc(children, func(a, b fs.FileInfo) int { return strings.Compare(a.Name(), b.Name()) })
		for _, child := range children {
			if !strings.HasPrefix(child.Name(), ".aurago-") { // a file on its way to its name
				visit(pathpkg.Join(path, child.Name()), child)
			}
		}
	}
	visit(top, info)
	for _, path := range orderCodeStudioFiles(paths) {
		info := found[path]
		if len(look.files) >= codehistory.DefaultLimits().CheckpointListed {
			if !info.IsDir() {
				look.beyond++
			}
			continue
		}
		if state, known := codeStudioTurnOnlyMoved(m, path, info, before); known {
			look.files[path] = state
			continue
		}
		limit := int64(-1)
		mine, changed := r.changedTo(path)
		if info.Mode().IsRegular() && (changed && before == nil || budget.fits(info.Size())) {
			limit = codehistory.DefaultLimits().CheckpointFileBytes
		}
		state, err := codeStudioStateOf(d, path, info, limit)
		if changed && before == nil && state.same(mine) {
			state.Content = nil // the turn left it like this; it has been recorded
		} else if state.isFile() && state.Content != nil {
			budget.add(state.Size)
		}
		look.add(path, state, err)
	}
	if before != nil {
		r.mu.Lock()
		r.read.files, r.read.bytes = r.read.files+budget.files-started.files, r.read.bytes+budget.bytes-started.bytes
		r.mu.Unlock()
	}
}

// changedTo returns the state that the turn gave a file.
func (r *codeStudioTurnRecorder) changedTo(path string) (codeStudioFileState, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if f := r.files[path]; f != nil && f.known && !f.unchanged() {
		return f.after, true
	}
	return codeStudioFileState{}, false
}

// codeStudioTurnOnlyMoved returns the state of a file that need not be read again, because
// the change has only moved it.
func codeStudioTurnOnlyMoved(m desktop.Mutation, path string, info fs.FileInfo, before *codeStudioTurnLook) (codeStudioFileState, bool) {
	source, moved := codeStudioTurnMoved(m, path)
	if before == nil || !moved {
		return codeStudioFileState{}, false
	}
	state := before.files[source]
	if !state.isFile() || !info.Mode().IsRegular() || state.Size != info.Size() || state.Modified != info.ModTime().UnixNano() {
		return codeStudioFileState{}, false
	}
	state.Mode = info.Mode().Perm()
	return state, true
}

// codeStudioTurnMoved returns where a file below the target of a move comes from.
func codeStudioTurnMoved(m desktop.Mutation, path string) (string, bool) {
	if m.Kind != desktop.MutationMove || !codeStudioPathBelow(path, m.NewPath) {
		return "", false
	}
	return m.Path + strings.TrimPrefix(path, m.NewPath), true
}

// codeStudioPathBelow reports whether path is dir or something in it.
func codeStudioPathBelow(path, dir string) bool {
	return path == dir || strings.HasPrefix(path, dir+"/")
}

// codeStudioTurnObserver reports the changes that the agent makes through the desktop.
type codeStudioTurnObserver struct{ turn *codeStudioTurn }

func (o codeStudioTurnObserver) BeginMutation(_ context.Context, m desktop.Mutation) func() {
	r := o.turn.recorder(codeStudioLocalWorkspaceID)
	if m.Media { // music, photos and videos lie outside the folder that Code Studio shows
		return func() { o.turn.main.lose(1) }
	}
	d := codeStudioRootDisk{m.Root}
	done := r.begin(d, m)
	return func() { done(d, nil) }
}
