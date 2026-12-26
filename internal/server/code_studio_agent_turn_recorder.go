package server

import (
	"context"
	"errors"
	"slices"
	"sync"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/desktop"
)

// The recorder of an agent turn. It is told about every change right before and right after
// it, so it knows what the turn did and what somebody else did in between. It keeps that in
// memory and writes it to the checkpoint in the background: a slow disk delays the record,
// never the agent. What could not be recorded is counted and shown with the checkpoint.

const (
	codeStudioTurnSealTries = 5 // each of them may take codeStudioHistoryJobLimit
	codeStudioTurnRemote    = 20 * time.Second
)

// codeStudioTurnSealPause is the time after a failed try, more after each one. A variable
// for the tests.
var codeStudioTurnSealPause = 15 * time.Second

// codeStudioTurns holds the recorders of the checkpoints whose turn still runs or is being
// sealed, by checkpoint ID. An open checkpoint that is in use and not in here was abandoned.
var codeStudioTurns sync.Map

// codeStudioTurnRecorder notes what one turn does to the files of one workspace.
type codeStudioTurnRecorder struct {
	h  codeStudioHandlers
	ws string
	id string // of the checkpoint; without one only the local history is written
	// outer has the checkpoint of the turn when ws is another workspace. It can only count
	// what happens here.
	outer *codeStudioTurnRecorder

	changing  sync.Mutex // on SSH, where no lock keeps the changes of a turn apart
	unwatched bool       // the workspace is too large to be compared around a command

	mu       sync.Mutex
	files    map[string]*codeStudioTurnFile // by the path in the workspace
	safe     map[string]int                 // files that still have the content this path had before the turn
	dirty    []string                       // paths the store does not know yet, in order
	saving   bool                           // a job for them is on its way
	kept     codeStudioTurnBudget           // contents before the turn, counted like in the store
	read     codeStudioTurnBudget           // contents after changes of many files
	lost     int                            // changed files nobody can name
	blind    bool                           // changes are missing that cannot be counted
	commands bool                           // the turn ran a command that the store does not know of yet
	finished bool

	sealed chan struct{} // closed when the checkpoint is complete or given up
	result codehistory.Checkpoint
	failed error
}

type codeStudioTurnFile struct {
	before, after codeStudioFileState
	known         bool   // after is what the turn left behind
	from          string // where the turn moved the file from; its own path if only the permissions changed
	carried       bool   // after still is the content that from had before the turn
	rewritten     bool   // after is another content than before, whatever size and time say
	mixed         bool   // it can have work of somebody else, from between two changes of the turn or from elsewhere
	kept          bool   // before has its content, here or in the store
	stored        bool   // the store has before
	renew         bool   // the store may have a row from before a change that was taken back
	dirty         bool
}

func (f *codeStudioTurnFile) unchanged() bool {
	return f.known && !f.mixed && f.sameContent() && f.before.sameMode(f.after)
}

func (f *codeStudioTurnFile) sameContent() bool {
	return f.before.same(f.after) && (!f.rewritten || f.before.hashed(f.after))
}

// alike reports whether the file has another content now, but looks as it did before. The
// undo could not tell what it finds, so the store does not offer it (codehistory.Checkpoint).
func (f *codeStudioTurnFile) alike() bool {
	return f.known && f.before.same(f.after) && !f.sameContent()
}

type codeStudioTurnBudget struct {
	files int
	bytes int64
}

func (b codeStudioTurnBudget) fits(size int64) bool {
	limits := codehistory.DefaultLimits()
	return size <= limits.CheckpointFileBytes && b.files < limits.CheckpointFiles && b.bytes+size <= limits.CheckpointBytes
}

func (b *codeStudioTurnBudget) add(size int64) { b.files, b.bytes = b.files+1, b.bytes+size }

func newCodeStudioTurnRecorder(h codeStudioHandlers, ws, id string) *codeStudioTurnRecorder {
	return &codeStudioTurnRecorder{h: h, ws: ws, id: id, files: map[string]*codeStudioTurnFile{}, safe: map[string]int{},
		sealed: make(chan struct{})}
}

