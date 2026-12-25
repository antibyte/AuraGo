package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/desktop"
)

// toolsTestEngine is the engine side of the workspace container. It notes everything that
// would change a container.
type toolsTestEngine struct {
	fakeServerCodeContainerDocker
	id      string // "" is no container
	running bool
	err     error
	changes []string
}

func (e *toolsTestEngine) ListContainers(context.Context, bool) ([]desktop.CodeDockerContainer, error) {
	if e.id == "" || e.err != nil {
		return nil, e.err
	}
	return []desktop.CodeDockerContainer{{ID: e.id, Names: []string{"/aurago-code-studio"}}}, nil
}

func (e *toolsTestEngine) InspectContainer(context.Context, string) (desktop.CodeDockerInspect, error) {
	return desktop.CodeDockerInspect{ID: e.id, State: desktop.CodeDockerState{Running: e.running}, NetworkMode: "none"}, e.err
}

func (e *toolsTestEngine) EnsureImage(_ context.Context, image string) error {
	e.changes = append(e.changes, "image "+image)
	return nil
}

func (e *toolsTestEngine) CreateContainer(context.Context, desktop.CodeDockerCreateRequest) (string, error) {
	e.changes = append(e.changes, "create")
	return e.id, nil
}

func (e *toolsTestEngine) ContainerAction(_ context.Context, _, action string) error {
	e.changes = append(e.changes, action)
	return nil
}

// toolsTestDocker answers the check with output and notes the container of each one.
type toolsTestDocker struct {
	fakeCodeStudioDockerAPI
	output string
	execs  []string
	argv   []string
}

func (d *toolsTestDocker) Exec(_ context.Context, id string, cmd []string, _ time.Duration) (codeStudioExecResult, error) {
	d.execs, d.argv = append(d.execs, id), cmd
	return codeStudioExecResult{Output: d.output}, nil
}

type toolsTestAnswer struct {
	Tools     map[string]bool      `json:"tools"`
	Outdated  bool                 `json:"image_outdated"`
	Debuggers *codeStudioDebuggers `json:"debuggers"`
	Code      string               `json:"code"`
	Error     string               `json:"error"`
}

// getToolsForTest asks for the tools of a workspace; more can follow its name in the query.
func getToolsForTest(t *testing.T, h codeStudioHandlers, workspace string) (int, toolsTestAnswer) {
	t.Helper()
	rec := httptest.NewRecorder()
	h.handleTools(rec, httptest.NewRequest(http.MethodGet, "/api/code-studio/tools?ws="+workspace, nil))
	var answer toolsTestAnswer
	if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil {
		t.Fatalf("answer %d %q: %v", rec.Code, rec.Body, err)
	}
	return rec.Code, answer
}

func TestCodeStudioToolsOfTheContainer(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	// AuraGo did not start this container itself: it was running before the last restart.
	engine := &toolsTestEngine{id: "code-1", running: true}
	s.DesktopService.CodeContainer().SetDockerClient(engine)
	docker := &toolsTestDocker{output: "has=go\nhas=node\nhas=python3\nhas=git\nhas=surprise\ndone=1\n"}
	h := codeStudioHandlers{server: s, docker: docker}

	status, answer := getToolsForTest(t, h, "")
	if status != http.StatusOK || !answer.Outdated || len(answer.Tools) != len(codeStudioToolChecks) || answer.Debuggers != nil {
		t.Fatalf("an old default image: %d %+v", status, answer)
	}
	for _, check := range codeStudioToolChecks {
		want := slices.Contains([]string{"go", "node", "python3", "git"}, check.name)
		if have, listed := answer.Tools[check.name]; !listed || have != want {
			t.Errorf("%s = %v (listed %v), want %v", check.name, have, listed, want)
		}
	}
	if len(docker.argv) != 5 || docker.argv[0] != "/bin/sh" || strings.Contains(docker.argv[2], "/.cargo/bin") {
		t.Errorf("the check must be one command with the PATH of the image: %q", docker.argv)
	}

	docker.output = "has=dlv\nhas=debugpy\nhas=js_debug\ndone=1\n"
	if _, answer = getToolsForTest(t, h, ""); answer.Tools["dlv"] || len(docker.execs) != 1 {
		t.Fatalf("the second answer must come from the first check: %+v, checks in %q", answer, docker.execs)
	}
	engine.id = "code-2"
	if _, answer = getToolsForTest(t, h, ""); !answer.Tools["dlv"] || answer.Outdated {
		t.Fatalf("right after the container was replaced: %+v", answer)
	}
	s.codeStudioTools.entries["code-2"].checked = time.Now().Add(-codeStudioToolsKept)
	getToolsForTest(t, h, "")
	if want := []string{"code-1", "code-2", "code-2"}; !slices.Equal(docker.execs, want) {
		t.Fatalf("checks in %q, want %q", docker.execs, want)
	}
	if len(engine.changes) > 0 {
		t.Fatalf("missing debuggers must not change the container: %q", engine.changes)
	}
}

