package server

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"aurago/internal/desktop"
)

// Tools the workspace has: what runs, tests, the debugger and the templates need.

const (
	codeStudioToolsKept    = 5 * time.Minute
	codeStudioToolsTimeout = 30 * time.Second
	// codeStudioToolsRefresh is how old an answer is before ?refresh=1 leads to a new check.
	codeStudioToolsRefresh = 5 * time.Second
	// codeStudioToolWait is how long a tool may take to start, in a workspace under load too.
	codeStudioToolWait = 15 * time.Second
)

// codeStudioToolChecks names every tool with a command that ends at once and succeeds only
// if the tool starts. A file of the right name proves nothing: it can be a broken link, a
// program for another processor or a wrapper around a missing one.
var codeStudioToolChecks = []struct{ name, command string }{
	{"go", `go version`},
	{"node", `node --version`},
	{"npm", `npm --version`},
	{"pnpm", `pnpm --version`},
	{"yarn", `yarn --version`},
	{"bun", `bun --version`},
	{"python3", `python3 --version`},
	{"pytest", `python3 -m pytest --version`},
	{"uv", `uv --version`},
	{"poetry", `poetry --version`},
	{"cargo", `cargo --version`},
	{"make", `make --version`},
	{"git", `git --version`},
	{"bash", `bash --version`},
	{"dlv", `"$dlv" version`},
	{"debugpy", `python3 -m debugpy --version`},
	{"js_debug", `node "$js_debug" --help`},
	{"wasbas_dev", `wasbas-dev --help`},
	{"docker", `docker --version`},
}

// codeStudioToolProgram returns the command that starts a tool; for most it has the name of
// the tool.
func codeStudioToolProgram(tool string) string {
	for _, check := range codeStudioToolChecks {
		if check.name == tool {
			program, _, _ := strings.Cut(check.command, " ")
			return strings.Trim(program, `"$`)
		}
	}
	return tool
}

// codeStudioDebugTools came into the default image together.
var codeStudioDebugTools = []string{"dlv", "debugpy", "js_debug"}

// codeStudioToolSet says for every name in codeStudioToolChecks whether the tool is there.
type codeStudioToolSet map[string]bool

// codeStudioToolsScript starts all tools side by side and prints has=<name> for each that
// is there, then done=1. Before that it prints what parseCodeStudioDebugFolder reads. A tool
// still busy after $1 seconds is ended and counts as there: it did start, and "not installed"
// would be wrong. The end can come between "sleep &" and "nap=$!"; $! then names the sleep.
//
// The checks run in / and not in the workspace, whose files could change what they start.
// They leave nothing in the home folder: their settings lie in a folder that nobody can make,
// in /proc not even root. Yarn 1 takes a folder that is not there, but fails on one below a
// file such as /dev/null. They download nothing either, which the wrappers of rustup and
// corepack would do.
var codeStudioToolsScript = func() string {
	var tries strings.Builder
	for _, check := range codeStudioToolChecks {
		tries.WriteString("try " + check.name + " " + check.command + "\n")
	}
	return `exec 2>/dev/null
cd /
export GOTOOLCHAIN=local XDG_CONFIG_HOME=/proc/none PYTHONDONTWRITEBYTECODE=1
export RUSTUP_AUTO_INSTALL=0 COREPACK_ENABLE_NETWORK=0 npm_config_logs_max=0
` + codeStudioDebugAdapterPaths + `
echo "common=$common"
doubted() {
  if [ -n "$doubt" ]; then printf 'doubt=%s\n' "$1 $doubt"; fi
  doubt=
}
doubtful_way; doubted -
find_dlv; doubted dlv
find_js_debug; doubted js_debug
debugpy=
find_shared_debugpy; doubted debugpy
names= pids=
try() {
  names="$names $1"
  shift
  ( exec "$@" ) >/dev/null </dev/null &
  pids="$pids $!"
}
` + tries.String() + `[ -z "$debugpy" ] || try debugpy python3 "$debugpy" --version
(
  stop() { kill -9 ${nap:-$!}; exit; } # a fork that is not sleep yet can swallow TERM
  trap stop TERM
  sleep "$1" & nap=$!
  wait $nap
  kill -9 $pids
) >/dev/null &
guard=$!
set -- $pids
for name in $names; do
  wait "$1"
  case $? in 0 | 137) echo "has=$name" ;; esac
  shift
done
kill $guard
echo done=1`
}()

