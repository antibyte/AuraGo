package server

import (
	"archive/tar"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	pathpkg "path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/codehistory"
)

// Discarding, resolving and deleting remove contents that nobody else has. The functions
// here put them into the local history first and tell the page what can be brought back.

const (
	codeStudioKeepFiles = 200 // per request
	codeStudioKeepBytes = 8 << 20
	codeStudioKeepNamed = 20 // paths in not_kept

	// Up to twice as much is read, because a binary file or a private key is only known by
	// its content, and must not take the place of a file that can be kept.
	codeStudioKeepRead = 2 * codeStudioKeepFiles
	codeStudioKeepWire = 2 * codeStudioKeepBytes

	// codeStudioKeepWriters store files side by side: every large one is synced to the disk
	// by itself, and a disk syncs many files in hardly more time than one.
	codeStudioKeepWriters = 16

	codeStudioKeepNames   = 32 << 20        // for the names of all files that go
	codeStudioKeepTimeout = 2 * time.Minute // the contents can come over a slow line
)

// codeStudioKeepWait is how long a change waits for a slow history that gets on with the
// contents. What is not there by then still arrives, but does not count as kept. One that
// does not get on at all is left alone after codeStudioHistoryReadWait. A variable, so
// that the tests do not depend on the speed of the machine.
var codeStudioKeepWait = 30 * time.Second

// codeStudioKept is the part of an answer about removed contents. What is in Kept can be
// read back for the whole time of the history, whatever is saved, deleted or cleaned up
// afterwards. Undo restores every version while its file still has the SHA-256 that the
// change left behind.
type codeStudioKept struct {
	Kept    []codeStudioKeptFile
	NotKept codeStudioNotKept
}

type codeStudioKeptFile struct {
	Path string `json:"path"`
	ID   string `json:"id"`  // of the version with the old content
	SHA  string `json:"sha"` // of the file after the change, "" when it is gone
}

type codeStudioNotKept struct {
	Count   int               `json:"count"`
	Paths   []string          `json:"paths"`
	Reasons map[string]string `json:"reasons"` // one of codeStudioLoss... for every path
}

func newCodeStudioKept() codeStudioKept {
	return codeStudioKept{Kept: []codeStudioKeptFile{}, NotKept: codeStudioNotKept{Paths: []string{}, Reasons: map[string]string{}}}
}

func (k codeStudioKept) in(answer map[string]any) map[string]any {
	answer["kept"], answer["not_kept"] = k.Kept, k.NotKept
	return answer
}

// codeStudioRemoval is a change that removes contents. It is created before the change and
// asked for the answer after it.
type codeStudioRemoval struct {
	h       codeStudioHandlers
	b       codeStudioBackend
	paths   []string          // of everything that goes, relative to the root of b
	refused map[string]string // why a path is not in the history; codeStudioLossUnavailable without an entry

	job    *codeStudioHistoryJob // nil when there is nothing to store
	mu     sync.Mutex
	stored map[string]codehistory.Version // by path; can still grow during the change
}

func (r *codeStudioRemoval) refuse(reason string, paths ...string) {
	if r.refused == nil {
		r.refused = map[string]string{}
	}
	for _, path := range paths {
		r.refused[path] = reason
	}
}

// removeCodeStudioPath deletes a file or a folder of the workspace. The contents go into
// the history first. It tells everybody who follows the workspace.
func (h codeStudioHandlers) removeCodeStudioPath(ctx context.Context, b codeStudioBackend, path string) (codeStudioKept, error) {
	removal := h.keepCodeStudioPath(ctx, b, strings.TrimPrefix(path, codeStudioWorkspaceRoot+"/"))
	if err := b.Delete(ctx, path); err != nil {
		return codeStudioKept{}, err
	}
	h.notifyWorkspaceChange(b.Info().ID, path)
	kept := removal.answer(ctx, true)
	h.endCodeStudioHistory(ctx, b.Info().ID, path)
	h.forgetGitConsent(ctx, b.Info().ID, path)
	return kept, nil
}