func TestCodeStudioToolsRefresh(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	docker := &toolsTestDocker{output: "has=go\ndone=1\n"}
	h := codeStudioHandlers{server: s, docker: docker}
	// ask wants the tool uv and this number of checks so far.
	ask := func(what, query string, status int, uv bool, checks int) {
		t.Helper()
		if got, answer := getToolsForTest(t, h, query); got != status || answer.Tools["uv"] != uv || len(docker.execs) != checks {
			t.Errorf("%s: %d %+v after %d checks, want %d, uv %v and %d checks", what, got, answer, len(docker.execs), status, uv, checks)
		}
	}
	age := func(d time.Duration) { s.codeStudioTools.entries["code-1"].checked = time.Now().Add(-d) }
	ask("the first answer", "", http.StatusOK, false, 1)
	docker.output = "has=uv\ndone=1\n"
	ask("a refresh at once", "&refresh=1", http.StatusOK, false, 1)
	age(codeStudioToolsRefresh)
	ask("an answer that was kept", "&refresh=0", http.StatusOK, false, 1)
	ask("a refresh after five seconds", "&refresh=1", http.StatusOK, true, 2)
	ask("the answer after it", "", http.StatusOK, true, 2)

	docker.output = "broken off"
	age(codeStudioToolsRefresh)
	ask("a refresh that fails", "&refresh=1", http.StatusServiceUnavailable, false, 3)
	docker.output = "has=uv\ndone=1\n"
	ask("a refresh right after it", "&refresh=1", http.StatusServiceUnavailable, false, 3)
	ask("an ordinary request", "", http.StatusOK, true, 4)
}

func TestCodeStudioToolsNeedARunningContainer(t *testing.T) {
	for name, tc := range map[string]struct {
		engine toolsTestEngine
		output string
		status int
		code   string
	}{
		"stopped":          {toolsTestEngine{id: "code-1"}, "done=1\n", http.StatusConflict, "container_not_running"},
		"never created":    {toolsTestEngine{}, "done=1\n", http.StatusConflict, "container_not_running"},
		"Docker is gone":   {toolsTestEngine{id: "code-1", running: true, err: errors.New("dial unix secret.sock")}, "done=1\n", http.StatusServiceUnavailable, "tools_unavailable"},
		"check broken off": {toolsTestEngine{id: "code-1", running: true}, "has=go\nOCI runtime exec failed\n", http.StatusServiceUnavailable, "tools_unavailable"},
	} {
		t.Run(name, func(t *testing.T) {
			s := testCodeStudioServerWithFakeCodeContainer(t, 1)
			s.DesktopService.CodeContainer().SetDockerClient(&tc.engine)
			status, answer := getToolsForTest(t, codeStudioHandlers{server: s, docker: &toolsTestDocker{output: tc.output}}, "")
			if status != tc.status || answer.Code != tc.code || answer.Tools != nil {
				t.Fatalf("answer %d %+v, want %d %s", status, answer, tc.status, tc.code)
			}
			if strings.Contains(answer.Error, "secret") || strings.Contains(answer.Error, "OCI") {
				t.Errorf("the answer shows internals: %q", answer.Error)
			}
			if len(tc.engine.changes) > 0 {
				t.Errorf("asking for the tools changed the container: %q", tc.engine.changes)
			}
			for key, entry := range s.codeStudioTools.entries {
				if entry.answers(time.Now(), false) {
					t.Errorf("the failed check of %s was kept", key)
				}
			}
		})
	}
}

func TestCodeStudioImageOutdatedOnlyForTheDefaultImage(t *testing.T) {
	complete := codeStudioToolSet{"dlv": true, "debugpy": true, "js_debug": true}
	for _, missing := range append([]string{""}, codeStudioDebugTools...) {
		tools := codeStudioToolSet{}
		for name := range complete {
			tools[name] = name != missing
		}
		if got := codeStudioImageOutdated(publishedCodeStudioImage, tools); got != (missing != "") {
			t.Errorf("default image without %q: outdated = %v", missing, got)
		}
		for _, image := range []string{"registry.local/my-studio:1", legacyLocalCodeStudioImage} {
			if codeStudioImageOutdated(image, tools) {
				t.Errorf("%s without %q: only the default image can be outdated", image, missing)
			}
		}
	}
}