func parseCodeStudioTools(output string) (codeStudioToolSet, error) {
	tools := codeStudioToolSet{}
	for _, check := range codeStudioToolChecks {
		tools[check.name] = false
	}
	done := false
	for line := range strings.Lines(output) {
		key, name, _ := strings.Cut(strings.TrimSpace(line), "=")
		if _, known := tools[name]; known && key == "has" {
			tools[name] = true
		}
		done = done || key == "done"
	}
	if !done {
		return nil, errors.New("the check of the tools did not reach its end")
	}
	return tools, nil
}

// codeStudioToolReport is what one check has found.
type codeStudioToolReport struct {
	tools codeStudioToolSet
	debug codeStudioDebugFolder
}

func checkCodeStudioTools(ctx context.Context, b codeStudioBackend) (codeStudioToolReport, error) {
	script := codeStudioToolsScript
	if b.Info().Kind == codeStudioWorkspaceKindSSH {
		script = codeStudioRemoteLSPPath + "\n" + script
	}
	wait := strconv.Itoa(int(codeStudioToolWait / time.Second))
	result, err := b.Exec(ctx, []string{"/bin/sh", "-c", script, "aurago-tools", wait}, "", nil, codeStudioToolsTimeout)
	if err != nil {
		return codeStudioToolReport{}, err
	}
	tools, err := parseCodeStudioTools(result.Output)
	return codeStudioToolReport{tools, parseCodeStudioDebugFolder(result.Output)}, err
}

// handleTools is GET /api/code-studio/tools. With refresh=1 it checks again.
func (h codeStudioHandlers) handleTools(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	found, outdated, err := h.workspaceTools(r)
	if err != nil {
		var known *codeStudioRemoteError
		if !errors.As(err, &known) {
			if r.Context().Err() == nil {
				h.codeStudioLogger().Warn("code studio could not check the tools of a workspace", "error", err)
			}
			known = &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "tools_unavailable",
				Message: "The tools of this workspace could not be checked. Try again."}
		}
		writeCodeStudioRemoteError(w, known)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	answer := map[string]any{"tools": found.tools, "image_outdated": outdated}
	if workspace, err := codeStudioWorkspaceID(r); err == nil && workspace != codeStudioLocalWorkspaceID {
		answer["debuggers"] = found.debug.debuggers(found.tools)
	}
	writeJSON(w, answer)
}

// workspaceTools returns the tools of the workspace of r and whether the container comes
// from a default image without the debuggers. It never starts a container: what a stopped
// one has is unknown (409, see codeStudioStartNeeded). While a container is starting for
// another request, it waits a while for that start.
func (h *codeStudioHandlers) workspaceTools(r *http.Request) (found codeStudioToolReport, outdated bool, err error) {
	ctx := r.Context()
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		return found, false, err
	}
	if workspace != codeStudioLocalWorkspaceID {
		b, err := h.backendFor(r)
		if err != nil {
			return found, false, err
		}
		found, err = h.keptTools(r, codeStudioToolsKey(b.Info()), b)
		return found, false, err
	}
	service, _, err := h.server.getDesktopService(ctx)
	if err != nil {
		return found, false, err
	}
	if service.CodeContainer() == nil {
		return found, false, errors.New("code studio container service is not available")
	}
	status := service.CodeContainer().Status(ctx)
	switch {
	case status.Error != "":
		return found, false, errors.New(status.Error)
	case status.StartNeeded != "":
		return found, false, codeStudioStartNeeded(status.StartNeeded)
	}
	container, id, err := h.codeContainer(ctx, (*desktop.CodeContainerService).ContainerID)
	if err != nil {
		return found, false, codeStudioContainerError(err)
	}
	found, err = h.keptTools(r, id, &codeStudioLocalBackend{h: *h, container: container, containerID: id})
	return found, err == nil && codeStudioImageOutdated(status.Image, found.tools), err
}