// keepCodeStudioPath stores a file, or everything in a folder, that is about to go.
func (h codeStudioHandlers) keepCodeStudioPath(ctx context.Context, b codeStudioBackend, rel string) *codeStudioRemoval {
	ctx = context.WithoutCancel(ctx) // as the change may go on without the client as well
	removal, found := h.keepCodeStudioTarget(ctx, b, rel)
	if !found.isFolder() {
		return removal
	}
	paths, err := codeStudioFilesBelow(ctx, b, rel)
	removal = h.keepCodeStudioFiles(ctx, b, paths, codeStudioGitVirtualPath(b, rel), found.Path)
	if err != nil {
		h.reportNotKept(err)
		removal.paths = append(removal.paths, rel) // stands for what is missing in the list
		removal.refuse(codeStudioLossUnreadable, rel)
	}
	return removal
}

// keepCodeStudioTarget stores what stands at one path that is about to be replaced or
// removed. Of a folder it stores nothing.
func (h codeStudioHandlers) keepCodeStudioTarget(ctx context.Context, b codeStudioBackend, rel string) (*codeStudioRemoval, codeStudioStanding) {
	ctx = context.WithoutCancel(ctx)
	removal, path := &codeStudioRemoval{h: h, b: b}, codeStudioGitVirtualPath(b, rel)
	limit, refusal := codehistory.DefaultLimits().VersionBytes, h.codeStudioHistoryRefusal(ctx)
	if refusal != "" || codehistory.IsSensitivePath(path) {
		limit = -1
	}
	found, err := b.Look(ctx, path, limit)
	switch {
	case err != nil:
		if refusal = codeStudioLookReason(err); refusal == codeStudioLossUnreadable {
			h.reportNotKept(err)
		}
	case !found.Exists || found.isFolder():
		return removal, found
	case refusal == "":
		refusal = found.refusal(path)
	}
	removal.paths = []string{rel}
	if refusal != "" {
		removal.refuse(refusal, rel)
		return removal, found
	}
	removal.record(map[string][]byte{rel: found.Content}, map[string]fs.FileMode{rel: found.Mode})
	return removal, found
}

// keepCodeStudioFiles stores files that are about to go, with one command for all of them.
// The paths are relative to the root of b and lie in folder, whose name without links is
// real.
func (h codeStudioHandlers) keepCodeStudioFiles(ctx context.Context, b codeStudioBackend, paths []string, folder, real string) *codeStudioRemoval {
	ctx = context.WithoutCancel(ctx)
	secret := func(path string) bool {
		path = codeStudioGitVirtualPath(b, path)
		return codehistory.IsSensitivePath(path) || real != folder && codehistory.IsSensitivePath(real+strings.TrimPrefix(path, folder))
	}
	removal := &codeStudioRemoval{h: h, b: b, paths: orderCodeStudioFiles(paths)}
	if refusal := h.codeStudioHistoryRefusal(ctx); refusal != "" {
		removal.refuse(refusal, removal.paths...)
		return removal
	}
	var wanted []string
	for i, path := range removal.paths {
		if len(wanted) == codeStudioKeepRead {
			removal.refuse(codeStudioLossLimit, removal.paths[i:]...)
			break
		}
		switch {
		case pathpkg.Base(path) == ".git":
			removal.refuse(codeStudioLossRepository, path)
		case secret(path):
			removal.refuse(codeStudioLossSecret, path)
		default:
			wanted = append(wanted, path)
		}
	}
	if len(wanted) == 0 {
		return removal
	}
	contents, modes, missing, err := readCodeStudioFiles(ctx, b, wanted)
	if err != nil {
		h.reportNotKept(err)
	}
	for _, path := range wanted {
		if _, read := contents[path]; !read {
			removal.refuse(firstNonEmpty(missing[path], codeStudioLossUnreadable), path)
		}
	}
	removal.record(contents, modes)
	return removal
}

