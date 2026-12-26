package server

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/tools"
)

// processTestEngine is a Docker Engine that hands the stream of every exec to the test.
type processTestEngine struct {
	streams chan *processTestExec // never closed: serve may still send
	done    chan struct{}         // closed when the test is over

	mu        sync.Mutex
	execs     []*processTestExec
	container codeStudioContainerState
	end       string // output of the end script
}

type processTestExec struct {
	Cmd         []string
	Env         []string
	Tty         bool
	User        string
	WorkingDir  string
	ConsoleSize []int

	id      string
	conn    io.ReadWriteCloser
	reader  *bufio.Reader
	resizes []string
	state   codeStudioExecState
}

func newProcessTestEngine(t *testing.T) (*processTestEngine, codeStudioDockerAdapter) {
	e := &processTestEngine{streams: make(chan *processTestExec, 4), done: make(chan struct{}), end: "0\n",
		container: codeStudioContainerState{Running: true, StartedAt: "2026-01-01T00:00:00Z"}}
	host := newContainerDockerAPI(t, e.serve)
	// After the cleanups of the test and before the server closes.
	t.Cleanup(func() { close(e.done) })
	return e, codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: host}}
}

// next returns the next exec, or nil when the test is over.
func (e *processTestEngine) next() *processTestExec {
	select {
	case x := <-e.streams:
		return x
	case <-e.done:
		return nil
	}
}

func (e *processTestEngine) serve(w http.ResponseWriter, r *http.Request) {
	e.mu.Lock()
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")[1:] // without the version
	switch {
	case parts[0] == "containers" && parts[2] == "exec":
		x := &processTestExec{id: fmt.Sprint("e", len(e.execs)), state: codeStudioExecState{Running: true}}
		if err := json.NewDecoder(r.Body).Decode(x); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			break
		}
		e.execs = append(e.execs, x)
		w.WriteHeader(http.StatusCreated)
		_, _ = fmt.Fprintf(w, `{"Id":%q}`, x.id)
	case parts[0] == "containers":
		_ = json.NewEncoder(w).Encode(map[string]any{"State": e.container})
	case parts[0] == "exec":
		x := e.execs[slices.IndexFunc(e.execs, func(x *processTestExec) bool { return x.id == parts[1] })]
		switch parts[2] {
		case "json":
			_ = json.NewEncoder(w).Encode(x.state)
		case "resize":
			x.resizes = append(x.resizes, r.URL.Query().Get("w")+"x"+r.URL.Query().Get("h"))
		case "start":
			_, _ = io.Copy(io.Discard, r.Body)
			end := e.end
			e.mu.Unlock()
			conn, err := hijackCodeStudioTTY(w)
			if err != nil {
				return
			}
			if slices.Contains(x.Cmd, "aurago-end-group") {
				x.conn = conn
				x.send(1, end)
				_ = conn.Close()
				return
			}
			x.conn, x.reader = conn, bufio.NewReader(conn)
			select {
			case e.streams <- x:
			case <-e.done:
				_ = conn.Close()
			}
			return
		}
	}
	e.mu.Unlock()
}

func (x *processTestExec) send(stream byte, text string) {
	if x.Tty {
		_, _ = io.WriteString(x.conn, text)
		return
	}
	header := []byte{stream, 0, 0, 0, 0, 0, byte(len(text) >> 8), byte(len(text))}
	_, _ = x.conn.Write(append(header, text...))
}

func (e *processTestEngine) set(change func()) {
	e.mu.Lock()
	defer e.mu.Unlock()
	change()
}

// start runs StartProcess while script plays the program.
func (e *processTestEngine) start(t *testing.T, a codeStudioDockerAdapter, spec codeStudioProcessSpec, script func(x *processTestExec, nonce string)) (codeStudioManaged, *processTestExec, error) {
	t.Helper()
	tag, err := newCodeStudioProcessTag(codeStudioProcessRun)
	if err != nil {
		t.Fatal(err)
	}
	spec.Tag = tag.String()
	played := make(chan *processTestExec, 1)
	go func() {
		select {
		case x := <-e.streams:
			script(x, tag.Nonce)
			played <- x
		case <-time.After(10 * time.Second):
			played <- nil
		}
	}()
	process, err := a.StartProcess(t.Context(), "code-1", spec)
	x := <-played
	if x == nil {
		t.Fatalf("the exec was not started: %v", err)
	}
	if err == nil {
		t.Cleanup(func() { _ = process.Close(); _ = x.conn.Close() })
	}
	return process, x, err
}

