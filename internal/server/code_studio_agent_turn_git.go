package server

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"aurago/internal/codehistory"
)

// Commands of the agent on SSH workspaces. Nobody knows beforehand which files a command
// changes, so the workspace is compared before and after it, on the server itself: Git
// names the files and has the content of most of them (code_studio_agent_turn_script.go).
// Files that Git ignores are not looked at.

const (
	codeStudioSnapshotGrown  = 400000 // of the workspace after the command
	codeStudioSnapshotCopies = 5000   // contents that Git does not have
	codeStudioSnapshotCopied = 128 << 20
	codeStudioSnapshotAfter  = 16 << 20 // contents after the command, only for the display
	codeStudioSnapshotOutput = 160 << 20
)

// Variables for the tests: they must not depend on the speed of the machine, and a limit
// has to be in reach.
var (
	codeStudioSnapshotTakeLimit    = 30 * time.Second
	codeStudioSnapshotCompareLimit = 90 * time.Second // the contents can come over a slow line

	codeStudioSnapshotFiles = 100000 // of the workspace; with more nothing is recorded
)

// exec runs a command of the agent in an SSH workspace and records what it changes.
func (t *codeStudioTurn) exec(ctx context.Context, b codeStudioBackend, argv []string, vcwd string, timeout time.Duration) (codeStudioExecResult, error) {
	r := t.recorder(b.Info().ID)
	r.noteCommand()
	remote, ok := b.(*codeStudioSSHBackend)
	if !ok || r.id == "" {
		return t.runCommand(ctx, r, b, argv, vcwd, timeout)
	}
	r.changing.Lock()
	defer r.changing.Unlock()
	if r.unwatched {
		return t.runCommand(ctx, r, b, argv, vcwd, timeout)
	}
	watch := watchCodeStudioChanges(r.ws)
	defer watch.stop()
	folder, err := remote.takeSnapshot(ctx)
	if err != nil {
		r.miss()
		// A folder with too many files must not hold up every command of the turn.
		r.unwatched = errors.Is(err, errCodeStudioSnapshotSize) || errors.Is(err, context.DeadlineExceeded)
		r.h.warnCodeStudioFiles("Code Studio cannot record what a command of the agent changes", "error", err)
		return t.runCommand(ctx, r, b, argv, vcwd, timeout)
	}
	result, runErr := t.runCommand(ctx, r, b, argv, vcwd, timeout)
	changes, err := remote.compareSnapshot(context.WithoutCancel(ctx), folder) // also after an abort
	if err != nil {
		r.miss()
		r.h.warnCodeStudioFiles("Code Studio could not record what a command of the agent changed", "error", err)
		return result, runErr
	}
	r.recordCommand(changes, watch)
	return result, runErr
}

// runCommand runs a command. If it was aborted or the connection was lost, it ends
// everything that the command has started: closing the connection to a program does not.
func (t *codeStudioTurn) runCommand(ctx context.Context, r *codeStudioTurnRecorder, b codeStudioBackend, argv []string, vcwd string, timeout time.Duration) (codeStudioExecResult, error) {
	processes, ok := b.(codeStudioProcessBackend)
	tag, err := newCodeStudioProcessTag(codeStudioProcessAgent)
	if !ok || err != nil {
		return b.Exec(ctx, argv, vcwd, nil, timeout)
	}
	result, err := b.Exec(ctx, append([]string{"env", codeStudioSessionEnv + "=" + tag.String()}, argv...), vcwd, nil, timeout)
	if err != nil || result.ExitCode < 0 {
		if left, failed := processes.EndManaged(context.WithoutCancel(ctx), tag.String()); failed != nil || left.Count > 0 {
			r.miss() // it may still change files
			t.h.warnCodeStudioFiles("Code Studio could not end a command of the agent", "left", left, "error", failed)
		}
	}
	return result, err
}

