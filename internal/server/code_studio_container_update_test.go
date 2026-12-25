package server

import (
	"cmp"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/tools"
)

// updateTestEngine is a Docker Engine with the container of Code Studio and another one.
// changes has every request that changes something, with the full ID of its container.
type updateTestEngine struct {
	mu         sync.Mutex
	workspace  string
	image      string // the ID behind the name of the image on this host
	registry   string // the ID that a download brings
	pullError  string // an error in the stream of the download
	containers map[string]*updateTestContainer
	changes    []string
	prepared   int           // execs that change something in the workspace
	pulling    chan struct{} // the download waits until this is closed
	stopping   func()        // runs while a container stops, if there is one
	before     func(string)  // runs before each change, if there is one
	network    string        // what new containers must ask for, "" is none
}

type updateTestContainer struct {
	name, image     string
	running         bool
	network, folder string // "" is what the settings of the test want
}

var (
	updateTestOldID   = strings.Repeat("a", 64)
	updateTestOtherID = strings.Repeat("b", 64)
	updateTestNewID   = strings.Repeat("c", 63) // and a number
)

func (e *updateTestEngine) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/version" {
		_, _ = io.WriteString(w, `{"ApiVersion":"1.45"}`)
		return
	}
	path := r.URL.Path[strings.Index(r.URL.Path[1:], "/")+1:] // without the version
	if path == "/images/create" {
		<-e.pulling
	}
	if strings.HasSuffix(path, "/stop") && e.stopping != nil {
		e.stopping()
	}
	if r.Method != http.MethodGet && e.before != nil {
		e.before(path)
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	if r.Method != http.MethodGet && !strings.Contains(path, "exec") {
		line := r.Method + " " + path
		if r.URL.RawQuery != "" {
			line += "?" + r.URL.RawQuery
		}
		e.changes = append(e.changes, line)
	}
	body, _ := io.ReadAll(r.Body)
	if strings.Contains(string(body), `"0:0"`) || strings.Contains(string(body), "seed_all") {
		e.prepared++
	}
	w.Header().Set("Content-Type", "application/json")
	answer := func(status int, body any) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(body)
	}
	kind, rest, _ := strings.Cut(strings.TrimPrefix(path, "/"), "/")
	id, action, _ := strings.Cut(rest, "/")
	container := e.containers[id]
	for full, c := range e.containers {
		if len(id) == 12 && strings.HasPrefix(full, id) {
			id, container = full, c
		}
	}
	switch {
	case path == "/images/create":
		if e.pullError != "" {
			answer(http.StatusOK, map[string]any{"error": e.pullError, "errorDetail": map[string]any{"message": e.pullError}})
			return
		}
		e.image = e.registry
		answer(http.StatusOK, map[string]any{"status": "Download complete"})
	case kind == "images" && r.Method == http.MethodGet && e.image == "":
		answer(http.StatusNotFound, map[string]any{"message": "no such image"})
	case kind == "images" && r.Method == http.MethodGet:
		answer(http.StatusOK, map[string]any{"Id": e.image, "Config": map[string]any{"Env": []string{"PATH=/usr/bin"}}})
	case path == "/containers/json":
		list := []any{}
		for id, c := range e.containers {
			list = append(list, map[string]any{"Id": id, "Names": []string{"/" + c.name}, "Image": "studio", "State": "running"})
		}
		answer(http.StatusOK, list)
	case path == "/containers/create":
		var spec struct {
			Image      string
			HostConfig struct {
				NetworkMode string
				Binds       []string
			}
		}
		if err := json.Unmarshal(body, &spec); err != nil || cmp.Or(spec.HostConfig.NetworkMode, "bridge") != cmp.Or(e.network, "none") || !slices.ContainsFunc(spec.HostConfig.Binds, func(bind string) bool {
			return strings.HasPrefix(bind, e.workspace+":/workspace")
		}) {
			answer(http.StatusBadRequest, map[string]any{"message": "unexpected " + string(body)})
			return
		}
		image := e.image
		if strings.HasPrefix(spec.Image, "sha256:") {
			image = spec.Image
		}
		e.containers[updateTestNewID+"1"] = &updateTestContainer{name: r.URL.Query().Get("name"), image: image, network: e.network}
		answer(http.StatusCreated, map[string]any{"Id": updateTestNewID + "1"})
	case kind == "exec" && action == "start":
		w.Header().Set("Connection", "close") // the end of the output
		w.WriteHeader(http.StatusOK)
	case kind == "exec":
		answer(http.StatusOK, map[string]any{"Running": false, "ExitCode": 0})
	case container == nil:
		answer(http.StatusNotFound, map[string]any{"message": "no such container"})
	case r.Method == http.MethodDelete:
		if container.running {
			answer(http.StatusConflict, map[string]any{"message": "container is running"})
			return
		}
		delete(e.containers, id)
		w.WriteHeader(http.StatusNoContent)
	case action == "json":
		answer(http.StatusOK, map[string]any{"Id": id, "Name": "/" + container.name, "Image": container.image,
			"State": map[string]any{"Running": container.running}, "HostConfig": map[string]any{"NetworkMode": cmp.Or(container.network, "none")},
			"Mounts": []any{map[string]any{"Type": "bind", "Source": cmp.Or(container.folder, e.workspace), "Destination": "/workspace"}}})
	case action == "exec":
		answer(http.StatusCreated, map[string]any{"Id": "e1"})
	case action == "start", action == "stop":
		container.running = action == "start"
		w.WriteHeader(http.StatusNoContent)
	default:
		answer(http.StatusTeapot, map[string]any{"message": "unexpected " + r.Method + " " + path})
	}
}

