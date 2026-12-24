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
// asked again. Without any answer the file is not sent, and the page is told why: a host
// that is silent for good must not look like a model without ideas.

const (
	codeStudioIgnoredFresh  = time.Minute
	codeStudioIgnoredUsable = 10 * time.Minute
	codeStudioIgnoredPause  = 3 * time.Second // between two questions without an answer
	codeStudioIgnoredKept   = 4000            // files
)

// Variables only for the tests that run a real Git on a busy machine.
var (
	codeStudioIgnoredWait    = 3 * time.Second  // of the first request for a file
	codeStudioIgnoredTimeout = 15 * time.Second // of the question itself
)

// codeStudioIgnoredState is what is known about a file.
type codeStudioIgnoredState string

const (
	codeStudioIgnoredNo      codeStudioIgnoredState = "no"
	codeStudioIgnoredYes     codeStudioIgnoredState = "yes"
	codeStudioIgnoredWaiting codeStudioIgnoredState = "waiting"   // for the first answer
	codeStudioIgnoredSilent  codeStudioIgnoredState = "no_answer" // the last question ended without one
)

func (state codeStudioIgnoredState) unknown() bool {
	return state != codeStudioIgnoredNo && state != codeStudioIgnoredYes
}

var errCodeStudioAIIgnored = codeStudioAIError(http.StatusUnprocessableEntity, "ai_ignored_file", "Git ignores this file. It is not sent to a model for suggestions.")

func codeStudioAIUnchecked(state codeStudioIgnoredState) *codeStudioRemoteError {
	failure := codeStudioAIError(http.StatusConflict, "ai_file_unchecked", "Git has not said yet whether it ignores this file. Until then the file is not sent to a model.")
	if failure.Reason = string(state); state == codeStudioIgnoredSilent {
		failure.Message = "The workspace does not say whether Git ignores this file. Until it does, the file is not sent to a model."
	}
	return failure
}

// codeStudioIgnoredScript prints 1 for every file that Git ignores, 0 for the others and ?
// where Git refuses to say. That there is no Git or no repository is an answer: 0.
// "$1" is the root of the workspace, the rest are paths below it. Every file is asked about
// from its own folder, so that Git takes the repository that holds it. A new file can lie in
// a folder that is not there yet. A link that leads out of the workspace is not followed.
const codeStudioIgnoredScript = `cd -P "$1" 2>/dev/null || exit 1
root=${PWD%/}
shift
git=
command -v git >/dev/null 2>&1 || git=missing
for file do
  if [ "$git" ]; then printf 0; continue; fi
  dir=$root/$file
  dir=${dir%/*}
  while [ ! -d "$dir/" ]; do dir=${dir%/*}; done
  name=$root/$file
  name=./${name#"$dir/"}
  said=$(
    cd -P "$dir/" 2>/dev/null || exit 2
    case $PWD/ in "$root"/*) ;; *) exit 2 ;; esac
    exec git -c core.fsmonitor=false check-ignore -q -- "$name" 2>&1 </dev/null
  )
  case $?:$said in
    0:*) printf 1 ;;
    1:* | *'not a git repository'* | *'must be run in a work tree'*) printf 0 ;;
    *) printf '?' ;;
  esac
done`

// codeStudioIgnoredKey names a file by its path in the workspace. That covers the
// repository as well: it is the one whose folder holds the file.
type codeStudioIgnoredKey struct{ workspace, path string }

type codeStudioIgnoredFile struct {
	ignored bool
	at      time.Time     // of the last answer, zero if there is none
	silent  bool          // the last question ended without an answer
	asking  chan struct{} // closed when the running question is over, nil without one
	asked   time.Time     // when the last question began
}

