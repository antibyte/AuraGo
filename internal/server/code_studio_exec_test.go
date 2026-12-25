package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/tools"
)

// stdinRecordingCodeStudioDockerAPI records the stdin payloads next to the commands.
type stdinRecordingCodeStudioDockerAPI struct {
	recordingCodeStudioDockerAPI
	stdins [][]byte
}

func (f *stdinRecordingCodeStudioDockerAPI) ExecWithStdin(ctx context.Context, containerID string, cmd []string, stdin []byte, timeout time.Duration) (codeStudioExecResult, error) {
	f.stdins = append(f.stdins, append([]byte(nil), stdin...))
	return f.Exec(ctx, containerID, cmd, timeout)
}

type codeStudioExecResponse struct {
	ExitCode  int    `json:"exit_code"`
	Output    string `json:"output"`
	Truncated bool   `json:"truncated"`
}

func postCodeStudioExec(t *testing.T, h codeStudioHandlers, body string) (*httptest.ResponseRecorder, codeStudioExecResponse) {
	t.Helper()
	rec := httptest.NewRecorder()
	h.handleExec(rec, httptest.NewRequest(http.MethodPost, "/api/code-studio/exec", strings.NewReader(body)))
	var resp codeStudioExecResponse
	if rec.Code == http.StatusOK {
		if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
			t.Fatalf("decode exec response: %v; body=%s", err, rec.Body.String())
		}
	}
	return rec, resp
}

func TestCodeStudioExecPipesStdinAndRejectsOversizedInput(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	docker := &stdinRecordingCodeStudioDockerAPI{recordingCodeStudioDockerAPI: recordingCodeStudioDockerAPI{results: []codeStudioExecResult{{Output: "package main\n"}}}}
	h := codeStudioHandlers{server: s, docker: docker}

	rec, resp := postCodeStudioExec(t, h, `{"args":["gofmt"],"stdin":"package  main\n"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("stdin exec status=%d body=%s", rec.Code, rec.Body.String())
	}
	if len(docker.stdins) != 1 || string(docker.stdins[0]) != "package  main\n" {
		t.Fatalf("stdin = %q, want the request payload", docker.stdins)
	}
	// The mark lets the server find the command again when its answer is lost.
	if len(docker.commands) != 1 || len(docker.commands[0]) != 3 || docker.commands[0][0] != "env" ||
		!strings.HasPrefix(docker.commands[0][1], codeStudioSessionEnv+"=") || docker.commands[0][2] != "gofmt" {
		t.Fatalf("commands = %#v", docker.commands)
	}
	if resp.Output != "package main\n" || resp.Truncated {
		t.Fatalf("response = %+v", resp)
	}

	payload, err := json.Marshal(map[string]interface{}{"args": []string{"gofmt"}, "stdin": strings.Repeat("a", 1<<20+1)})
	if err != nil {
		t.Fatal(err)
	}
	rec, _ = postCodeStudioExec(t, h, string(payload))
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized stdin status=%d body=%s", rec.Code, rec.Body.String())
	}
	if len(docker.commands) != 1 || len(docker.stdins) != 1 {
		t.Fatalf("oversized stdin reached docker: commands=%#v", docker.commands)
	}

	rec, _ = postCodeStudioExec(t, h, `{"args":["true"]}`)
	if rec.Code != http.StatusOK || len(docker.stdins) != 1 || len(docker.commands) != 2 {
		t.Fatalf("exec without stdin: status=%d stdins=%d commands=%#v", rec.Code, len(docker.stdins), docker.commands)
	}
}

func TestCodeStudioExecCapsOutputAtFourMiB(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	big := strings.Repeat("x", codeStudioExecOutputLimit-1) + "é" + "tail"
	docker := &recordingCodeStudioDockerAPI{results: []codeStudioExecResult{{Output: big}, {Output: "small"}}}
	h := codeStudioHandlers{server: s, docker: docker}

	rec, resp := postCodeStudioExec(t, h, `{"command":"cat big.log"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String()[:200])
	}
	if !resp.Truncated || len(resp.Output) != codeStudioExecOutputLimit-1 {
		t.Fatalf("truncated=%v len=%d, want the output cut before the split rune", resp.Truncated, len(resp.Output))
	}

	rec, resp = postCodeStudioExec(t, h, `{"command":"echo small"}`)
	if rec.Code != http.StatusOK || resp.Truncated || resp.Output != "small" {
		t.Fatalf("small output: status=%d response=%+v", rec.Code, resp)
	}
}