type updateTest struct {
	*updateTestEngine
	s   *Server
	mux *http.ServeMux
}

func newUpdateTest(t *testing.T) *updateTest {
	t.Helper()
	tools.ConfigureRuntimePermissions(tools.RuntimePermissions{DockerEnabled: true})
	t.Cleanup(tools.ClearRuntimePermissionsForTest)
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	if err := s.DesktopService.Init(t.Context()); err != nil {
		t.Fatal(err)
	}
	workspace := s.DesktopService.Config().WorkspaceDir
	engine := &updateTestEngine{workspace: workspace, image: "sha256:old", registry: "sha256:new", pulling: make(chan struct{}),
		containers: map[string]*updateTestContainer{
			updateTestOldID:   {name: "aurago-code-studio", image: "sha256:old", running: true},
			updateTestOtherID: {name: "aurago-code-studio-2", image: "sha256:old", running: true},
		}}
	srv := httptest.NewServer(engine)
	t.Cleanup(srv.Close)
	s.Cfg.Docker.Host = "tcp://" + strings.TrimPrefix(srv.URL, "http://")
	svc, _, err := s.getDesktopService(t.Context()) // with the adapter for this engine
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = svc.Close()
		if s.DesktopService != nil { // other settings bring another one, and the shutdown none
			_ = s.DesktopService.Close()
		}
	})
	mux := http.NewServeMux()
	registerCodeStudioRoutes(mux, s)
	u := &updateTest{updateTestEngine: engine, s: s, mux: mux}
	t.Cleanup(func() { // no update outlives its test
		select {
		case <-engine.pulling:
		default:
			close(engine.pulling)
		}
		if s.DesktopService != nil {
			u.wait(t)
		}
	})
	return u
}

func (u *updateTest) call(t *testing.T, method, path string, want int) map[string]any {
	t.Helper()
	r := httptest.NewRequest(method, "/api/code-studio/"+path, nil)
	r.Header.Set("Origin", "http://"+r.Host)
	w := httptest.NewRecorder()
	u.mux.ServeHTTP(w, r)
	var answer map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &answer); err != nil || w.Code != want {
		t.Fatalf("%s %s = %d %s, want %d", method, path, w.Code, w.Body.String(), want)
	}
	return answer
}

// wait returns the update in GET /status after its end.
func (u *updateTest) wait(t *testing.T) map[string]any {
	t.Helper()
	var update map[string]any
	waitForTest(t, func() bool {
		update, _ = u.status(t)
		return update == nil || update["ended_at"] != nil
	}, "the update does not end")
	return update
}

func (u *updateTest) status(t *testing.T) (update map[string]any, available bool) {
	t.Helper()
	answer := u.call(t, http.MethodGet, "status", http.StatusOK)
	studio, _ := answer["code_studio"].(map[string]any)
	available, known := answer["update_available"].(bool)
	if !known || studio["image"] == "" {
		t.Fatalf("status = %v", answer)
	}
	update, _ = answer["update"].(map[string]any)
	return update, available
}

func (u *updateTest) want(t *testing.T, update map[string]any, state, code, message string) {
	t.Helper()
	text := func(name string) string { value, _ := update[name].(string); return value }
	if text("state") != state || text("code") != code || text("message_code") != message || text("started_at") == "" || (text("ended_at") == "") != (state == "loading") {
		t.Errorf("update = %v, want %s, %q, %q", update, state, code, message)
	}
}