// begin looks at what a change is about to touch. The returned function looks again after
// the change and records the difference; written is the new content of the file if the
// caller knows it. A disk that is nil or fails leaves the state unknown.
func (r *codeStudioTurnRecorder) begin(d codeStudioDisk, m desktop.Mutation) func(d codeStudioDisk, written []byte) {
	before := r.look(d, m, nil, nil)
	return func(d codeStudioDisk, written []byte) {
		after := r.look(d, m, before, written)
		if written != nil {
			after.rewritten[m.Path] = true
		}
		moves := map[string]string{}
		for path := range after.files {
			if source, ok := codeStudioTurnMoved(m, path); ok {
				moves[path] = source
			}
		}
		var renamed [][2]string
		if m.Kind == desktop.MutationMove && !after.files[m.Path].Exists && after.files[m.NewPath].Exists {
			renamed = append(renamed, [2]string{m.Path, m.NewPath})
		}
		r.record(before, after, moves, renamed)
	}
}

// record notes the difference between two looks. moves has the old path of every file that
// may have moved, renamed the files and folders whose history moves along.
func (r *codeStudioTurnRecorder) record(before, after *codeStudioTurnLook, moves map[string]string, renamed [][2]string) {
	paths := codeStudioTurnPaths(before, after)
	for path, source := range moves {
		was, left, is := before.files[source], after.files[source], after.files[path]
		if !is.Exists || is.isFolder() || !was.Exists || left.Exists && left.same(was) && !after.rewritten[source] {
			delete(moves, path)
		} else {
			after.rewritten[path] = true
		}
	}
	r.recordHistory(paths, before, after, moves, renamed)
	if r.id == "" && r.outer == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	beyond := max(before.beyond, after.beyond)
	if r.finished || r.outer != nil {
		for _, path := range paths {
			if was, is, _, changed := codeStudioTurnChange(path, before, after); changed && !(is.isFolder() || !is.Exists && was.isFolder()) {
				beyond++
			}
		}
		if r.outer != nil {
			r.outer.lose(beyond)
		} else {
			r.loseLocked(beyond)
		}
		return
	}
	type origin struct {
		path  string // where the file was before the turn, empty if the turn created it
		whole bool   // it still has the content from then
	}
	origins := map[string]origin{} // of the moved files, found before any row changes
	for path, source := range moves {
		origins[path] = origin{source, true}
		if f := r.files[source]; f != nil && !f.unchanged() {
			if f.from != "" || !f.before.Exists { // moved for the second time
				source = f.from
			}
			origins[path] = origin{source, f.carried}
		}
	}
	for _, path := range paths {
		if _, moved := moves[path]; !moved { // first the old places: a file that is only moved refers to them
			r.noteLocked(path, before, after)
		}
	}
	for _, path := range paths {
		if _, moved := moves[path]; moved {
			r.noteLocked(path, before, after)
			if f, from := r.files[path], origins[path]; f != nil {
				r.releaseLocked(f)
				f.from, f.rewritten = from.path, from.path != path || !from.whole
			}
		}
	}
	for _, path := range paths { // files can have changed places, so all rows have to be there
		source, moved := moves[path]
		f, old := r.files[path], r.files[source]
		if !moved || f == nil {
			continue
		}
		if origins[path].whole {
			r.carryLocked(path)
		}
		if old != nil && old.mixed {
			f.mixed = true // it has the work of somebody else now
		}
	}
	r.loseLocked(beyond)
	r.saveLocked()
}

func (r *codeStudioTurnRecorder) noteLocked(path string, before, after *codeStudioTurnLook) {
	was, is, known, changed := codeStudioTurnChange(path, before, after)
	if !changed {
		return
	}
	f := r.files[path]
	carried := r.releaseLocked(f)
	if f != nil && !f.unchanged() {
		if f.known && !f.after.same(was) {
			f.mixed = true
		}
	} else { // the first change, or the first one after the turn had taken its changes back
		fresh := &codeStudioTurnFile{before: was, renew: f != nil}
		if f != nil {
			fresh.dirty = f.dirty
			if f.kept {
				r.kept.files, r.kept.bytes = r.kept.files-1, r.kept.bytes-f.before.Size
			}
		}
		if f = fresh; was.Content != nil && r.kept.fits(was.Size) {
			f.kept = true
			r.kept.add(was.Size)
		} else {
			f.before.Content = nil
		}
		r.files[path] = f
	}
	f.after, f.known, f.mixed = is, known, f.mixed || after.foreign[path]
	if !f.dirty {
		f.dirty, r.dirty = true, append(r.dirty, path)
	}
	if known && !is.Exists {
		f.from, f.rewritten = "", false
		return
	}
	permissions := known && is.same(was) && (is.hashed(was) || !after.rewritten[path]) // and nothing else
	if !permissions {
		f.rewritten = after.rewritten[path]
	}
	switch origin := r.files[f.from]; {
	case permissions && carried, origin != nil && known && is.isFile() && is.hashed(origin.before) && is.same(origin.before):
		r.carryLocked(path)
	case f.from == "" && known && is.isFile() && f.sameContent(): // a large file can get its permissions back
		f.from = path
		r.carryLocked(path)
	}
}