func startedOK(x *processTestExec, nonce string) { x.send(1, "[aurago-start "+nonce+" ok 42]") }

func TestCodeStudioDockerProcessWithPipes(t *testing.T) {
	e, a := newProcessTestEngine(t)
	spec := codeStudioProcessSpec{Argv: []string{"go", "test"}, Cwd: "/workspace/app", Env: []string{"TERM=dumb", "A=1"}}
	process, x, err := e.start(t, a, spec, func(x *processTestExec, nonce string) {
		startedOK(x, nonce)
		x.send(1, "out")
		x.send(2, "err")
	})
	if err != nil {
		t.Fatal(err)
	}
	if x.Tty || x.User != "developer" || !slices.Equal(x.Cmd[len(x.Cmd)-3:], []string{"/workspace/app", "go", "test"}) ||
		!slices.Contains(x.Env, "GOTOOLCHAIN=local") || slices.Contains(x.Env, "TERM=xterm-256color") || !strings.HasPrefix(x.Env[len(x.Env)-1], codeStudioSessionEnv+"=") {
		t.Fatalf("exec = %+v", x)
	}
	var stdout bytes.Buffer
	copied := make(chan struct{})
	go func() { _, _ = io.Copy(&stdout, process); close(copied) }()
	message := make([]byte, 3)
	if _, err := io.ReadFull(process.Stderr(), message); err != nil || string(message) != "err" {
		t.Fatalf("stderr = %q %v", message, err)
	}
	if _, err := process.Write([]byte("input\n")); err != nil {
		t.Fatal(err)
	}
	if line, err := x.reader.ReadString('\n'); err != nil || line != "input\n" {
		t.Fatalf("input = %q %v", line, err)
	}
	if err := process.CloseWrite(); err != nil {
		t.Fatal(err)
	}
	if _, err := x.reader.ReadByte(); !errors.Is(err, io.EOF) {
		t.Fatalf("after CloseWrite: %v", err)
	}
	three := 3
	e.set(func() { x.state = codeStudioExecState{ExitCode: &three} })
	_ = x.conn.Close()
	code, err := process.Wait(t.Context())
	<-copied
	if err != nil || code == nil || *code != 3 || stdout.String() != "out" {
		t.Fatalf("code %v, %v, stdout %q", code, err, stdout.String())
	}
	if n, err := process.Stderr().Read(message); n != 0 || !errors.Is(err, io.EOF) {
		t.Fatalf("stderr after the end: %d %v", n, err)
	}
}

func TestCodeStudioDockerProcessWithTerminal(t *testing.T) {
	e, a := newProcessTestEngine(t)
	process, x, err := e.start(t, a, codeStudioProcessSpec{Argv: []string{"vim"}, TTY: true, Cols: 100, Rows: 40}, startedOK)
	if err != nil {
		t.Fatal(err)
	}
	if err := process.Resize(t.Context(), 120, 50); err != nil {
		t.Fatal(err)
	}
	e.set(func() {
		if !x.Tty || !slices.Equal(x.ConsoleSize, []int{40, 100}) || !slices.Equal(x.resizes, []string{"100x40", "120x50"}) || !slices.Contains(x.Env, "TERM=xterm-256color") {
			t.Errorf("exec = %+v", x)
		}
	})
	if process.Stderr() != nil || process.CloseWrite() == nil {
		t.Error("a terminal has neither stderr nor an input that can be closed")
	}
	// The stream stays open: a child in the background holds the terminal.
	go func() { _, _ = io.Copy(io.Discard, process) }()
	zero := 0
	e.set(func() { x.state = codeStudioExecState{ExitCode: &zero} })
	if code, err := process.Wait(t.Context()); err != nil || code == nil || *code != 0 {
		t.Fatalf("code %v, %v", code, err)
	}
}

