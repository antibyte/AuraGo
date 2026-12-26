package server

import (
	"bytes"
	"context"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"

	"github.com/gorilla/websocket"
)

const startTestPull = "POST /images/create?fromImage=ghcr.io%2Fantibyte%2Faurago-code-studio%3Alatest"

// startTestStates are the containers that a page can find.
var startTestStates = map[string]func(*updateTestEngine){
	"running":          func(*updateTestEngine) {},
	"stopped":          func(e *updateTestEngine) { e.containers[updateTestOldID].running = false },
	"missing":          func(e *updateTestEngine) { delete(e.containers, updateTestOldID) },
	"network":          func(e *updateTestEngine) { e.containers[updateTestOldID].network = "bridge" },
	"workspace_folder": func(e *updateTestEngine) { e.containers[updateTestOldID].folder = "/opt/aurago/code-studio-workspace" },
}

// newStartTest is AuraGo right after its own start, with the container in one of the states.
func newStartTest(t *testing.T, state string) *updateTest {
	u := newUpdateTest(t)
	startTestStates[state](u.updateTestEngine)
	return u
}

func (u *updateTest) send(method, path, body string, header http.Header) *httptest.ResponseRecorder {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	r := httptest.NewRequestWithContext(ctx, method, "/api/code-studio/"+path, bytes.NewReader([]byte(body)))
	r.Header.Set("Origin", "http://"+r.Host)
	for name := range header {
		r.Header.Set(name, header.Get(name))
	}
	w := httptest.NewRecorder()
	u.mux.ServeHTTP(w, r)
	return w
}

func (u *updateTest) refused(t *testing.T, what string, w *httptest.ResponseRecorder, status int, code, reason string) {
	t.Helper()
	var answer map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &answer)
	if got, _ := answer["reason"].(string); w.Code != status || answer["code"] != code || got != reason {
		t.Errorf("%s = %d %s, want %d %s %q", what, w.Code, w.Body.String(), status, code, reason)
	}
}

func (u *updateTest) seen() (changes []string, prepared int) {
	u.mu.Lock()
	defer u.mu.Unlock()
	return slices.Clone(u.changes), u.prepared
}

// Whoever only looks changes nothing: every page can lead a browser to an address.
func TestCodeStudioReadsChangeNothing(t *testing.T) {
	always := []string{"status", "ports", "runs"} // these answer without a container
	reads := []string{"files", "files/list", "file?path=/workspace/a.go", "download?path=/workspace/a.go", "search?q=x", "tools", "git/status", "git/diff",
		"git/branch", "git/log", "git/show?hash=0123456789012345678901234567890123456789", "git/blame?path=/workspace/a.go", "git/graph", "git/operation", "git/file?ref=HEAD&path=a.go",
		"git/remote", "git/tag", "git/repositories", "git/stash"}
	for state, refusal := range map[string]string{"running": "", "stopped": "", "missing": "container_not_running",
		"network": "container_replace_needed", "workspace_folder": "container_replace_needed"} {
		t.Run(state, func(t *testing.T) {
			u := newStartTest(t, state)
			close(u.pulling)
			before := maps.Clone(u.containers)
			for _, path := range always {
				if w := u.send(http.MethodGet, path, "", nil); w.Code != http.StatusOK {
					t.Errorf("GET %s = %d %s", path, w.Code, w.Body.String())
				}
			}
			for _, path := range reads {
				w := u.send(http.MethodGet, path, "", nil)
				if refusal != "" {
					u.refused(t, "GET "+path, w, http.StatusConflict, refusal, state)
				} else if strings.Contains(w.Body.String(), "container_") {
					t.Errorf("GET %s = %d %s", path, w.Code, w.Body.String())
				}
			}
			u.refused(t, "GET debug/source", u.send(http.MethodGet, "debug/source?session="+dapTestID(1)+"&path=/usr/x.go", "", nil), http.StatusNotFound, "debug_session_unknown", "")
			// What a foreign page can send. It cannot read the answer, but must not set anything off.
			foreign := http.Header{"Origin": {"http://evil.example"}, "Connection": {"Upgrade"}, "Upgrade": {"websocket"},
				"Sec-Websocket-Version": {"13"}, "Sec-Websocket-Key": {"x3JJHMbDL1EzLkh9GBhXDw=="}}
			for _, path := range []string{"files", "git/status", "terminal", "lsp?lang=go", "dap?adapter=go"} {
				u.send(http.MethodGet, path, "", foreign)
			}
			var want []string
			if state == "stopped" {
				want = []string{"POST /containers/" + updateTestOldID[:12] + "/start"}
			}
			if changes, prepared := u.seen(); !slices.Equal(changes, want) || prepared > 0 || !maps.Equal(u.containers, before) {
				t.Errorf("reading has changed something: %q, %d times in the workspace", changes, prepared)
			}
		})
	}
}