func TestCodeStudioExecWithStdinStreamsThroughDocker(t *testing.T) {
	var mu sync.Mutex
	var created map[string]interface{}
	var received []byte
	host := newContainerDockerAPI(t, func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		switch {
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/containers/code-1/exec"):
			mu.Lock()
			_ = json.Unmarshal(body, &created)
			mu.Unlock()
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"Id":"fmt-1"}`))
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/exec/fmt-1/start"):
			conn, err := hijackCodeStudioTTY(w)
			if err != nil {
				return
			}
			defer conn.Close()
			input, _ := io.ReadAll(conn)
			mu.Lock()
			received = input
			mu.Unlock()
			var frames bytes.Buffer
			writeAttachFrame(t, &frames, 1, bytes.ToUpper(input))
			writeAttachFrame(t, &frames, 2, []byte("warning\n"))
			_, _ = conn.Write(frames.Bytes())
		case r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, "/exec/fmt-1/json"):
			_, _ = w.Write([]byte(`{"Running":false,"ExitCode":3}`))
		default:
			http.Error(w, "unexpected "+r.Method+" "+r.URL.Path, http.StatusConflict)
		}
	})
	adapter := codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: host}}

	// The limit of the output belongs to the call.
	big := bytes.Repeat([]byte("x"), codeStudioExecOutputLimit+10)
	for limit, want := range map[int]int{2 * len(big): len(big) + len("warning\n"), 100: 101} {
		result, err := adapter.ExecWithStdin(withCodeStudioExecLimit(context.Background(), limit), "code-1", []string{"gofmt"}, big, time.Minute)
		if err != nil || len(result.Output) != want {
			t.Fatalf("limit %d: %d bytes, want %d, %v", limit, len(result.Output), want, err)
		}
	}

	result, err := adapter.ExecWithStdin(context.Background(), "code-1", []string{"gofmt"}, []byte("package main\n"), 5*time.Second)
	if err != nil {
		t.Fatalf("ExecWithStdin: %v", err)
	}
	mu.Lock()
	defer mu.Unlock()
	if string(received) != "package main\n" {
		t.Fatalf("engine received stdin %q", received)
	}
	if result.Output != "PACKAGE MAIN\nwarning\n" || result.ExitCode != 3 {
		t.Fatalf("result = %+v", result)
	}
	if created["AttachStdin"] != true || created["Tty"] != false {
		t.Fatalf("exec create = %v, want AttachStdin without a TTY", created)
	}
}

// A busy Docker says for a while that a command still runs, or fails to answer. Its output is
// complete by then, and "still running" must be read neither as a success nor as a failure.
func TestCodeStudioExecWaitsForTheEndThatDockerReports(t *testing.T) {
	var asked atomic.Int32
	host := newContainerDockerAPI(t, func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "/containers/code-1/exec"):
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"Id":"end-1"}`))
		case strings.HasSuffix(r.URL.Path, "/exec/end-1/start"):
			var frames bytes.Buffer
			writeAttachFrame(t, &frames, 1, []byte("done"))
			if r.Header.Get("Upgrade") == "" {
				_, _ = w.Write(frames.Bytes())
				return
			}
			conn, err := hijackCodeStudioTTY(w)
			if err != nil {
				return
			}
			defer conn.Close()
			_, _ = io.ReadAll(conn)
			_, _ = conn.Write(frames.Bytes())
		case strings.HasSuffix(r.URL.Path, "/exec/end-1/json"):
			switch asked.Add(1) {
			case 1:
				_, _ = w.Write([]byte(`{"Running":true,"ExitCode":null}`))
			case 2:
				http.Error(w, "busy", http.StatusInternalServerError)
			default:
				_, _ = w.Write([]byte(`{"Running":false,"ExitCode":4}`))
			}
		default:
			http.Error(w, "unexpected "+r.Method+" "+r.URL.Path, http.StatusConflict)
		}
	})
	adapter := codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: host}}
	for name, run := range map[string]func() (codeStudioExecResult, error){
		"without input": func() (codeStudioExecResult, error) {
			return adapter.exec(t.Context(), "code-1", []string{"true"}, "", nil, time.Minute)
		},
		"with input": func() (codeStudioExecResult, error) {
			return adapter.ExecWithStdin(t.Context(), "code-1", []string{"true"}, []byte("x"), time.Minute)
		},
	} {
		asked.Store(0)
		if result, err := run(); err != nil || result.ExitCode != 4 || result.Output != "done" {
			t.Errorf("%s: %+v, %v; want the output and exit code 4", name, result, err)
		}
	}
}

func TestCodeStudioLocalImageAsksABusyDockerAgain(t *testing.T) {
	for name, tc := range map[string]struct {
		failures int32
		found    bool
	}{"once busy": {1, true}, "always busy": {100, false}} {
		var asked atomic.Int32
		host := newContainerDockerAPI(t, func(w http.ResponseWriter, _ *http.Request) {
			if asked.Add(1) <= tc.failures {
				http.Error(w, "", http.StatusInternalServerError)
				return
			}
			_, _ = w.Write([]byte(`{"Id":"sha256:1"}`))
		})
		_, found, err := codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: host}}.LocalImage(t.Context(), "studio")
		if found != tc.found || tc.found != (err == nil) || !tc.found && !errors.Is(err, desktop.ErrCodeDockerUnclear) || asked.Load() != 2 {
			t.Errorf("%s: found %v, %v after %d questions", name, found, err, asked.Load())
		}
	}
}