// recordCommand takes over the changes of a command, without those that somebody else
// announced meanwhile.
func (r *codeStudioTurnRecorder) recordCommand(changes *codeStudioSnapshotChanges, watch *codeStudioChangeWatch) {
	before, after := changes.before, changes.after
	if changes.odd > 0 {
		r.miss()
	}
	everything, foreign := watch.seen()
	if everything { // such as a branch that the user switched
		r.lose(max(before.beyond+len(before.files), after.beyond+len(after.files)))
		return
	}
	leave := func(name string) {
		for _, look := range []*codeStudioTurnLook{before, after} {
			delete(look.files, name)
			delete(look.unknown, name)
		}
	}
	var theirs []codehistory.NewVersion // path and content after the command
	for _, name := range codeStudioTurnPaths(before, after) {
		if !slices.ContainsFunc(foreign, func(changed string) bool { return codeStudioPathBelow(name, changed) }) {
			continue
		}
		if state := after.files[name]; state.isFile() {
			theirs = append(theirs, codehistory.NewVersion{Path: codeStudioWorkspaceRoot + "/" + name, Content: state.Content})
		}
		leave(name)
	}
	if len(theirs) > 0 {
		r.leaveToOthers(theirs)
	}
	moves := changes.moves()
	for to, from := range moves {
		if codeStudioUnreachable(from) {
			after.foreign[to] = true
			delete(moves, to)
		}
	}
	unreachable := 0
	for _, name := range codeStudioTurnPaths(before, after) {
		if codeStudioUnreachable(name) {
			leave(name)
			unreachable++
		}
	}
	r.lose(unreachable)
	var renamed [][2]string
	for to, from := range moves {
		if len(renamed) < codeStudioKeepFiles && before.files[from].isFile() && !before.files[to].Exists && !after.files[from].Exists {
			renamed = append(renamed, [2]string{from, to})
		}
	}
	r.record(before, after, moves, renamed)
}