// Saving and running may create the container, but never replace it.
func TestCodeStudioUseNeverReplacesTheContainer(t *testing.T) {
	for _, state := range []string{"network", "workspace_folder", "missing"} {
		t.Run(state, func(t *testing.T) {
			u := newStartTest(t, state)
			close(u.pulling)
			srv := httptest.NewServer(u.mux)
			defer srv.Close()
			conn, answer, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(srv.URL, "http")+"/api/code-studio/terminal", http.Header{"Origin": {srv.URL}})
			if err == nil {
				_ = conn.Close()
			}
			if state == "missing" {
				if err != nil {
					t.Errorf("the terminal did not get a container: %v", err)
				}
				if want := []string{startTestPull, "POST /containers/create?name=aurago-code-studio", "POST /containers/" + updateTestNewID + "1/start"}; !slices.Equal(u.changes[:min(3, len(u.changes))], want) {
					t.Errorf("changes = %q", u.changes)
				}
				return
			}
			if err == nil || answer == nil || answer.StatusCode != http.StatusConflict {
				t.Errorf("the terminal opened: %v", err)
			}
			for path, body := range map[string]string{"exec": `{"command":"ls"}`, "runs": `{"command":"ls"}`, "git/init": `{}`} {
				u.refused(t, path, u.send(http.MethodPost, path, body, nil), http.StatusConflict, "container_replace_needed", state)
			}
			u.refused(t, "saving", u.send(http.MethodPut, "file", `{"path":"/workspace/a.go","content":""}`, nil), http.StatusConflict, "container_replace_needed", state)
			if changes, _ := u.seen(); len(changes) > 0 {
				t.Errorf("changes = %q", changes)
			}
		})
	}
}

func (u *updateTest) started(t *testing.T) map[string]any {
	t.Helper()
	var start map[string]any
	waitForTest(t, func() bool {
		start, _ = u.call(t, http.MethodGet, "status", http.StatusOK)["start"].(map[string]any)
		return start["ended_at"] != nil
	}, "the start does not end")
	return start
}

// loading waits until the page hears that the image comes.
func (u *updateTest) loading(t *testing.T) {
	t.Helper()
	waitForTest(t, func() bool {
		start, _ := u.call(t, http.MethodGet, "status", http.StatusOK)["start"].(map[string]any)
		return start["state"] == "loading"
	}, "the image does not load")
}

func (u *updateTest) startNeeded(t *testing.T) string {
	t.Helper()
	studio, _ := u.call(t, http.MethodGet, "status", http.StatusOK)["code_studio"].(map[string]any)
	needed, ok := studio["start_needed"].(string)
	if !ok {
		t.Fatalf("status = %v", studio)
	}
	return needed
}

func TestCodeStudioStart(t *testing.T) {
	created := []string{"POST /containers/create?name=aurago-code-studio", "POST /containers/" + updateTestNewID + "1/start"}
	replaced := append([]string{"POST /containers/" + updateTestOldID + "/stop?t=10", "DELETE /containers/" + updateTestOldID + "?v=false&force=false"}, created...)
	for name, tc := range map[string]struct {
		state, body string
		readOnly    bool
		job         bool
		changes     []string
	}{
		"it runs":                      {state: "running"},
		"it runs, no body":             {state: "running", body: " "},
		"it stands still":              {state: "stopped", changes: []string{"POST /containers/" + updateTestOldID[:12] + "/start"}},
		"it fits, although agreed":     {state: "stopped", body: `{"replace":true}`, changes: []string{"POST /containers/" + updateTestOldID[:12] + "/start"}},
		"none":                         {state: "missing", job: true, changes: append([]string{startTestPull}, created...)},
		"none, in a read-only desktop": {state: "missing", readOnly: true, job: true, changes: append([]string{startTestPull}, created...)},
		"another network, agreed":      {state: "network", body: `{"replace":true}`, job: true, changes: replaced},
		"another folder, agreed":       {state: "workspace_folder", body: `{"replace":true}`, job: true, changes: replaced},
	} {
		t.Run(name, func(t *testing.T) {
			u := newStartTest(t, tc.state)
			u.s.Cfg.VirtualDesktop.ReadOnly = tc.readOnly
			if tc.body == "" {
				tc.body = `{"replace":false}`
			}
			if needed := u.startNeeded(t); needed != tc.state && (tc.state != "running" || needed != "") {
				t.Errorf("start_needed = %q", needed)
			}
			w := u.send(http.MethodPost, "start", strings.TrimSpace(tc.body), nil)
			want := `{"running":true,"start":null,"status":"ok"}`
			if tc.job {
				want = `{"running":false,"start":{"state":"starting","started_at":"`
			}
			if !strings.HasPrefix(w.Body.String(), want) || (w.Code == http.StatusAccepted) != tc.job {
				t.Fatalf("start = %d %s", w.Code, w.Body.String())
			}
			if tc.job {
				if tc.state == "missing" { // the image loads, and somebody opens another window
					u.loading(t)
					if w := u.send(http.MethodPost, "start", "", nil); w.Code != http.StatusAccepted {
						t.Errorf("the second window: %d %s", w.Code, w.Body.String())
					}
					u.refused(t, "reading", u.send(http.MethodGet, "files", "", nil), http.StatusConflict, "container_not_running", "missing")
				}
				close(u.pulling)
				u.want(t, u.started(t), "done", "", "workspace_started")
			}
			changes, prepared := u.seen()
			steps := 2 // the rights in the workspace, and the examples
			if tc.readOnly {
				steps = 1
			}
			if !reflect.DeepEqual(changes, tc.changes) || prepared != steps || u.startNeeded(t) != "" {
				t.Errorf("changes = %q, want %q; prepared %d times, start_needed %q", changes, tc.changes, prepared, u.startNeeded(t))
			}
			if w := u.send(http.MethodPost, "start", "", nil); w.Code != http.StatusOK {
				t.Errorf("once more: %d %s", w.Code, w.Body.String())
			}
			if again, _ := u.seen(); len(again) != len(changes) {
				t.Errorf("a second start changed something: %q", again)
			}
		})
	}
}

