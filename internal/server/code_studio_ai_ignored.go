package server

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"
)

// Files that Git ignores hold local settings, build output and secrets under names nobody
// can guess. Ghost text sends a file without being asked, so it leaves these out. Whoever
// asks for an edit or a review has chosen the file.
//
// The question costs a round trip into the workspace, and ghost text comes with nearly
// every key. Therefore the answer is remembered, and an old one still counts while Git is
// asked again.

const (
	codeStudioIgnoredFresh  = time.Minute
	codeStudioIgnoredUsable = 10 * time.Minute
	codeStudioIgnoredKept   = 4000 // files
)

// Variables only for the tests that run a real Git on a busy machine.
var (
	codeStudioIgnoredWait    = 3 * time.Second  // of the first request for a file
	codeStudioIgnoredTimeout = 15 * time.Second // of the question itself
)

var errCodeStudioAIIgnored = codeStudioAIError(http.StatusUnprocessableEntity, "ai_ignored_file", "Git ignores this file. It is not sent to a model for suggestions.")

// codeStudioIgnoredScript prints 1 for every file that Git ignores and 0 for the others.
// "$1" is the root of the workspace, the rest are paths below it. Every file is asked about
// from its own folder, so that Git takes the repository that holds it. A new file can lie in
// a folder that is not there yet. A link that leads out of the workspace is not followed.
const codeStudioIgnoredScript = `cd -P "$1" 2>/dev/null || exit 1
root=${PWD%/}
shift
for file do
  dir=$root/$file
  dir=${dir%/*}
  while [ ! -d "$dir/" ]; do dir=${dir%/*}; done
  name=$root/$file
  name=./${name#"$dir/"}
  if (
    cd -P "$dir/" || exit 1
    case $PWD/ in "$root"/*) ;; *) exit 1 ;; esac
    exec git -c core.fsmonitor=false check-ignore -q -- "$name"
  ) >/dev/null 2>&1 </dev/null; then printf 1; else printf 0; fi
done`

// codeStudioIgnoredKey names a file by its path in the workspace. That covers the
// repository as well: it is the one whose folder holds the file.
type codeStudioIgnoredKey struct{ workspace, path string }

type codeStudioIgnoredFile struct {
	ignored bool
	at      time.Time     // of the last answer, zero if there is none
	asking  chan struct{} // closed when the running question is over, nil without one
	asked   time.Time     // when that question began
}

type codeStudioIgnoredFiles struct {
	mu    sync.Mutex
	files map[codeStudioIgnoredKey]*codeStudioIgnoredFile
	now   func() time.Time
}

var codeStudioIgnoredCaches sync.Map // by *Server

func codeStudioIgnoredOf(s *Server) *codeStudioIgnoredFiles {
	cache, _ := codeStudioIgnoredCaches.LoadOrStore(s, &codeStudioIgnoredFiles{
		files: map[codeStudioIgnoredKey]*codeStudioIgnoredFile{}, now: time.Now})
	return cache.(*codeStudioIgnoredFiles)
}

// ignoredFiles returns which of the paths Git ignores. Without a repository, without Git or
// when the check fails, a file counts as not ignored.
func (h codeStudioHandlers) ignoredFiles(ctx context.Context, r *http.Request, paths []string) map[string]bool {
	ignored := map[string]bool{}
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil || workspace != codeStudioLocalWorkspaceID && !codeStudioRemoteCallerAllowed(h.server, r) {
		return ignored
	}
	cache := codeStudioIgnoredOf(h.server)
	ask, wait := cache.lookUp(workspace, paths)
	if len(ask) > 0 {
		// Not part of the request: the page ends most of them with the next key, and the
		// answer would never arrive.
		go cache.refresh(h, workspace, ask)
	}
	patience := time.NewTimer(codeStudioIgnoredWait)
	defer patience.Stop()
	for _, answered := range wait {
		select {
		case <-answered:
			continue
		case <-patience.C:
		case <-ctx.Done():
		}
		break
	}
	cache.mu.Lock()
	defer cache.mu.Unlock()
	for _, path := range paths {
		if file := cache.files[codeStudioIgnoredKey{workspace, path}]; file != nil {
			ignored[path] = file.ignored
		}
	}
	return ignored
}