func TestCodeStudioToolsOverSSH(t *testing.T) {
	f := startCodeStudioSSHFixture(t)
	var mu sync.Mutex
	var checks []string
	f.exec = func(cmd string, _ []byte) (string, uint32) {
		mu.Lock()
		defer mu.Unlock()
		checks = append(checks, cmd)
		return "common=/home/dev/.local/share/aurago\ndoubt=- writable /home/dev/.local\ndoubt=debugpy writable /home/dev/.local\nhas=dlv\nhas=docker\ndone=1\n", 0
	}
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	_, remote := newCodeStudioTestSSHBackend(t, f, "/home/dev/proj")
	h := codeStudioHandlers{server: s, docker: &toolsTestDocker{}, remote: remote}
	store, err := h.workspaceStore(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	connected := time.Now()
	workspace, err := store.Upsert(t.Context(), "dev1", "/home/dev/proj", "", &codeStudioCapabilities{ProbedAt: connected})
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		status, answer := getToolsForTest(t, h, workspace.ID)
		if status != http.StatusOK || !answer.Tools["dlv"] || !answer.Tools["docker"] || answer.Tools["go"] || answer.Outdated {
			t.Fatalf("answer %d %+v", status, answer)
		}
		found := answer.Debuggers
		if found == nil || found.Folder != "/home/dev/.local/share/aurago" || found.Refused == nil || found.Refused.Path != "/home/dev/.local" ||
			found.Refused.Command != "chmod go-w '/home/dev/.local'" || len(found.Adapters) != len(codeStudioDebugTools) {
			t.Fatalf("debuggers = %+v", found)
		}
		for _, name := range codeStudioDebugTools {
			if adapter := found.Adapters[name]; (adapter.Refused != nil) != (name == "debugpy") || adapter.Command == "" || adapter.Version == "" || len(adapter.Needs) == 0 {
				t.Errorf("%s = %+v", name, adapter)
			}
		}
	}
	if len(checks) != 1 || !strings.Contains(checks[0], "aurago-tools") {
		t.Fatalf("two answers took %d commands, want one: %q", len(checks), checks)
	}
	for _, folder := range []string{"$HOME/go/bin", "$HOME/.local/bin", "$HOME/.cargo/bin"} {
		if !strings.Contains(checks[0], folder) {
			t.Errorf("the check does not look into %s", folder)
		}
	}
	if err := store.Touch(t.Context(), workspace.ID, &codeStudioCapabilities{ProbedAt: connected.Add(time.Second)}); err != nil {
		t.Fatal(err)
	}
	if getToolsForTest(t, h, workspace.ID); len(checks) != 2 {
		t.Fatal("connecting the workspace again must lead to a new check")
	}
}

func TestCodeStudioToolCacheSharesOneCheck(t *testing.T) {
	var cache codeStudioToolCache
	started, release := make(chan struct{}, 9), make(chan struct{})
	check := func(ctx context.Context) (codeStudioToolReport, error) {
		started <- struct{}{}
		<-release
		return codeStudioToolReport{tools: codeStudioToolSet{"go": true}}, ctx.Err()
	}
	first, leave := context.WithCancel(t.Context())
	gone := make(chan error, 1)
	go func() { _, err := cache.get(first, "a", true, check); gone <- err }()
	<-started
	var others sync.WaitGroup
	for i := range 8 {
		others.Go(func() {
			if found, err := cache.get(t.Context(), "a", i%2 == 0, check); err != nil || !found.tools["go"] {
				t.Errorf("a waiting request got %v, %v", found, err)
			}
		})
	}
	leave()
	if err := <-gone; !errors.Is(err, context.Canceled) {
		t.Errorf("the request that left got %v", err)
	}
	close(release)
	others.Wait()
	if len(started) > 0 {
		t.Errorf("%d more checks ran", len(started))
	}

	failure := errors.New("no")
	for range 2 {
		if _, err := cache.get(t.Context(), "b", false, func(context.Context) (codeStudioToolReport, error) {
			started <- struct{}{}
			return codeStudioToolReport{}, failure
		}); err != failure {
			t.Errorf("error = %v", err)
		}
	}
	if len(started) != 2 {
		t.Errorf("%d checks after two failures, want two", len(started))
	}
}