func TestCodeStudioDockerProcessUnknownEnds(t *testing.T) {
	killed := codeStudioKilledExit
	for name, tc := range map[string]struct {
		state     codeStudioExecState
		container codeStudioContainerState
		want      error
	}{
		"container stopped":   {codeStudioExecState{ExitCode: &killed}, codeStudioContainerState{}, errCodeStudioContainerStopped},
		"container restarted": {codeStudioExecState{}, codeStudioContainerState{Running: true, StartedAt: "later"}, errCodeStudioContainerStopped},
		"killed":              {codeStudioExecState{ExitCode: &killed}, codeStudioContainerState{Running: true, StartedAt: "2026-01-01T00:00:00Z"}, nil},
		"no code":             {codeStudioExecState{}, codeStudioContainerState{Running: true, StartedAt: "2026-01-01T00:00:00Z"}, errCodeStudioExitUnknown},
	} {
		t.Run(name, func(t *testing.T) {
			e, a := newProcessTestEngine(t)
			process, x, err := e.start(t, a, codeStudioProcessSpec{Argv: []string{"x"}, TTY: true}, startedOK)
			if err != nil {
				t.Fatal(err)
			}
			type result struct {
				code *int
				err  error
			}
			ended := make(chan result, 1)
			go func() { code, err := process.Wait(t.Context()); ended <- result{code, err} }()
			time.Sleep(100 * time.Millisecond) // Wait has looked at the container
			e.set(func() { x.state, e.container = tc.state, tc.container })
			_ = x.conn.Close()
			_, _ = io.Copy(io.Discard, process)
			got := <-ended
			if !errors.Is(got.err, tc.want) || (got.code == nil) != (tc.want != nil) {
				t.Fatalf("code %v, error %v, want %v", got.code, got.err, tc.want)
			}
		})
	}
}

func TestCodeStudioDockerRefusedStarts(t *testing.T) {
	e, a := newProcessTestEngine(t)
	spec := codeStudioProcessSpec{Argv: []string{"nosuch"}, Cwd: "/workspace/gone"}
	for _, tc := range []struct{ line, code, message string }{
		{"[aurago-start NONCE folder 0]", "cwd_not_found", "/workspace/gone"},
		{"[aurago-start NONCE command 0]", "command_not_found", "nosuch"},
		{"OCI runtime exec failed", "start_refused", "could not start"},
	} {
		_, _, err := e.start(t, a, spec, func(x *processTestExec, nonce string) {
			x.send(1, strings.Replace(tc.line, "NONCE", nonce, 1))
			_ = x.conn.Close()
		})
		requireCodeStudioError(t, err, http.StatusConflict, tc.code)
		var coded *codeStudioRemoteError
		var refusal *codeStudioStartRefusal
		if !errors.As(err, &coded) || !strings.Contains(coded.Message, tc.message) || !errors.As(err, &refusal) || (tc.code == "start_refused") != (refusal.Detail == tc.line) {
			t.Fatalf("%s: message %q, refusal %+v", tc.code, coded.Message, refusal)
		}
	}

	// An engine that never answers.
	ctx, cancel := context.WithTimeout(t.Context(), 300*time.Millisecond)
	defer cancel()
	tag, _ := newCodeStudioProcessTag(codeStudioProcessRun)
	spec.Tag = tag.String()
	_, err := a.StartProcess(ctx, "code-1", spec)
	requireCodeStudioError(t, err, http.StatusConflict, "start_timeout")
}

// A switch to read-only ends the runs, so ending must not need the permission it took away.
func TestCodeStudioDockerProcessesEndWhileReadOnly(t *testing.T) {
	e, a := newProcessTestEngine(t)
	tools.ConfigureRuntimePermissions(tools.RuntimePermissions{DockerEnabled: true, DockerReadOnly: true})
	tag, _ := newCodeStudioProcessTag(codeStudioProcessRun)
	_, err := a.StartProcess(t.Context(), "code-1", codeStudioProcessSpec{Argv: []string{"x"}, Tag: tag.String()})
	requireCodeStudioError(t, err, http.StatusForbidden, "docker_readonly")

	request := codeStudioEndRequest{Mode: codeStudioEndTag, Want: tag.String(), Session: 42}
	if left, err := a.EndProcesses(t.Context(), "code-1", request); err != nil || left.Count != 0 {
		t.Fatalf("left %+v, %v", left, err)
	}
	e.set(func() {
		if x := e.execs[0]; len(e.execs) != 1 || x.User != "developer" || !slices.Equal(x.Cmd[3:], []string{"aurago-end-group", "end", tag.String(), "42"}) {
			t.Errorf("exec = %+v", x)
		}
		e.end = ""
	})
	if _, err := a.EndProcesses(t.Context(), "code-1", request); err == nil {
		t.Fatal("no answer of the script is not an empty group")
	}
	e.set(func() { e.container = codeStudioContainerState{} })
	if left, err := a.EndProcesses(t.Context(), "code-1", request); err != nil || left.Count != 0 {
		t.Fatalf("stopped container: left %+v, %v", left, err)
	}
}