// The network is allowed while a page works in the container. That goes on as before, but Git would look for a server in vain.
func TestCodeStudioNetworkForAContainerInUse(t *testing.T) {
	u := newStartTest(t, "running")
	close(u.pulling)
	works := func(when string) {
		t.Helper()
		if w := u.send(http.MethodGet, "files", "", nil); strings.Contains(w.Body.String(), "container_") {
			t.Errorf("%s: files = %d %s", when, w.Code, w.Body)
		}
	}
	clone := func(code string) {
		t.Helper()
		u.refused(t, "clone", u.send(http.MethodPost, "clone", `{"url":"https://example.invalid/a"}`, nil), http.StatusConflict, code, "")
	}
	works("at first")
	clone("network_disabled")
	configureServer(u.s, func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.AllowNetwork = true })
	u.mu.Lock()
	u.network = "bridge" // what a new container has to ask for
	u.mu.Unlock()
	works("with the new setting")
	clone("network_not_yet")
	u.refused(t, "a start without the word of the user", u.send(http.MethodPost, "start", "", nil), http.StatusConflict, "container_replace_needed", "network")
	if changes, _ := u.seen(); len(changes) > 0 {
		t.Fatalf("changes = %q", changes)
	}

	if w := u.send(http.MethodPost, "start", `{"replace":true}`, nil); w.Code != http.StatusAccepted {
		t.Fatalf("start = %d %s", w.Code, w.Body)
	}
	u.want(t, u.started(t), "done", "", "workspace_started")
	want := []string{"POST /containers/" + updateTestOldID + "/stop?t=10", "DELETE /containers/" + updateTestOldID + "?v=false&force=false",
		"POST /containers/create?name=aurago-code-studio", "POST /containers/" + updateTestNewID + "1/start"}
	if changes, _ := u.seen(); !slices.Equal(changes, want) || u.startNeeded(t) != "" {
		t.Errorf("changes = %q, want %q; start_needed %q", changes, want, u.startNeeded(t))
	}
	works("in the new container")
}

func TestCodeStudioStartIsRefused(t *testing.T) {
	for name, tc := range map[string]struct {
		state, body  string
		prepare      func(*updateTest, http.Header)
		status       int
		code, reason string
	}{
		"another network": {"network", "", nil, http.StatusConflict, "container_replace_needed", "network"},
		"another folder":  {"workspace_folder", "", nil, http.StatusConflict, "container_replace_needed", "workspace_folder"},
		"replacing in a read-only desktop": {"network", `{"replace":true}`, func(u *updateTest, _ http.Header) { u.s.Cfg.VirtualDesktop.ReadOnly = true },
			http.StatusForbidden, "desktop_readonly", ""},
		"Docker is off":       {"missing", "", func(u *updateTest, _ http.Header) { u.s.Cfg.Docker.Enabled = false }, http.StatusServiceUnavailable, "docker_disabled", ""},
		"Docker is read-only": {"missing", "", func(u *updateTest, _ http.Header) { u.s.Cfg.Docker.ReadOnly = true }, http.StatusForbidden, "docker_readonly", ""},
		"Code Studio is off": {"missing", "", func(u *updateTest, _ http.Header) { u.s.Cfg.VirtualDesktop.CodeStudio.Enabled = false },
			http.StatusForbidden, "code_studio_disabled", ""},
		"a workspace on another host": {"missing", "", func(_ *updateTest, h http.Header) { h.Set(codeStudioWorkspaceHeader, "ws1") }, http.StatusConflict, "local_only", ""},
		"no JSON":                     {"missing", "{", nil, http.StatusBadRequest, "invalid_json", ""},
	} {
		t.Run(name, func(t *testing.T) {
			u := newStartTest(t, tc.state)
			header := http.Header{}
			if tc.prepare != nil {
				tc.prepare(u, header)
			}
			u.refused(t, "start", u.send(http.MethodPost, "start", tc.body, header), tc.status, tc.code, tc.reason)
			if changes, _ := u.seen(); len(changes) > 0 || u.call(t, http.MethodGet, "status", http.StatusOK)["start"] != nil {
				t.Errorf("something has started: %q", changes)
			}
		})
	}
}