// orderCodeStudioFiles puts the files first that somebody wrote. The limits of a request
// are small next to the dependencies of a project, which a command brings back.
func orderCodeStudioFiles(paths []string) []string {
	var written, binary, made, madeBinary []string
	for _, path := range paths {
		list := &written
		switch isMade, isBinary := codeStudioMadeDir.MatchString(path), codeStudioBinaryName.MatchString(path); {
		case isMade && isBinary:
			list = &madeBinary
		case isMade:
			list = &made
		case isBinary:
			list = &binary
		}
		*list = append(*list, path)
	}
	return slices.Concat(written, binary, made, madeBinary)
}

// codeStudioMadeDir recognises folders of dependencies, caches and build results. A name
// such as "out" can be the user's own as well, so what is in them is only taken later.
var codeStudioMadeDir = regexp.MustCompile(`(?:^|/)(?:node_modules|bower_components|vendor|venv|\.venv|\.tox|site-packages|__pycache__|` +
	`target|dist|build|out|coverage|\.next|\.nuxt|\.cache|\.gradle|\.terraform)/`)

// codeStudioBinaryName recognises files that the history hardly ever takes.
var codeStudioBinaryName = regexp.MustCompile(`(?i)\.(?:png|jpe?g|gif|webp|ico|bmp|pdf|zip|gz|tgz|xz|zst|7z|jar|war|woff2?|ttf|otf|eot|` +
	`mp[34]|wav|ogg|webm|mov|so|dylib|dll|exe|o|a|class|pyc|wasm|db|sqlite|bin)$`)

// codeStudioHistoryRefusal returns why the history takes nothing at all, "" if it does.
func (h codeStudioHandlers) codeStudioHistoryRefusal(ctx context.Context) string {
	switch on, err := h.codeStudioHistoryEnabled(ctx); {
	case err != nil:
		h.reportNotKept(err)
		return codeStudioLossUnavailable
	case !on:
		return codeStudioLossOff
	}
	return ""
}

func (h codeStudioHandlers) reportNotKept(err error) {
	if h.server != nil {
		h.server.reportCodeStudioHistory(fmt.Errorf("contents before a change are not kept: %w", err))
	}
}

// record stores the contents within the limits of a request. It returns when all of them
// are in the history, or when the store does not get on with them.
func (r *codeStudioRemoval) record(contents map[string][]byte, modes map[string]fs.FileMode) {
	ws, size := r.b.Info().ID, 0
	paths, versions := []string{}, []codehistory.NewVersion{}
	for _, path := range r.paths {
		content, read := contents[path]
		if !read {
			continue
		}
		if refusal := codeStudioContentRefusal(content); refusal != "" {
			r.refuse(refusal, path)
			continue
		}
		if len(paths) == codeStudioKeepFiles || size+len(content) > codeStudioKeepBytes {
			r.refuse(codeStudioLossLimit, path)
			continue
		}
		size += len(content)
		paths = append(paths, path)
		versions = append(versions, codehistory.NewVersion{Workspace: ws, Path: codeStudioGitVirtualPath(r.b, path),
			Content: content, Source: codehistory.SourceBaseline, Mode: modes[path], Keep: true})
	}
	if len(paths) == 0 {
		return
	}
	r.stored = make(map[string]codehistory.Version, len(paths))
	progress := make(chan struct{}, len(paths))
	job, err := r.h.server.queueCodeStudioVersions(ws, 1+size>>20, func(ctx context.Context, store *codehistory.Store) error {
		if on, err := r.h.codeStudioHistoryEnabled(ctx); err != nil || !on {
			return err
		}
		var next atomic.Int64
		var writers sync.WaitGroup
		for range min(codeStudioKeepWriters, len(paths)) {
			writers.Go(func() {
				for i := int(next.Add(1)) - 1; i < len(paths); i = int(next.Add(1)) - 1 {
					stored, skip, err := store.Record(ctx, versions[i])
					if err != nil { // no error of the job: the other contents are in the store
						r.h.reportNotKept(err)
					} else if skip == "" {
						r.mu.Lock()
						r.stored[paths[i]] = stored
						r.mu.Unlock()
					}
					progress <- struct{}{}
				}
			})
		}
		writers.Wait()
		return nil
	})
	if err != nil {
		r.h.server.reportCodeStudioHistory(err)
		return
	}
	r.job = job
	quiet, enough := time.NewTimer(codeStudioHistoryReadWait), time.NewTimer(codeStudioKeepWait)
	defer quiet.Stop()
	defer enough.Stop()
	for {
		select {
		case <-job.done:
			return
		case <-progress:
			quiet.Reset(codeStudioHistoryReadWait)
		case <-quiet.C:
			return
		case <-enough.C:
			return
		}
	}
}