// releaseLocked takes back what carryLocked has noted and reports whether there was something.
func (r *codeStudioTurnRecorder) releaseLocked(f *codeStudioTurnFile) bool {
	if f == nil || !f.carried {
		return false
	}
	f.carried = false
	r.safe[f.from]--
	return true
}

// carryLocked notes that a file has the content that f.from had before the turn, so that
// this one need not be kept.
func (r *codeStudioTurnRecorder) carryLocked(path string) {
	f := r.files[path]
	if f.carried || !f.known || !f.after.Exists {
		return
	}
	if origin := r.files[f.from]; f.from != "" && origin != nil && f.after.same(origin.before) {
		f.carried = true
		r.safe[f.from]++
	}
}

// lose counts changes that this checkpoint cannot name, for example in another workspace.
func (r *codeStudioTurnRecorder) lose(files int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.loseLocked(files)
}

func (r *codeStudioTurnRecorder) loseLocked(files int) {
	if r.id == "" || files == 0 {
		return
	}
	if !r.finished {
		r.lost += files
		return
	}
	r.markLate(files)
}

// markLate notes changes after the end of the turn, such as those of a co-agent.
func (r *codeStudioTurnRecorder) markLate(files int) {
	r.h.queueCodeStudioChange(r.ws, false, func(ctx context.Context, store *codehistory.Store) error {
		if err := store.MarkTruncated(ctx, r.ws, r.id, files); !errors.Is(err, codehistory.ErrNotFound) {
			return err
		}
		return nil
	})
}

