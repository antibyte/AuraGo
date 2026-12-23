package server

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"

	"aurago/internal/tools"
)

// envTestEngine is a Docker Engine that knows containers by their environment. It notes
// every exec and refuses it, because these tests ask only what it would have started.
type envTestEngine struct {
	mu       sync.Mutex
	env      map[string][]string
	inspects int
	execs    []map[string]any
}

func (e *envTestEngine) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	e.mu.Lock()
	defer e.mu.Unlock()
	_, path, _ := strings.Cut(r.URL.Path, "/containers/")
	id, action, _ := strings.Cut(path, "/")
	switch {
	case r.URL.Path == "/version":
		_, _ = io.WriteString(w, `{"ApiVersion":"1.45"}`)
	case r.Method == http.MethodPost && action == "exec":
		var exec map[string]any
		_ = json.NewDecoder(r.Body).Decode(&exec)
		e.execs = append(e.execs, exec)
		http.Error(w, `{"message":"not here"}`, http.StatusConflict)
	case action == "json" && e.env[id] != nil:
		e.inspects++
		_ = json.NewEncoder(w).Encode(map[string]any{"Id": id, "Config": map[string]any{"Env": e.env[id]}})
	default:
		http.Error(w, `{"message":"no such container"}`, http.StatusNotFound)
	}
}

func TestCodeStudioProcessesFindRustInAnOldContainer(t *testing.T) {
	tools.ConfigureRuntimePermissions(tools.RuntimePermissions{DockerEnabled: true})
	t.Cleanup(tools.ClearRuntimePermissionsForTest)
	engine := &envTestEngine{env: map[string][]string{
		"old": {"HOME=/home/developer", "CARGO_HOME=/usr/local/cargo", "PATH=/usr/local/go/bin:/usr/bin"},
		"new": {"CARGO_HOME=/home/developer/.cargo", "RUSTUP_HOME=/home/developer/.rustup", "PATH=/usr/bin:/home/developer/.cargo/bin"},
	}}
	srv := httptest.NewServer(engine)
	defer srv.Close()
	adapter := codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: "tcp://" + strings.TrimPrefix(srv.URL, "http://")}}
	tag, err := newCodeStudioProcessTag(codeStudioProcessRun)
	if err != nil {
		t.Fatal(err)
	}
	start := func(own ...string) func(id string) error {
		return func(id string) error {
			_, err := adapter.StartProcess(t.Context(), id, codeStudioProcessSpec{Argv: []string{"cargo", "test"}, Cwd: "/workspace", Env: own, Tag: tag.String()})
			return err
		}
	}
	ways := []struct {
		name  string
		start func(id string) error
		path  string // in the old container
	}{
		{"a command", func(id string) error { _, err := adapter.Exec(t.Context(), id, []string{"cargo"}, 0); return err }, "/usr/local/go/bin:/usr/bin:/home/developer/.cargo/bin"},
		{"a command with input", func(id string) error {
			_, err := adapter.ExecWithStdin(t.Context(), id, []string{"cargo"}, nil, 0)
			return err
		}, "/usr/local/go/bin:/usr/bin:/home/developer/.cargo/bin"},
		{"a language server", func(id string) error { _, err := adapter.StartLSP(t.Context(), id, []string{"gopls"}, "n"); return err }, "/usr/local/go/bin:/usr/bin:/home/developer/.cargo/bin"},
		{"the terminal", func(id string) error {
			_, err := startCodeStudioTerminalSession(t.Context(), adapter.cfg, id, []string{"/bin/bash"})
			return err
		}, "/usr/local/go/bin:/usr/bin:/home/developer/.cargo/bin"},
		{"a run", start(), "/usr/local/go/bin:/usr/bin:/home/developer/.cargo/bin"},
		{"a run with its own PATH", start("PATH=/mine"), "/mine"},
		// AuraGo looks at the image and at other containers this way.
		{"a command of AuraGo", func(id string) error {
			_, err := adapter.ExecContainer(t.Context(), id, []string{"sh"}, "", 0)
			return err
		}, ""},
	}
	for _, id := range []string{"old", "new", "gone"} {
		before := engine.inspects
		for _, way := range ways {
			if err := way.start(id); err == nil {
				t.Fatalf("%s in %s: the engine refuses every exec", way.name, id)
			}
			env := map[string]string{}
			given, _ := engine.execs[len(engine.execs)-1]["Env"].([]any)
			for _, entry := range given {
				name, value, _ := strings.Cut(entry.(string), "=")
				if _, twice := env[name]; twice {
					t.Errorf("%s in %s: %s comes twice", way.name, id, name)
				}
				env[name] = value
			}
			path, cargo := way.path, "/home/developer/.cargo"
			if id != "old" && path != "/mine" {
				path = "" // it is in the container, or nobody knows
			}
			if id != "old" || way.path == "" {
				cargo = ""
			}
			if env["PATH"] != path || env["CARGO_HOME"] != cargo {
				t.Errorf("%s in %s: PATH = %q, CARGO_HOME = %q, want %q and %q", way.name, id, env["PATH"], env["CARGO_HOME"], path, cargo)
			}
		}
		if n := engine.inspects - before; id != "gone" && n != 1 {
			t.Errorf("%d looks at the container %s, want one", n, id)
		}
	}
}

func TestJoinCodeStudioEnv(t *testing.T) {
	got := joinCodeStudioEnv([]string{"A=1", "PATH=/bin", "AB=2"}, []string{"PATH=/mine", "AB="})
	if want := []string{"A=1", "PATH=/mine", "AB="}; !slices.Equal(got, want) {
		t.Errorf("got %q, want %q", got, want)
	}
}