func TestCodeStudioContainerUpdate(t *testing.T) {
	u := newUpdateTest(t)
	if update, available := u.status(t); update != nil || available {
		t.Errorf("before the first update: %v, available: %v", update, available)
	}
	answer := u.call(t, http.MethodPost, "container/update", http.StatusAccepted)
	u.want(t, answer["update"].(map[string]any), "loading", "", "")
	update, _ := u.status(t)
	u.want(t, update, "loading", "", "")
	if answer := u.call(t, http.MethodPost, "container/update", http.StatusConflict); answer["code"] != "container_busy" {
		t.Errorf("a second request: %v", answer)
	}
	close(u.pulling)
	u.want(t, u.wait(t), "done", "", "workspace_renewed")
	newID := updateTestNewID + "1"
	if want := []string{
		"POST /images/create?fromImage=ghcr.io%2Fantibyte%2Faurago-code-studio%3Alatest",
		"POST /containers/" + updateTestOldID + "/stop?t=10",
		"DELETE /containers/" + updateTestOldID + "?v=false&force=false",
		"POST /containers/create?name=aurago-code-studio",
		"POST /containers/" + newID + "/start",
	}; !reflect.DeepEqual(u.changes, want) {
		t.Errorf("changes:\n got %q\nwant %q", u.changes, want)
	}
	if other := u.containers[updateTestOtherID]; other == nil || !other.running {
		t.Error("another container was touched")
	}
	if id, err := u.s.DesktopService.CodeContainer().EnsureContainer(t.Context()); err != nil || id != newID {
		t.Errorf("the workspace uses %s: %v", id, err)
	}
	waitForTest(t, func() bool {
		u.s.dockerTerminalRuns.mu.Lock()
		defer u.s.dockerTerminalRuns.mu.Unlock()
		return len(u.s.dockerTerminalRuns.runs) == 0
	}, "the update keeps its admission")

	u.call(t, http.MethodPost, "container/update", http.StatusAccepted)
	u.want(t, u.wait(t), "done", "", "image_current")
	if len(u.changes) != 6 {
		t.Errorf("an up-to-date container was changed: %q", u.changes[5:])
	}
}

func waitForTest(t *testing.T, done func() bool, problem string) {
	t.Helper()
	for end := time.Now().Add(10 * time.Second); !done(); time.Sleep(10 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal(problem)
		}
	}
}

func TestCodeStudioContainerUpdateFails(t *testing.T) {
	for name, tc := range map[string]struct {
		prepare       func(*updateTest)
		during        func(*updateTest) // while the image is loaded
		code, message string
		changes       int
	}{
		"no download": {func(u *updateTest) { u.pullError = "dial tcp: no route to host" }, nil, "image_pull_failed", "workspace_unchanged", 1},
		"an unknown image that nobody built here": {func(u *updateTest) { u.pullError = "manifest unknown" }, nil, "image_pull_failed", "workspace_unchanged", 1},
		"a download without a result":             {func(u *updateTest) { u.registry = "" }, nil, "image_pull_failed", "workspace_unchanged", 1},
		"the desktop becomes read-only":           {nil, func(u *updateTest) { u.s.revokeDesktopRuns() }, "update_canceled", "workspace_unchanged", 1},
		"Docker is switched off":                  {nil, func(u *updateTest) { u.s.revokeDockerTerminals() }, "update_canceled", "workspace_unchanged", 1},
	} {
		t.Run(name, func(t *testing.T) {
			u := newUpdateTest(t)
			if tc.prepare != nil {
				tc.prepare(u)
			}
			u.call(t, http.MethodPost, "container/update", http.StatusAccepted)
			if tc.during != nil {
				tc.during(u)
			}
			close(u.pulling)
			u.want(t, u.wait(t), "failed", tc.code, tc.message)
			u.mu.Lock()
			if old := u.containers[updateTestOldID]; len(u.changes) > tc.changes || old == nil || !old.running {
				t.Errorf("something has ended: %q", u.changes)
			}
			u.pullError, u.registry = "", "sha256:new"
			u.mu.Unlock()
			u.call(t, http.MethodPost, "container/update", http.StatusAccepted)
			u.want(t, u.wait(t), "done", "", "workspace_renewed")
		})
	}
}

func TestCodeStudioUpdateAvailable(t *testing.T) {
	u := newUpdateTest(t)
	u.image = "sha256:newer" // loaded by something else
	if update, available := u.status(t); update != nil || !available || len(u.changes) > 0 {
		t.Errorf("update = %v, available = %v, changes = %q", update, available, u.changes)
	}
}