// codeStudioUnreachable recognises names that no route of Code Studio can use, because
// sanitizeCodeStudioPath makes a slash of the backslash.
func codeStudioUnreachable(name string) bool { return strings.Contains(name, `\`) }

// leaveToOthers counts the files that somebody else saved while the command ran and that
// are not as they were saved: the command has changed them as well.
func (r *codeStudioTurnRecorder) leaveToOthers(files []codehistory.NewVersion) {
	r.h.queueCodeStudioChange(r.ws, false, func(ctx context.Context, store *codehistory.Store) error {
		var failed error
		for _, file := range files {
			saved, _, err := store.List(ctx, r.ws, file.Path, 1)
			failed = errors.Join(failed, err)
			if err != nil || len(saved) == 0 || file.Content == nil || saved[0].SHA != codehistory.SHA256(file.Content) {
				r.lose(1)
			}
		}
		return failed
	})
}

// codeStudioChangeWatch collects what others announce to have changed in a workspace.
type codeStudioChangeWatch struct {
	stop func()

	mu         sync.Mutex
	everything bool
	paths      []string
}

func watchCodeStudioChanges(ws string) *codeStudioChangeWatch {
	w := &codeStudioChangeWatch{}
	w.stop = registerCodeStudioWorkspaceChangeHook(func(changed string, paths []string) {
		if changed != ws {
			return
		}
		w.mu.Lock()
		defer w.mu.Unlock()
		w.everything = w.everything || len(paths) == 0
		for _, name := range paths {
			w.paths = append(w.paths, codeStudioRelativePath(name))
		}
	})
	return w
}

func (w *codeStudioChangeWatch) seen() (everything bool, paths []string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.everything, slices.Clone(w.paths)
}

// ---- snapshot ----

func (b *codeStudioSSHBackend) snapshotScript(ctx context.Context, limit time.Duration, script string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	out := newCodeStudioCappedBuffer(codeStudioSnapshotOutput)
	code, err := b.run(ctx, "exec "+codeStudioShellJoin(append([]string{"sh", "-c", script, "aurago-turn", b.root}, args...)), nil, out, io.Discard, nil)
	switch {
	case ctx.Err() != nil:
		return "", ctx.Err()
	case err != nil:
		return "", err
	case code == 4:
		return "", errCodeStudioSnapshotSize
	case code != 0:
		return "", fmt.Errorf("the snapshot ended with exit code %d", code)
	}
	return out.String(), nil
}

var errCodeStudioSnapshotSize = errors.New("the workspace has too many files")

// codeStudioAwkPattern writes a pattern for awk, which has no flags and knows only one kind
// of brackets. rank compares names in lower case where the pattern asks for it.
func codeStudioAwkPattern(pattern *regexp.Regexp) string {
	return strings.ReplaceAll(strings.TrimPrefix(pattern.String(), "(?i)"), "(?:", "(")
}

// takeSnapshot notes how the workspace is and returns the folder of the snapshot on the
// server. compareSnapshot must follow, because it removes the folder.
func (b *codeStudioSSHBackend) takeSnapshot(ctx context.Context) (string, error) {
	output, err := b.snapshotScript(ctx, codeStudioSnapshotTakeLimit, codeStudioSnapshotBegin, strconv.Itoa(codeStudioSnapshotFiles),
		strconv.FormatInt(codehistory.DefaultLimits().CheckpointFileBytes, 10), strconv.Itoa(codeStudioSnapshotCopies), strconv.Itoa(codeStudioSnapshotCopied),
		codeStudioAwkPattern(codeStudioMadeDir), codeStudioAwkPattern(codeStudioBinaryName))
	if err != nil {
		return "", err
	}
	_, folder, found := strings.Cut(output, "aurago-snapshot\n")
	if folder = strings.TrimSuffix(folder, "\n"); !found || !strings.HasPrefix(folder, "/") {
		return "", errors.New("the snapshot has no folder")
	}
	return folder, nil
}

func (b *codeStudioSSHBackend) compareSnapshot(ctx context.Context, folder string) (*codeStudioSnapshotChanges, error) {
	limits := codehistory.DefaultLimits()
	output, err := b.snapshotScript(ctx, codeStudioSnapshotCompareLimit, codeStudioSnapshotEnd, folder, strconv.Itoa(limits.CheckpointListed),
		strconv.FormatInt(limits.CheckpointFileBytes, 10), strconv.Itoa(limits.CheckpointFiles), strconv.FormatInt(limits.CheckpointBytes, 10),
		strconv.Itoa(codeStudioSnapshotAfter), codeStudioAwkPattern(codeStudioMadeDir), codeStudioAwkPattern(codeStudioBinaryName),
		strconv.Itoa(codeStudioSnapshotGrown))
	if err != nil {
		return nil, err
	}
	return parseCodeStudioSnapshot(output)
}

// codeStudioSnapshotChanges is what differs between the two looks at a workspace.
type codeStudioSnapshotChanges struct {
	before, after *codeStudioTurnLook
	odd           int                  // files with a line break in their name, which are left out
	inodes        [2]map[string]string // path to what stays the same when a file is moved
}

// parseCodeStudioSnapshot reads the output of codeStudioSnapshotEnd. Contents can be
// missing at the end; those files are then known without them.
func parseCodeStudioSnapshot(output string) (*codeStudioSnapshotChanges, error) {
	_, output, found := strings.Cut(output, "aurago-snapshot\n")
	source := strings.NewReader(output)
	in := bufio.NewReader(source)
	var gone, come int
	c := &codeStudioSnapshotChanges{before: newCodeStudioTurnLook(), after: newCodeStudioTurnLook(), inodes: [2]map[string]string{{}, {}}}
	if _, err := fmt.Fscanf(in, "%d %d %d\n", &gone, &come, &c.odd); !found || err != nil {
		return nil, errors.New("the comparison of the snapshot has no result")
	}
	sections := make([][]string, 6) // files before, files after, files from elsewhere, links before, links after, objects
	for i := range sections {
		for {
			line, err := in.ReadString('\n')
			if err != nil {
				return nil, errors.New("the comparison of the snapshot is not complete")
			}
			if line == "\n" {
				break
			}
			sections[i] = append(sections[i], strings.TrimSuffix(line, "\n"))
		}
	}
	for i, look := range []*codeStudioTurnLook{c.before, c.after} {
		for _, line := range sections[i] {
			name, state, inode, err := parseCodeStudioSnapshotFile(line)
			if err != nil {
				return nil, err
			}
			look.files[name], c.inodes[i][name] = state, inode
			c.after.rewritten[name] = i == 1 && c.inodes[0][name] != inode
		}
	}
	c.before.beyond, c.after.beyond = max(0, gone-len(sections[0])), max(0, come-len(sections[1]))
	// With a list that was cut, a file that is only in the other one was there or not.
	for name := range c.before.files {
		if _, ok := c.after.files[name]; !ok && c.after.beyond > 0 {
			c.after.unknown[name] = true
		}
	}
	for name := range c.after.files {
		if _, ok := c.before.files[name]; !ok && c.before.beyond > 0 {
			c.before.unknown[name] = true
		}
	}

	for _, name := range sections[2] {
		c.after.foreign[path.Clean(name)] = true
	}
	for i, look := range []*codeStudioTurnLook{c.before, c.after} {
		for pair := range slices.Chunk(sections[3+i], 2) {
			if len(pair) == 2 {
				look.fill(pair[0], []byte(pair[1]))
			}
		}
	}
	var objects, tarBefore, tarAfter int64
	if _, err := fmt.Fscanf(in, "%d %d %d\n", &objects, &tarBefore, &tarAfter); err != nil {
		return c, nil
	}
	rest, _ := io.ReadAll(in)
	part := func(size int64) string {
		end := max(0, min(int(size), len(rest)))
		text := string(rest[:end])
		rest = rest[end:]
		return text
	}
	blobs := bufio.NewReader(strings.NewReader(part(objects)))
	for _, name := range sections[5] {
		header, err := blobs.ReadString('\n')
		if err != nil {
			break
		}
		var hash, kind string
		var size int64
		if n, _ := fmt.Sscan(header, &hash, &kind, &size); n < 3 {
			continue // "<hash> missing"
		}
		content, err := io.ReadAll(io.LimitReader(blobs, size))
		if _, end := blobs.Discard(1); err != nil || end != nil {
			break
		}
		c.before.fill(name, content)
	}
	for name, content := range unpackCodeStudioFiles(part(tarBefore)) {
		c.before.fill("./"+name, content)
	}
	for name, content := range unpackCodeStudioFiles(part(tarAfter)) {
		c.after.fill("./"+name, content)
	}
	return c, nil
}

// fill adds the content of a file, unless it is not the one that the file had when it was
// looked at. The scripts start every name with "./".
func (l *codeStudioTurnLook) fill(name string, content []byte) {
	name = path.Clean(name)
	state, ok := l.files[name]
	if !ok || state.isFolder() || state.Size != int64(len(content)) {
		return
	}
	state.Content, state.SHA = content, codehistory.SHA256(content)
	l.files[name] = state
}

// parseCodeStudioSnapshotFile reads "<mode> <size> <inode>|<seconds> <modified> <changed>|./<path>".
func parseCodeStudioSnapshotFile(line string) (string, codeStudioFileState, string, error) {
	parts := strings.SplitN(line, "|", 3)
	fields := strings.Fields(parts[0])
	if len(parts) != 3 || len(fields) != 3 {
		return "", codeStudioFileState{}, "", errors.New("the comparison of the snapshot has an unreadable file")
	}
	mode, err := strconv.ParseUint(fields[0], 16, 32)
	size, sizeErr := strconv.ParseInt(fields[1], 10, 64)
	if err = errors.Join(err, sizeErr); err != nil {
		return "", codeStudioFileState{}, "", fmt.Errorf("the comparison of the snapshot has an unreadable file: %w", err)
	}
	state := codeStudioFileState{Exists: true, Mode: fs.FileMode(mode & 0o777), Size: size}
	times := strings.Fields(parts[1])
	if len(times) > 0 {
		seconds, _ := strconv.ParseInt(times[0], 10, 64)
		state.Modified = seconds * int64(time.Second) // as exact as SFTP
	}
	switch mode >> 12 {
	case 0x4:
		state.Type, state.Size, state.Modified = codehistory.TypeFolder, 0, 0
	case 0xa:
		state.Type, state.Mode, state.Modified = codehistory.TypeLink, 0, 0
	}
	modified := strings.Join(times[:min(len(times), 3)], " ")
	return path.Clean(parts[2]), state, fields[2] + " " + fields[1] + " " + modified, nil
}

// moves returns the old path of the files that were only moved: they are the same file on
// the disk, not touched since.
func (c *codeStudioSnapshotChanges) moves() map[string]string {
	left := map[string]string{}
	for name, inode := range c.inodes[0] {
		if state, ok := c.before.files[name]; ok && !state.isFolder() && (!c.after.files[name].Exists || c.inodes[1][name] != inode) {
			left[inode] = name
		}
	}
	moves := map[string]string{}
	for name, inode := range c.inodes[1] {
		state, ok := c.after.files[name]
		from, moved := left[inode]
		if !ok || !moved || state.isFolder() || c.inodes[0][name] == inode {
			continue
		}
		if was := c.before.files[from]; was.Type == state.Type && (was.SHA == "" || state.SHA == "" || was.SHA == state.SHA) {
			moves[name] = from
			delete(left, inode) // hard links have the same inode
		}
	}
	return moves
}