// promised returns the versions that stay whatever happens. As long as the job runs, or if
// it failed at its end, a power failure could still take any of them.
func (r *codeStudioRemoval) promised() map[string]codehistory.Version {
	kept := map[string]codehistory.Version{}
	if r.job == nil {
		return kept
	}
	select {
	case <-r.job.done:
	default:
		return kept
	}
	if r.job.err != nil {
		return kept
	}
	for path, version := range r.stored {
		if version.Kept {
			kept[path] = version
		} else {
			r.refuse(codeStudioLossFull, path)
		}
	}
	return kept
}

// replacedBy is the answer for one file that has a known content now.
func (r *codeStudioRemoval) replacedBy(sha string) codeStudioKept {
	if r == nil || len(r.paths) == 0 {
		return newCodeStudioKept()
	}
	return r.report(r.promised(), map[string]string{r.paths[0]: sha})
}

// answer says what can be brought back after the change. gone says that no file is left;
// otherwise the files are looked at once more.
func (r *codeStudioRemoval) answer(ctx context.Context, gone bool) codeStudioKept {
	if r == nil {
		return newCodeStudioKept()
	}
	stored := r.promised()
	if gone || len(stored) == 0 {
		return r.report(stored, nil)
	}
	after, err := hashCodeStudioFiles(ctx, r.b, slices.Collect(maps.Keys(stored)))
	if err != nil { // all files count as gone: Undo then refuses to replace one
		r.h.server.reportCodeStudioHistory(fmt.Errorf("files after a change cannot be compared: %w", err))
		return r.report(stored, nil)
	}
	kept := r.report(stored, after)
	var ended []string
	for _, file := range kept.Kept {
		if file.SHA == "" {
			ended = append(ended, file.Path)
		}
	}
	if len(ended) > 0 {
		ws := r.b.Info().ID
		r.h.queueCodeStudioChange(ws, false, func(ctx context.Context, store *codehistory.Store) error {
			for _, path := range ended {
				if err := store.MarkDeleted(ctx, ws, path); err != nil {
					return err
				}
			}
			return nil
		})
	}
	return kept
}

// report compares what was stored with the hashes of the files after the change, by path.
func (r *codeStudioRemoval) report(stored map[string]codehistory.Version, after map[string]string) codeStudioKept {
	kept := newCodeStudioKept()
	for _, rel := range r.paths {
		path := codeStudioGitVirtualPath(r.b, rel)
		version, ok := stored[rel]
		switch sha := after[rel]; {
		case !ok:
			kept.NotKept.Count++
			if len(kept.NotKept.Paths) < codeStudioKeepNamed {
				kept.NotKept.Paths = append(kept.NotKept.Paths, path)
				kept.NotKept.Reasons[path] = firstNonEmpty(r.refused[rel], codeStudioLossUnavailable)
			}
		case sha == version.SHA: // the change left the content alone
		default:
			kept.Kept = append(kept.Kept, codeStudioKeptFile{Path: path, ID: version.ID, SHA: sha})
		}
	}
	return kept
}

// ---- commands ----

// The scripts run on servers of the user as well, so they need no more than a POSIX shell,
// find, tar and xargs -0. Names arrive on standard input, terminated by NUL and starting
// with "./". Nothing follows a symbolic link: a link is not a regular file.