func TestCodeStudioContainerUpdateIsRefused(t *testing.T) {
	for name, tc := range map[string]struct {
		prepare func(*updateTest, *http.Request)
		status  int
		code    string
	}{
		"a read-only desktop":         {func(u *updateTest, _ *http.Request) { u.s.Cfg.VirtualDesktop.ReadOnly = true }, http.StatusForbidden, "desktop_readonly"},
		"Docker is off":               {func(u *updateTest, _ *http.Request) { u.s.Cfg.Docker.Enabled = false }, http.StatusServiceUnavailable, "docker_disabled"},
		"Docker is read-only":         {func(u *updateTest, _ *http.Request) { u.s.Cfg.Docker.ReadOnly = true }, http.StatusForbidden, "docker_readonly"},
		"Code Studio is off":          {func(u *updateTest, _ *http.Request) { u.s.Cfg.VirtualDesktop.CodeStudio.Enabled = false }, http.StatusForbidden, "code_studio_disabled"},
		"a workspace on another host": {func(_ *updateTest, r *http.Request) { r.Header.Set(codeStudioWorkspaceHeader, "ws1") }, http.StatusConflict, "local_only"},
		"a question":                  {func(_ *updateTest, r *http.Request) { r.Method = http.MethodGet }, http.StatusMethodNotAllowed, "method_not_allowed"},
	} {
		t.Run(name, func(t *testing.T) {
			u := newUpdateTest(t)
			r := httptest.NewRequest(http.MethodPost, "/api/code-studio/container/update", nil)
			r.Header.Set("Origin", "http://"+r.Host)
			tc.prepare(u, r)
			w := httptest.NewRecorder()
			u.mux.ServeHTTP(w, r)
			if w.Code != tc.status || !strings.Contains(w.Body.String(), `"code":"`+tc.code+`"`) {
				t.Errorf("got %d %s, want %d %s", w.Code, w.Body.String(), tc.status, tc.code)
			}
			if update, _ := u.status(t); update != nil || len(u.changes) > 0 {
				t.Errorf("an update has started: %q", u.changes)
			}
		})
	}
}

// Like publishing an app it needs more than the right to write.
func TestCodeStudioContainerUpdateNeedsAdmin(t *testing.T) {
	s, read, write := testDesktopPermissionServer(t)
	s.Cfg.VirtualDesktop.CodeStudio.Enabled = true
	admin, _, err := s.TokenManager.Create("desktop admin", []string{desktopScopeAdmin}, nil)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	registerCodeStudioRoutes(mux, s)
	for name, tc := range map[string]struct {
		token  string
		status int
		text   string
	}{
		"no login": {"", http.StatusUnauthorized, "unauthorized"},
		"read":     {read, http.StatusForbidden, "desktop_scope_required"},
		"write":    {write, http.StatusForbidden, "desktop_scope_required"},
		"admin":    {admin, http.StatusServiceUnavailable, "disabled"}, // behind the gate: this server has no desktop
	} {
		r := httptest.NewRequest(http.MethodPost, "/api/code-studio/container/update", nil)
		if tc.token != "" {
			r.Header.Set("Authorization", "Bearer "+tc.token)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != tc.status || !strings.Contains(w.Body.String(), tc.text) {
			t.Errorf("%s = %d %s, want %d %s", name, w.Code, w.Body.String(), tc.status, tc.text)
		}
	}
}

func TestCodeStudioDockerAdapterRemovesOnlyByFullID(t *testing.T) {
	u := newUpdateTest(t)
	adapter := codeStudioDockerAdapter{logger: u.s.Logger}
	srv := httptest.NewServer(u.updateTestEngine)
	defer srv.Close()
	adapter.cfg.Host = "tcp://" + strings.TrimPrefix(srv.URL, "http://")
	for _, id := range []string{"", "aurago-code-studio", updateTestOldID[:12], updateTestOldID + "?force=true", strings.ToUpper(updateTestOldID)} {
		if err := adapter.RemoveContainer(t.Context(), id); err == nil {
			t.Errorf("%q was removed", id)
		}
	}
	if len(u.changes) > 0 {
		t.Errorf("the engine got %q", u.changes)
	}
	if err := adapter.RemoveContainer(t.Context(), updateTestOldID); err == nil || u.containers[updateTestOldID] == nil {
		t.Errorf("a running container was removed: %v", err)
	}
	if err := adapter.RemoveContainer(t.Context(), strings.Repeat("f", 64)); err != nil {
		t.Errorf("a container that is gone: %v", err)
	}
	for _, image := range []string{legacyLocalCodeStudioImage, runtimeFallbackCodeStudioImage} {
		if err := adapter.PullImage(t.Context(), image); err == nil || !strings.Contains(err.Error(), desktop.ErrCodeImageNotInRegistry.Error()) {
			t.Errorf("%s = %v", image, err)
		}
	}
	if len(u.changes) != 2 { // the two removals above
		t.Errorf("a registry was asked for an image of AuraGo: %q", u.changes)
	}
	close(u.pulling)
	for image, want := range map[string]string{"localhost:5000/studio": "localhost%3A5000%2Fstudio%3Alatest", "studio:1": "studio%3A1", "studio@sha256:1": "studio%40sha256%3A1"} {
		if err := adapter.PullImage(t.Context(), image); err != nil {
			t.Fatal(err)
		}
		if got := u.changes[len(u.changes)-1]; got != "POST /images/create?fromImage="+want {
			t.Errorf("%s: %s", image, got)
		}
	}
}