// lookUp returns the files to ask Git about and the questions to wait for. The caller asks
// about the first, which are marked as asked from here on.
func (c *codeStudioIgnoredFiles) lookUp(workspace string, paths []string) (ask []string, wait []chan struct{}) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.makeRoom(len(paths))
	for _, path := range paths {
		key := codeStudioIgnoredKey{workspace, path}
		file := c.files[key]
		if file == nil {
			file = &codeStudioIgnoredFile{}
			c.files[key] = file
		}
		age := c.now().Sub(file.at)
		if age >= codeStudioIgnoredUsable {
			file.ignored = false
		}
		if age >= codeStudioIgnoredFresh && file.asking == nil {
			file.asking, file.asked = make(chan struct{}), c.now()
			ask = append(ask, path)
		}
		// Only the first requests for a file pay for a slow host.
		if age >= codeStudioIgnoredUsable && c.now().Sub(file.asked) < codeStudioIgnoredWait {
			wait = append(wait, file.asking)
		}
	}
	return ask, wait
}

// makeRoom forgets files before the list becomes too long, the unusable ones first.
func (c *codeStudioIgnoredFiles) makeRoom(more int) {
	for _, limit := range []time.Duration{codeStudioIgnoredUsable, 0} {
		if len(c.files)+more <= codeStudioIgnoredKept {
			return
		}
		for key, file := range c.files {
			if file.asking == nil && c.now().Sub(file.at) >= limit {
				delete(c.files, key)
			}
		}
	}
}

func (c *codeStudioIgnoredFiles) refresh(h codeStudioHandlers, workspace string, paths []string) {
	parent := h.server.integrationCtx
	if parent == nil {
		parent = context.Background()
	}
	ctx, cancel := context.WithTimeout(parent, codeStudioIgnoredTimeout)
	defer cancel()
	answers, err := h.askIgnored(ctx, workspace, paths)
	if err != nil && ctx.Err() == nil {
		h.codeStudioLogger().Debug("Code Studio could not ask Git about ignored files", "workspace", workspace, "error", err)
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	for i, path := range paths {
		file := c.files[codeStudioIgnoredKey{workspace, path}] // marked as asked, so nobody forgot it
		switch {
		case err == nil:
			file.ignored, file.at = answers[i], now
		case now.Sub(file.at) >= codeStudioIgnoredUsable:
			// No answer: the file counts as not ignored. The next request does not wait
			// for another failure, but Git is asked again.
			file.ignored, file.at = false, now.Add(-codeStudioIgnoredFresh)
		}
		close(file.asking)
		file.asking = nil
	}
}

// askIgnored asks about all files in one round trip.
func (h codeStudioHandlers) askIgnored(ctx context.Context, workspace string, paths []string) ([]bool, error) {
	b, err := h.codeStudioBackendByID(ctx, workspace)
	if err != nil {
		return nil, err
	}
	result, err := codeStudioGitShell(ctx, b, codeStudioIgnoredScript, nil, codeStudioIgnoredTimeout, append([]string{b.Info().Root}, paths...)...)
	if err != nil {
		return nil, err
	}
	if result.ExitCode != 0 || len(result.Output) != len(paths) || strings.Trim(result.Output, "01") != "" {
		return nil, errors.New("unexpected answer")
	}
	answers := make([]bool, len(paths))
	for i := range paths {
		answers[i] = result.Output[i] == '1'
	}
	return answers, nil
}

// leaveOutIgnored removes what Git ignores from the request. It fails when that is the file
// the suggestion is for.
func (q *codeStudioAICompleteRequest) leaveOutIgnored(ask func(paths []string) map[string]bool) error {
	paths := []string{}
	for _, excerpt := range append([]codeStudioAIExcerpt{{Path: q.Path}}, q.Related...) {
		if excerpt.Path != "" && !slices.Contains(paths, excerpt.Path) {
			paths = append(paths, excerpt.Path)
		}
	}
	if len(paths) == 0 {
		return nil
	}
	ignored := ask(paths)
	if ignored[q.Path] {
		return errCodeStudioAIIgnored
	}
	q.Related = slices.DeleteFunc(q.Related, func(excerpt codeStudioAIExcerpt) bool {
		if ignored[excerpt.Path] {
			q.skipped = append(q.skipped, codeStudioAISkipped{Path: excerpt.Path, Reason: codeStudioSkipIgnored})
		}
		return ignored[excerpt.Path]
	})
	return nil
}