func (h *codeStudioHandlers) keptTools(r *http.Request, key string, b codeStudioBackend) (codeStudioToolReport, error) {
	refresh := r.URL.Query().Get("refresh") == "1"
	return h.server.codeStudioTools.get(r.Context(), key, refresh, func(ctx context.Context) (codeStudioToolReport, error) {
		return checkCodeStudioTools(ctx, b)
	})
}

// codeStudioToolsKey changes whenever the user connects the workspace again, because that
// probes its capabilities again. So connecting shows what was installed meanwhile.
func codeStudioToolsKey(info codeStudioWorkspaceInfo) string {
	var probed time.Time
	if info.Capabilities != nil {
		probed = info.Capabilities.ProbedAt
	}
	return fmt.Sprintf("ssh %s %s@%s:%d %d", info.ID, info.User, info.Host, info.Port, probed.UnixNano())
}

// codeStudioImageOutdated is about the default image only: nobody but its owner can say
// what another image should have.
func codeStudioImageOutdated(image string, tools codeStudioToolSet) bool {
	if !strings.EqualFold(image, publishedCodeStudioImage) {
		return false
	}
	for _, name := range codeStudioDebugTools {
		if !tools[name] {
			return true
		}
	}
	return false
}

// codeStudioToolCache keeps the tools of each container or connected SSH workspace for
// codeStudioToolsKept. Requests at the same time share one check. A failed one is kept only
// against a refresh right after it: any other request checks again.
type codeStudioToolCache struct {
	mu      sync.Mutex
	entries map[string]*codeStudioToolEntry
}

type codeStudioToolEntry struct {
	done    chan struct{} // closed when found and err are final
	checked time.Time     // zero while the check runs
	found   codeStudioToolReport
	err     error
}

// answers reports whether a request at now gets this result and not a check of its own.
func (e *codeStudioToolEntry) answers(now time.Time, refresh bool) bool {
	age := now.Sub(e.checked)
	switch {
	case e.checked.IsZero():
		return true
	case refresh:
		return age < codeStudioToolsRefresh
	}
	return e.err == nil && age < codeStudioToolsKept
}

// get returns a report that all callers share: nobody may change it.
func (c *codeStudioToolCache) get(ctx context.Context, key string, refresh bool, check func(context.Context) (codeStudioToolReport, error)) (codeStudioToolReport, error) {
	c.mu.Lock()
	now := time.Now()
	maps.DeleteFunc(c.entries, func(_ string, e *codeStudioToolEntry) bool {
		return !e.answers(now, false) && !e.answers(now, true)
	})
	entry := c.entries[key]
	if entry == nil || !entry.answers(now, refresh) {
		entry = &codeStudioToolEntry{done: make(chan struct{})}
		if c.entries == nil {
			c.entries = map[string]*codeStudioToolEntry{}
		}
		c.entries[key] = entry
		go c.fill(context.WithoutCancel(ctx), entry, check) // others may wait for it when this request ends
	}
	c.mu.Unlock()
	select {
	case <-entry.done:
		return entry.found, entry.err
	case <-ctx.Done():
		return codeStudioToolReport{}, ctx.Err()
	}
}

func (c *codeStudioToolCache) fill(ctx context.Context, entry *codeStudioToolEntry, check func(context.Context) (codeStudioToolReport, error)) {
	ctx, cancel := context.WithTimeout(ctx, codeStudioToolsTimeout)
	defer cancel()
	found, err := check(ctx)
	c.mu.Lock()
	defer c.mu.Unlock()
	entry.found, entry.err, entry.checked = found, err, time.Now()
	close(entry.done)
}