func TestCodeStudioStartFails(t *testing.T) {
	for name, tc := range map[string]struct {
		during        func(*updateTest)
		code, message string
	}{
		"no download":            {func(u *updateTest) { u.pullError, u.image = "dial tcp 10.0.0.7:443: no route to host", "" }, "image_pull_failed", "workspace_unchanged"},
		"the settings change":    {func(u *updateTest) { u.s.revokeDesktopRuns() }, "start_canceled", "workspace_unchanged"},
		"Docker is switched off": {func(u *updateTest) { u.s.revokeDockerTerminals() }, "start_canceled", "workspace_unchanged"},
	} {
		t.Run(name, func(t *testing.T) {
			u := newStartTest(t, "missing")
			if name == "no download" {
				tc.during(u)
			}
			if w := u.send(http.MethodPost, "start", "", nil); w.Code != http.StatusAccepted {
				t.Fatalf("start = %d %s", w.Code, w.Body.String())
			}
			u.loading(t)
			u.refused(t, "an update meanwhile", u.send(http.MethodPost, "container/update", "", nil), http.StatusConflict, "container_busy", "")
			if name != "no download" {
				tc.during(u)
			}
			close(u.pulling)
			start := u.started(t)
			u.want(t, start, "failed", tc.code, tc.message)
			if text, _ := json.Marshal(start); strings.Contains(string(text), "10.0.0.7") {
				t.Errorf("the page got what Docker said: %s", text)
			}
			u.mu.Lock()
			u.pullError, u.image = "", "sha256:new"
			u.mu.Unlock()
			if w := u.send(http.MethodPost, "start", "", nil); w.Code != http.StatusAccepted {
				t.Fatalf("another try = %d %s", w.Code, w.Body.String())
			}
			u.want(t, u.started(t), "done", "", "workspace_started")
		})
	}
}

// Whoever may write may open the workspace, but replacing the container needs what an update needs.
func TestCodeStudioStartNeedsAdminToReplace(t *testing.T) {
	s, _, write := testDesktopPermissionServer(t)
	s.Cfg.VirtualDesktop.CodeStudio.Enabled = true
	mux := http.NewServeMux()
	registerCodeStudioRoutes(mux, s)
	for body, status := range map[string]int{`{}`: http.StatusServiceUnavailable, `{"replace":true}`: http.StatusForbidden} { // this server has no desktop
		r := httptest.NewRequest(http.MethodPost, "/api/code-studio/start", strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+write)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != status {
			t.Errorf("%s = %d %s, want %d", body, w.Code, w.Body.String(), status)
		}
	}
}

// During an update nobody waits in silence, and whoever has left does not wait at all.
func TestCodeStudioAnswersDuringAnUpdate(t *testing.T) {
	u := newUpdateTest(t)
	close(u.pulling)
	ending, end := make(chan struct{}, 10), make(chan struct{})
	u.stopping = func() {
		ending <- struct{}{}
		<-end
	}
	u.call(t, http.MethodPost, "container/update", http.StatusAccepted)
	<-ending
	u.refused(t, "the tools", u.send(http.MethodGet, "tools", "", nil), http.StatusConflict, "container_not_running", "busy")
	if needed := u.startNeeded(t); needed != "busy" {
		t.Errorf("start_needed = %q", needed)
	}
	began := time.Now()
	u.refused(t, "a file", u.send(http.MethodGet, "files", "", nil), http.StatusConflict, "container_not_running", "busy")
	if waited := time.Since(began); waited > 20*time.Second {
		t.Errorf("the page waited %v", waited)
	}
	close(end)
	u.want(t, u.wait(t), "done", "", "workspace_renewed")
}
