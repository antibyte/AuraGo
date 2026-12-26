package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/desktop"
)

// runTestEvents subscribes to the desktop events of env.
func runTestEvents(t *testing.T, env *runTestServer) func() string {
	t.Helper()
	env.DesktopMu.Lock()
	env.DesktopHub = desktop.NewHub(1)
	events, leave, err := env.DesktopHub.Subscribe()
	env.DesktopMu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(leave)
	return func() string {
		t.Helper()
		select {
		case event := <-events:
			payload, err := json.Marshal(event.Payload)
			if err != nil || event.Type != "code_studio_run" || event.ID == "" || event.CreatedAt.IsZero() {
				t.Fatalf("event = %+v, %v", event, err)
			}
			return string(payload)
		case <-time.After(10 * time.Second):
			t.Fatal("no event came")
			return ""
		}
	}
}

func TestCodeStudioRunEntry(t *testing.T) {
	env := newRunTestServer(t)
	mark := `orbit|run:dev "ü" ` + strings.Repeat("ü", 182)
	body, err := json.Marshal(map[string]any{"command": "true", "kind": "clone", "entry": mark, "dir": "chosen/by/the/page"})
	if err != nil {
		t.Fatal(err)
	}
	run, p := env.start(t, string(body))
	if hello := env.stream(t, run.ID, "0").until(t, "hello"); run.Entry != mark || hello.Run.Entry != mark {
		t.Errorf("entry = %q, in the stream %q", run.Entry, hello.Run.Entry)
	}
	p.finish(0, nil)
	if list := env.list(t); len(list) != 1 || list[0].Entry != mark || list[0].Dir != "" {
		t.Errorf("list = %+v", list)
	}
	if status, answer := env.call(t, http.MethodPost, "", `{"command":"true"}`); status != http.StatusCreated || !strings.Contains(answer, `"entry":""`) || strings.Contains(answer, `"dir"`) {
		t.Errorf("a run without an entry = %d %s", status, answer)
	}
	env.docker.next(t).finish(0, nil)
	for what, entry := range map[string]string{"too long": mark + "x", "a line end": "dev\n", "a zero byte": "a\x00b", "a C1 character": "a\u0085b"} {
		body, _ := json.Marshal(map[string]string{"command": "true", "entry": entry})
		if status, answer := env.call(t, http.MethodPost, "", string(body)); status != http.StatusBadRequest || !strings.Contains(answer, `"code":"invalid_entry"`) {
			t.Errorf("%s = %d %s", what, status, answer)
		}
	}
	if len(env.docker.started) > 0 || strings.Contains(env.log.text(), "orbit") {
		t.Errorf("%d programs of refused runs, log:\n%s", len(env.docker.started), env.log.text())
	}
}

func TestCodeStudioRunEvents(t *testing.T) {
	env := newRunTestServer(t)
	next := runTestEvents(t, env)
	run, p := env.start(t, `{"name":"secret name","kind":"test","command":"npm test","cwd":"/workspace/web"}`)
	want := func(id, kind, state, code, reason string) string {
		return fmt.Sprintf(`{"workspace":"local","id":%q,"kind":%q,"state":%q,"exit_code":%s,"reason_code":%q}`, id, kind, state, code, reason)
	}
	if got := next(); got != want(run.ID, "test", "running", "null", "") {
		t.Errorf("start = %s", got)
	}
	p.finish(3, nil)
	if got := next(); got != want(run.ID, "test", "exited", "3", "") {
		t.Errorf("end = %s", got)
	}
	if list := env.list(t); list[0].State != "exited" {
		t.Errorf("the list was older than the event: %+v", list[0])
	}
	env.docker.set(func() {
		env.docker.startErr = codeStudioRefusedStart(codeStudioCodeStartRefused, "The workspace could not start the program.", "", errors.New("detail"))
	})
	if status, answer := env.call(t, http.MethodPost, "", `{"command":"ls"}`); status != http.StatusCreated {
		t.Fatalf("refused start = %d %s", status, answer)
	}
	if got := next(); got != want(env.list(t)[0].ID, "run", "failed", "null", "start_refused") {
		t.Errorf("a program that never ran = %s", got)
	}
}

func TestCodeStudioRunEventsAreFew(t *testing.T) {
	var mu sync.Mutex
	var sent []codeStudioRunEvent
	events := codeStudioRunEvents{send: func(event codeStudioRunEvent) {
		mu.Lock()
		defer mu.Unlock()
		sent = append(sent, event)
	}}
	count := func() int { mu.Lock(); defer mu.Unlock(); return len(sent) }
	began := time.Now()
	for i := range 500 {
		run := codeStudioRun{ID: fmt.Sprint(i), Workspace: "local", Kind: "run", State: "running"}
		events.note(run)
		run.State = "exited"
		events.note(run)
	}
	waitCodeStudioLSP(t, "the last event", func() bool { mu.Lock(); defer mu.Unlock(); return len(sent) > 0 && sent[len(sent)-1].ID == "499" })
	most := codeStudioRunEventBurst + int(time.Since(began)/codeStudioRunEventInterval) + 1
	if n := count(); n > most || n < codeStudioRunEventsWaiting {
		t.Errorf("%d events of 500 runs, want at most %d", n, most)
	}
	last, states := -1, map[string]string{}
	for _, event := range sent {
		var id int
		_, _ = fmt.Sscan(event.ID, &id)
		if id < last || states[event.ID] == "exited" {
			t.Errorf("event of run %d after one of run %d", id, last)
		}
		last, states[event.ID] = id, event.State
	}
	if states["499"] != "exited" {
		t.Error("the last run has not ended for the desktop")
	}
	events.note(codeStudioRun{ID: "open"})
	events.close()
	events.note(codeStudioRun{ID: "late"})
	before := count()
	time.Sleep(2 * codeStudioRunEventInterval)
	if n := count(); n > before {
		t.Errorf("%d events after the end", n-before)
	}
}

func TestCodeStudioRunEventsStayWithTheirReaders(t *testing.T) {
	s, readToken, _ := testDesktopPermissionServer(t)
	admin, _, err := s.TokenManager.Create("admin", []string{desktopScopeAdmin}, nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		who, token, workspace string
		want                  bool
	}{
		{"a read token", readToken, "local", true},
		{"a read token", readToken, "ws-1", false},
		{"an admin token", admin, "ws-1", true},
		{"a session", "", "ws-1", true},
	} {
		r := httptest.NewRequest(http.MethodGet, "/api/desktop/ws", nil)
		if tc.token != "" {
			r.Header.Set("Authorization", "Bearer "+tc.token)
		}
		event := desktop.Event{Type: codeStudioRunEventType, Payload: codeStudioRunEvent{Workspace: tc.workspace, ID: "r"}}
		if _, passed := filterDesktopEvent(s, r, event); passed != tc.want {
			t.Errorf("%s and the workspace %s: passed = %v", tc.who, tc.workspace, passed)
		}
	}
	if validRouteBearer(s, readToken, "/events", http.MethodGet) {
		t.Error("the event stream, which has no filter, accepts a token")
	}
}