// codeStudioKeepReadScript sends the files as a tar archive, which costs two processes and
// not one per file. Before it come records "reason/name" about everything that is not in
// the archive. "$1" is the folder, "$2" the size a file stays below, "$3" the most that is
// sent.
const codeStudioKeepReadScript = `cd "$1" && xargs -0 sh -c 'max=$1
shift
find "$@" -prune -type l -exec printf "link/%s\000" {} + -o -type f ! -size "-${max}c" -exec printf "large/%s\000" {} + \
  -o ! -type f ! -type d -exec printf "special/%s\000" {} +
exec find "$@" -prune -type f -size "-${max}c" -exec tar -cf - {} +' sh "$2" 2>/dev/null | head -c "$3"`

// codeStudioKeepHashScript prints the SHA-256 and the name of every file that exists.
const codeStudioKeepHashScript = `cd "$1" || exit 1
if command -v sha256sum >/dev/null; then sum=sha256sum
elif command -v shasum >/dev/null; then sum="shasum -a 256"
else exit 1; fi
xargs -0 sh -c 'sum=$1
shift
exec find "$@" -prune -type f -exec $sum {} +' sh "$sum" 2>/dev/null
exit 0`

// codeStudioKeepListScript lists what is in the folder "$3", or "$3" itself if it is none.
// A repository inside counts as one entry, .git. "$2" is the folder around "$3" and has to
// be below the root "$1", where a symbolic link could lead out of.
const codeStudioKeepListScript = `cd "$1" || exit 1
root=$(pwd -P)
parent=$(cd "$2" && pwd -P) || exit 1
case "${parent%/}/" in "${root%/}"/*) ;; *) exit 1 ;; esac
find "$3" -name .git -prune -print0 -o ! -type d -print0 2>/dev/null
printf '\000'`

// codeStudioKeepModeScript gives a file the permissions "$2".
const codeStudioKeepModeScript = `cd "$1" && xargs -0 sh -c 'mode=$1
shift
exec find "$@" -prune -type f -exec chmod "$mode" {} +' sh "$2"`

// permitCodeStudioFile works as the user who owns the files, which AuraGo need not be.
func permitCodeStudioFile(ctx context.Context, b codeStudioBackend, path string, mode fs.FileMode) error {
	_, err := runCodeStudioKeepScript(ctx, b, codeStudioKeepModeScript, 4096, []string{path}, fmt.Sprintf("%o", mode.Perm()))
	return err
}

func runCodeStudioKeepScript(ctx context.Context, b codeStudioBackend, script string, limit int, paths []string, args ...string) (string, error) {
	names := []byte{} // not nil: standard input is always attached, see codeStudioGitShell
	for _, path := range paths {
		names = append(append(append(names, "./"...), path...), 0)
	}
	argv := append([]string{"env", "LC_ALL=C", "COPYFILE_DISABLE=1", "sh", "-c", script, "aurago-keep", codeStudioGitHere(b)}, args...)
	result, err := b.Exec(withCodeStudioExecLimit(ctx, limit), argv, "", names, codeStudioKeepTimeout)
	if err == nil && result.ExitCode != 0 {
		text, _ := capCodeStudioExecOutput(strings.TrimSpace(result.Output), 500)
		err = fmt.Errorf("the command ended with %d: %s", result.ExitCode, text)
	}
	return result.Output, err
}

// readCodeStudioFiles returns the contents of the regular files among paths that the
// history could take, and the reason for each of the others that is known.
func readCodeStudioFiles(ctx context.Context, b codeStudioBackend, paths []string) (contents map[string][]byte, modes map[string]fs.FileMode, missing map[string]string, err error) {
	output, err := runCodeStudioKeepScript(ctx, b, codeStudioKeepReadScript, codeStudioKeepWire, paths,
		strconv.FormatInt(codehistory.DefaultLimits().VersionBytes+1, 10), strconv.Itoa(codeStudioKeepWire))
	if err != nil {
		return nil, nil, nil, err
	}
	contents, modes, missing = unpackCodeStudioOutput(output)
	if len(output) >= codeStudioKeepWire { // it was cut
		for _, path := range paths {
			if _, read := contents[path]; !read && missing[path] == "" {
				missing[path] = codeStudioLossLimit
			}
		}
	}
	return contents, modes, missing, nil
}