func (file *codeStudioIgnoredFile) state(now time.Time) codeStudioIgnoredState {
	switch {
	case now.Sub(file.at) < codeStudioIgnoredUsable && file.ignored:
		return codeStudioIgnoredYes
	case now.Sub(file.at) < codeStudioIgnoredUsable:
		return codeStudioIgnoredNo
	case file.silent:
		return codeStudioIgnoredSilent
	}
	return codeStudioIgnoredWaiting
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

// ignoredFiles returns for every path whether Git ignores it. It waits for file, the one
// somebody works on, and hardly for the others.
func (h codeStudioHandlers) ignoredFiles(ctx context.Context, r *http.Request, file string, paths []string) (map[string]codeStudioIgnoredState, error) {
	workspace, err := h.previewWorkspaceID(r)
	if err != nil {
		return nil, err
	}
	cache := codeStudioIgnoredOf(h.server)
	ask, wait := cache.lookUp(workspace, paths)
	if len(ask) > 0 {
		// Not part of the request: the page ends most of them with the next key, and the
		// answer would never arrive.
		go cache.refresh(h, workspace, ask)
	}
	for _, answered := range wait {
		patience := codeStudioIgnoredWait
		if state, asked := cache.states(workspace, paths)[file]; !asked || !state.unknown() {
			patience /= 10
		}
		select {
		case <-answered:
			continue
		case <-time.After(patience):
		case <-ctx.Done():
		}
		break
	}
	return cache.states(workspace, paths), nil
}

func (c *codeStudioIgnoredFiles) states(workspace string, paths []string) map[string]codeStudioIgnoredState {
	c.mu.Lock()
	defer c.mu.Unlock()
	states := map[string]codeStudioIgnoredState{}
	for _, path := range paths {
		states[path] = codeStudioIgnoredWaiting
		if file := c.files[codeStudioIgnoredKey{workspace, path}]; file != nil {
			states[path] = file.state(c.now())
		}
	}
	return states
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
		now := c.now()
		if now.Sub(file.at) >= codeStudioIgnoredFresh && file.asking == nil && (!file.silent || now.Sub(file.asked) >= codeStudioIgnoredPause) {
			file.asking, file.asked = make(chan struct{}), now
			ask = append(ask, path)
		}
		// Only the first requests for a file pay for a slow host.
		if file.state(now) == codeStudioIgnoredWaiting && now.Sub(file.asked) < codeStudioIgnoredWait {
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
	c.mu.Lock()
	defer c.mu.Unlock()
	news := false
	for i, path := range paths {
		file := c.files[codeStudioIgnoredKey{workspace, path}] // marked as asked, so nobody forgot it
		if err == nil && answers[i] != '?' {
			file.ignored, file.at, file.silent = answers[i] == '1', c.now(), false
		} else {
			news, file.silent = news || !file.silent, true
		}
		close(file.asking)
		file.asking = nil
	}
	if news && parent.Err() == nil { // once, not with every key
		h.codeStudioLogger().Warn("Git did not say which files it ignores, there are no suggestions in them", "workspace", workspace, "files", len(paths), "error", err)
	}
}

// askIgnored asks about all files in one round trip. The answer has one character for each.
func (h codeStudioHandlers) askIgnored(ctx context.Context, workspace string, paths []string) (string, error) {
	b, err := h.codeStudioBackendByID(ctx, workspace)
	if err != nil {
		return "", err
	}
	result, err := codeStudioGitShell(ctx, b, codeStudioIgnoredScript, nil, codeStudioIgnoredTimeout, append([]string{b.Info().Root}, paths...)...)
	if err != nil {
		return "", err
	}
	if result.ExitCode != 0 || len(result.Output) != len(paths) || strings.Trim(result.Output, "01?") != "" {
		return "", errors.New("unexpected answer")
	}
	return result.Output, nil
}

// leaveOutIgnored removes what Git ignores from the request, and what it says nothing
// about. It fails when that is the file the suggestion is for.
func (q *codeStudioAICompleteRequest) leaveOutIgnored(ask func(file string, paths []string) (map[string]codeStudioIgnoredState, error)) error {
	paths := []string{}
	for _, excerpt := range append([]codeStudioAIExcerpt{{Path: q.Path}}, q.Related...) {
		if excerpt.Path != "" && !slices.Contains(paths, excerpt.Path) {
			paths = append(paths, excerpt.Path)
		}
	}
	if len(paths) == 0 {
		return nil
	}
	states, err := ask(q.Path, paths)
	switch {
	case err != nil:
		return err
	case q.Path == "": // a new file, nobody can ignore it yet
	case states[q.Path] == codeStudioIgnoredYes:
		return errCodeStudioAIIgnored
	case states[q.Path].unknown():
		return codeStudioAIUnchecked(states[q.Path])
	}
	q.Related = slices.DeleteFunc(q.Related, func(excerpt codeStudioAIExcerpt) bool {
		switch state := states[excerpt.Path]; {
		case state == codeStudioIgnoredYes:
			q.skipped = append(q.skipped, codeStudioAISkipped{Path: excerpt.Path, Reason: codeStudioSkipIgnored})
		case state.unknown():
			q.skipped = append(q.skipped, codeStudioAISkipped{Path: excerpt.Path, Reason: codeStudioSkipUnchecked})
		default:
			return false
		}
		return true
	})
	return nil
}