// miss notes that changes may be missing without anybody knowing how many.
func (r *codeStudioTurnRecorder) miss() {
	if r.outer != nil {
		r.outer.miss()
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.blind = true
	if r.finished && r.id != "" {
		r.markLate(0)
	}
}

// noteCommand notes that the turn runs a command.
func (r *codeStudioTurnRecorder) noteCommand() {
	if r.outer != nil {
		r.outer.noteCommand()
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.commands = true
	r.saveLocked()
}

// ---- writing to the store ----

// saveLocked lets the store catch up. A failure keeps the files for the next change or the
// end of the turn.
func (r *codeStudioTurnRecorder) saveLocked() {
	if r.id == "" || r.finished || r.saving || len(r.dirty) == 0 && !r.commands {
		return
	}
	r.saving = r.h.queueCodeStudioChange(r.ws, false, r.save) != nil
}

func (r *codeStudioTurnRecorder) save(ctx context.Context, store *codehistory.Store) error {
	r.mu.Lock()
	commands := r.commands
	r.commands = false
	r.mu.Unlock()
	if commands {
		if err := store.MarkCommands(ctx, r.ws, r.id); err != nil {
			r.mu.Lock()
			r.commands, r.saving = true, false
			r.mu.Unlock()
			return err
		}
	}
	type item struct {
		path string
		file *codeStudioTurnFile
		now  codeStudioTurnFile
		safe bool
		err  error
	}
	for {
		// Side by side, because every large content is synced by itself (codeStudioKeepWriters).
		var batch []*item
		r.mu.Lock()
		for _, path := range r.dirty[:min(len(r.dirty), codeStudioKeepWriters)] {
			f := r.files[path]
			f.dirty = false
			batch = append(batch, &item{path: path, file: f, now: *f, safe: r.safe[path] > 0})
		}
		r.dirty = r.dirty[len(batch):]
		if len(batch) == 0 {
			r.saving = false // under the same lock, so that the next change starts a new job
			r.mu.Unlock()
			return nil
		}
		r.mu.Unlock()
		var writers sync.WaitGroup
		for _, it := range batch {
			writers.Go(func() { it.err = r.saveFile(ctx, store, it.path, it.now, it.safe) })
		}
		writers.Wait()
		var failed error
		r.mu.Lock()
		for _, it := range batch {
			f := r.files[it.path]
			if it.err != nil {
				failed = errors.Join(failed, it.err)
				if !f.dirty {
					f.dirty, r.dirty = true, append(r.dirty, it.path)
				}
			} else if f == it.file {
				if f.stored, f.renew = !it.now.unchanged(), false; f.stored {
					f.before.Content = nil
				}
				if !f.dirty {
					f.after.Content = nil
				}
			}
		}
		r.saving = failed == nil
		r.mu.Unlock()
		if failed != nil {
			return failed
		}
	}
}

// saveFile brings the row of a file up to date. safe says that the content before the turn
// is still there, in a file that was only moved.
func (r *codeStudioTurnRecorder) saveFile(ctx context.Context, store *codehistory.Store, path string, f codeStudioTurnFile, safe bool) error {
	virtual, from := codeStudioWorkspaceRoot+"/"+path, ""
	if f.unchanged() || f.renew && !f.stored {
		if err := store.ForgetFile(ctx, r.ws, r.id, virtual); err != nil || f.unchanged() {
			return err
		}
	}
	if f.from != "" {
		from = codeStudioWorkspaceRoot + "/" + f.from
	}
	missing := func(s codeStudioFileState) bool { return s.Exists && !s.isFolder() && s.Content == nil }
	if !f.stored {
		err := store.RecordBefore(ctx, r.ws, r.id, codehistory.BeforeFile{Path: virtual, From: from, Existed: f.before.Exists, Type: f.before.Type,
			Mode: f.before.Mode, Content: f.before.Content, Omitted: missing(f.before), Size: f.before.Size, Carried: safe})
		if err != nil {
			return err
		}
	}
	if !f.known {
		return nil
	}
	return store.RecordAfter(ctx, r.ws, r.id, virtual, codehistory.AfterFile{Exists: f.after.Exists, Type: f.after.Type, Mode: f.after.Mode,
		Content: f.after.Content, Omitted: missing(f.after), SHA: f.after.SHA, Size: f.after.Size, Modified: f.after.Modified,
		From: from, Carried: f.carried, Mixed: f.mixed})
}

// finish ends the recording and seals the checkpoint. It waits a limited time for the
// store and reports whether the checkpoint is complete by then; the sealing goes on in any
// case. It can be called more than once.
func (r *codeStudioTurnRecorder) finish(ctx context.Context) (codehistory.Checkpoint, bool) {
	r.mu.Lock()
	first := !r.finished
	r.finished = true
	r.mu.Unlock()
	if r.id == "" {
		return codehistory.Checkpoint{}, false
	}
	if first {
		r.queueSeal(1)
	}
	timer := time.NewTimer(codeStudioHistoryReadWait)
	defer timer.Stop()
	select {
	case <-r.sealed:
		return r.result, r.failed == nil
	case <-timer.C:
	case <-ctx.Done():
	}
	return codehistory.Checkpoint{}, false
}

// queueSeal seals the checkpoint after everything that is still being recorded. One that
// cannot be sealed stays open and counts as interrupted, see settleCheckpoint.
func (r *codeStudioTurnRecorder) queueSeal(try int) {
	var c codehistory.Checkpoint
	job := r.h.queueCodeStudioChange(r.ws, false, func(ctx context.Context, store *codehistory.Store) (err error) {
		c, err = r.seal(ctx, store)
		return err
	})
	go func() {
		err := errCodeStudioHistoryClosing
		if job != nil {
			<-job.done
			if err = job.err; err != nil && try < codeStudioTurnSealTries && !errors.Is(err, codehistory.ErrNotFound) {
				time.Sleep(time.Duration(try) * codeStudioTurnSealPause)
				r.queueSeal(try + 1)
				return
			}
		}
		r.result, r.failed = c, err
		codeStudioTurns.CompareAndDelete(r.id, r)
		close(r.sealed)
	}()
}

func (r *codeStudioTurnRecorder) seal(ctx context.Context, store *codehistory.Store) (codehistory.Checkpoint, error) {
	if err := r.save(ctx, store); err != nil {
		return codehistory.Checkpoint{}, err
	}
	r.mu.Lock()
	lost, truncated := r.lost, r.lost > 0 || r.blind
	for path, f := range r.files { // such as a large file that the turn moved and then changed
		if f.before.Exists && !f.before.isFolder() && !f.kept && !f.unchanged() && (r.safe[path] == 0 || f.alike()) {
			truncated = true
		}
	}
	r.lost = 0
	r.mu.Unlock()
	if truncated {
		if err := store.MarkTruncated(ctx, r.ws, r.id, lost); err != nil {
			r.mu.Lock()
			r.lost += lost
			r.mu.Unlock()
			return codehistory.Checkpoint{}, err
		}
	}
	return store.Seal(ctx, r.ws, r.id, func(context.Context, string) (codehistory.AfterFile, error) {
		return codehistory.AfterFile{}, errors.New("the result of the change is not known")
	})
}

// ---- local history ----

// recordHistory writes what the agent changed to the history of the files, next to the
// saves of the user. The limits are those of a change by the user (code_studio_keep.go).
func (r *codeStudioTurnRecorder) recordHistory(paths []string, before, after *codeStudioTurnLook, moves map[string]string, renamed [][2]string) {
	var versions []codehistory.NewVersion
	var gone []string
	size := int64(0)
	add := func(path string, state codeStudioFileState, source codehistory.Source) {
		if !state.isFile() || state.Content == nil || codehistory.IsSensitivePath(path) || !codeStudioKeepable(state.Content) ||
			len(versions) >= codeStudioKeepFiles || size+state.Size > codeStudioKeepBytes {
			return
		}
		size += state.Size
		versions = append(versions, codehistory.NewVersion{Workspace: r.ws, Path: codeStudioWorkspaceRoot + "/" + path, Content: state.Content, Source: source})
	}
	left, moved := map[string]bool{}, map[string]bool{} // files whose history moves along
	for path, source := range moves {
		if !before.files[path].Exists && !after.files[source].Exists {
			left[source], moved[path] = true, true
		}
	}
	for _, path := range orderCodeStudioFiles(paths) {
		was, is, known, _ := codeStudioTurnChange(path, before, after)
		if !known || is.same(was) || left[path] {
			continue
		}
		add(path, was, codehistory.SourceBaseline)
		if !moved[path] {
			add(path, is, codehistory.SourceAgent)
		}
		if was.isFile() && !is.isFile() {
			gone = append(gone, codeStudioWorkspaceRoot+"/"+path)
		}
	}
	if len(versions) > 0 {
		if _, err := r.h.server.queueCodeStudioVersions(r.ws, 1+int(size>>20), func(ctx context.Context, store *codehistory.Store) error {
			if on, err := r.h.codeStudioHistoryEnabled(ctx); err != nil || !on {
				return err
			}
			var failed error
			for _, version := range versions {
				_, _, err := store.Record(ctx, version)
				failed = errors.Join(failed, err)
			}
			return failed
		}); err != nil {
			r.h.server.reportCodeStudioHistory(err)
		}
	}
	if len(renamed) == 0 && len(gone) == 0 {
		return
	}
	r.h.queueCodeStudioChange(r.ws, false, func(ctx context.Context, store *codehistory.Store) error {
		var failed error
		for _, path := range gone {
			failed = errors.Join(failed, store.MarkDeleted(ctx, r.ws, path))
		}
		for _, names := range renamed {
			failed = errors.Join(failed, store.RenamePath(ctx, r.ws, codeStudioWorkspaceRoot+"/"+names[0], codeStudioWorkspaceRoot+"/"+names[1]))
		}
		return failed
	})
}

func codeStudioTurnPaths(looks ...*codeStudioTurnLook) []string {
	var paths []string
	for _, look := range looks {
		for path := range look.files {
			paths = append(paths, path)
		}
		for path := range look.unknown {
			paths = append(paths, path)
		}
	}
	slices.Sort(paths)
	return slices.Compact(paths)
}