// unpackCodeStudioFiles returns the complete files of an archive, which can be cut. With
// many long names, xargs starts tar more than once and the archives follow each other.
func unpackCodeStudioFiles(archive string) map[string][]byte {
	files, _, _ := unpackCodeStudioOutput(archive)
	return files
}

// unpackCodeStudioOutput does the same for the output of codeStudioKeepReadScript, with its
// records in front of every archive. All names in an archive start with "./".
func unpackCodeStudioOutput(output string) (files map[string][]byte, modes map[string]fs.FileMode, missing map[string]string) {
	files, modes, missing = map[string][]byte{}, map[string]fs.FileMode{}, map[string]string{}
	for output = strings.TrimLeft(output, "\x00"); output != ""; output = strings.TrimLeft(output, "\x00") {
		record, rest, complete := strings.Cut(output, "\x00")
		switch reason, name, _ := strings.Cut(record, "/"); reason {
		case codeStudioLossLink, codeStudioLossLarge, codeStudioLossSpecial:
			if complete {
				missing[pathpkg.Clean(name)] = reason
			}
			output = rest
			continue
		}
		archive := strings.NewReader(output)
		for entries := tar.NewReader(archive); ; {
			entry, err := entries.Next()
			if errors.Is(err, io.EOF) {
				break
			}
			if err != nil {
				return files, modes, missing
			}
			name := pathpkg.Clean(entry.Name)
			switch entry.Typeflag {
			case tar.TypeReg:
				content, err := io.ReadAll(entries)
				if err != nil {
					return files, modes, missing
				}
				files[name], modes[name] = content, fs.FileMode(entry.Mode).Perm()
			case tar.TypeLink: // another name of a file that came before
				if first := pathpkg.Clean(entry.Linkname); files[first] != nil {
					files[name], modes[name] = files[first], modes[first]
				}
			}
		}
		output = output[len(output)-archive.Len():]
	}
	return files, modes, missing
}

// hashCodeStudioFiles returns the SHA-256 of every regular file among paths.
func hashCodeStudioFiles(ctx context.Context, b codeStudioBackend, paths []string) (map[string]string, error) {
	output, err := runCodeStudioKeepScript(ctx, b, codeStudioKeepHashScript, codeStudioExecOutputLimit, paths)
	if err != nil {
		return nil, err
	}
	hashes := map[string]string{}
	for line := range strings.SplitSeq(output, "\n") {
		line, escaped := strings.CutPrefix(line, `\`)
		if len(line) < 67 {
			continue
		}
		name := line[66:]
		if escaped {
			name = strings.NewReplacer(`\\`, `\`, `\n`, "\n", `\r`, "\r").Replace(name)
		}
		hashes[pathpkg.Clean(name)] = line[:64]
	}
	return hashes, nil
}

// codeStudioFilesBelow lists the files in a folder in depth, or the file itself. With an
// error the list is not complete.
func codeStudioFilesBelow(ctx context.Context, b codeStudioBackend, rel string) ([]string, error) {
	output, err := runCodeStudioKeepScript(ctx, b, codeStudioKeepListScript, codeStudioKeepNames, nil, "./"+pathpkg.Dir(rel), "./"+rel)
	if err != nil {
		return nil, err
	}
	names, _, complete := cutCodeStudioRecords(output)
	for i, name := range names {
		names[i] = pathpkg.Clean(name)
	}
	if !complete {
		err = errors.New("the list of files is not complete")
	}
	return names, err
}

// cutCodeStudioRecords reads records that end with NUL up to an empty one. Without that one
// the output was cut and the last record can be missing.
func cutCodeStudioRecords(output string) (records []string, rest string, complete bool) {
	for {
		record, after, found := strings.Cut(output, "\x00")
		if !found {
			return records, "", false
		}
		if record == "" {
			return records, after, true
		}
		records, output = append(records, record), after
	}
}
