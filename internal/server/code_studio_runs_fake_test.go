package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// runTestProcess is a program under the control of the test.
type runTestProcess struct {
	spec       codeStudioProcessSpec
	outR, errR *io.PipeReader
	outW, errW *io.PipeWriter

	mu     sync.Mutex
	input  bytes.Buffer
	sizes  [][2]int
	eof    bool
	closed bool

	once sync.Once
	over chan struct{}
	code *int
	err  error
}

func newRunTestProcess(spec codeStudioProcessSpec) *runTestProcess {
	p := &runTestProcess{spec: spec, over: make(chan struct{})}
	p.outR, p.outW = io.Pipe()
	p.errR, p.errW = io.Pipe()
	return p
}

// finish ends the program; code < 0 means that its exit code is unknown because of err.
func (p *runTestProcess) finish(code int, err error) {
	p.once.Do(func() {
		if p.err = err; err == nil {
			p.code = &code
		}
		_ = p.outW.Close()
		_ = p.errW.Close()
		close(p.over)
	})
}

func (p *runTestProcess) Read(b []byte) (int, error) { return p.outR.Read(b) }
func (p *runTestProcess) Write(b []byte) (int, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.input.Write(b)
}
func (p *runTestProcess) CloseWrite() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.eof = true
	return nil
}
func (p *runTestProcess) Resize(_ context.Context, cols, rows int) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.sizes = append(p.sizes, [2]int{cols, rows})
	return nil
}
func (p *runTestProcess) Stderr() io.Reader {
	if p.spec.TTY {
		return nil
	}
	return p.errR
}
func (p *runTestProcess) Wait(ctx context.Context) (*int, error) {
	select {
	case <-p.over:
		return p.code, p.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}
func (p *runTestProcess) Close() error {
	p.mu.Lock()
	p.closed = true
	p.mu.Unlock()
	_ = p.outR.Close()
	return p.errR.Close()
}

func (p *runTestProcess) received() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.input.String()
}

// runTestDocker is a Docker side whose programs are runTestProcesses.
type runTestDocker struct {
	fakeCodeStudioDockerAPI
	started chan *runTestProcess

	mu        sync.Mutex
	processes map[string]*runTestProcess // by tag
	ends      []codeStudioEndRequest
	startErr  error
	// onEnd replaces the end of a group.
	onEnd func(p *runTestProcess) (codeStudioLeft, error)
	// onSweep replaces the end of what an earlier AuraGo process left.
	onSweep func() (codeStudioLeft, error)
}

func newRunTestDocker() *runTestDocker {
	return &runTestDocker{started: make(chan *runTestProcess, 64), processes: map[string]*runTestProcess{}}
}

func (d *runTestDocker) StartProcess(_ context.Context, _ string, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.startErr != nil {
		return nil, d.startErr
	}
	p := newRunTestProcess(spec)
	d.processes[spec.Tag] = p
	d.started <- p
	return p, nil
}

func (d *runTestDocker) EndProcesses(_ context.Context, _ string, request codeStudioEndRequest) (codeStudioLeft, error) {
	d.mu.Lock()
	d.ends = append(d.ends, request)
	p, onEnd, onSweep := d.processes[request.Want], d.onEnd, d.onSweep
	d.mu.Unlock()
	if request.Mode == codeStudioEndSweep && onSweep != nil {
		return onSweep()
	}
	if p == nil {
		return codeStudioLeft{}, nil
	}
	if onEnd != nil {
		return onEnd(p)
	}
	p.finish(143, nil)
	return codeStudioLeft{}, nil
}

func (d *runTestDocker) set(change func()) {
	d.mu.Lock()
	defer d.mu.Unlock()
	change()
}

func (d *runTestDocker) endModes() string {
	d.mu.Lock()
	defer d.mu.Unlock()
	modes := make([]string, 0, len(d.ends))
	for _, end := range d.ends {
		modes = append(modes, end.Mode)
	}
	return strings.Join(modes, " ")
}

func (d *runTestDocker) next(t *testing.T) *runTestProcess {
	t.Helper()
	select {
	case p := <-d.started:
		return p
	case <-time.After(10 * time.Second):
		t.Fatal("no program was started")
		return nil
	}
}

type lockedLog struct {
	mu sync.Mutex
	bytes.Buffer
}

func (l *lockedLog) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.Buffer.Write(p)
}

func (l *lockedLog) text() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.String()
}

// runTestServer is the run service behind its real routes and gates.
type runTestServer struct {
	*Server
	docker *runTestDocker
	log    *lockedLog
	url    string
}

func newRunTestServer(t *testing.T) *runTestServer {
	t.Helper()
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	env := &runTestServer{Server: s, docker: newRunTestDocker(), log: &lockedLog{}}
	s.Logger = slog.New(slog.NewTextHandler(env.log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	h := codeStudioHandlers{server: s, docker: env.docker}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/code-studio/runs", h.handleRuns)
	mux.HandleFunc("/api/code-studio/runs/{id}", h.handleRun)
	mux.HandleFunc("/api/code-studio/runs/{id}/stop", h.handleRunStop)
	mux.HandleFunc("/api/code-studio/runs/{id}/stream", h.handleRunStream)
	srv := httptest.NewServer(mux)
	env.url = srv.URL
	t.Cleanup(func() {
		s.shutdownCodeStudioRuns(10 * time.Second)
		srv.Close()
		env.requireNothingLeft(t)
	})
	return env
}

// call returns the status and the raw answer.
func (env *runTestServer) call(t *testing.T, method, path, body string) (int, string) {
	t.Helper()
	req, err := http.NewRequest(method, env.url+"/api/code-studio/runs"+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Origin", env.url)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	answer, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(answer)
}

func (env *runTestServer) start(t *testing.T, body string) (codeStudioRun, *runTestProcess) {
	t.Helper()
	status, answer := env.call(t, http.MethodPost, "", body)
	var run codeStudioRun
	if err := json.Unmarshal([]byte(answer), &run); status != http.StatusCreated || err != nil || run.State != "running" {
		t.Fatalf("start = %d %s", status, answer)
	}
	return run, env.docker.next(t)
}

func (env *runTestServer) list(t *testing.T) []codeStudioRun {
	t.Helper()
	status, answer := env.call(t, http.MethodGet, "", "")
	var list struct{ Runs []codeStudioRun }
	if err := json.Unmarshal([]byte(answer), &list); status != http.StatusOK || err != nil {
		t.Fatalf("list = %d %s", status, answer)
	}
	return list.Runs
}

func (env *runTestServer) stream(t *testing.T, id, from string) *runTestStream {
	t.Helper()
	conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(env.url, "http")+"/api/code-studio/runs/"+id+"/stream?from="+from, http.Header{"Origin": {env.url}})
	if err != nil {
		t.Fatalf("dial stream: %v", err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return &runTestStream{Conn: conn}
}

// requireNothingLeft checks admissions, the container lease and goroutines.
func (env *runTestServer) requireNothingLeft(t *testing.T) {
	t.Helper()
	container := reflect.ValueOf(env.DesktopService.CodeContainer()).Elem()
	waitCodeStudioLSP(t, "admissions, lease and goroutines of the runs", func() bool {
		env.codeStudioWork.mu.Lock()
		desktop := len(env.codeStudioWork.runs)
		env.codeStudioWork.mu.Unlock()
		env.dockerTerminalRuns.mu.Lock()
		docker := len(env.dockerTerminalRuns.runs)
		env.dockerTerminalRuns.mu.Unlock()
		return desktop == 0 && docker == 0 && container.FieldByName("activeSessions").Int() == 0 && runTestGoroutines() == 0
	})
}

func runTestGoroutines() int {
	stacks := make([]byte, 4<<20)
	stacks = stacks[:runtime.Stack(stacks, true)]
	count := 0
	for _, stack := range strings.Split(string(stacks), "\n\n") {
		for _, frame := range []string{"(*codeStudioRun", "copyCodeStudioRunOutput", "serveCodeStudioRunStream", "readCodeStudioRunInput"} {
			if strings.Contains(stack, "server."+frame) {
				count++
				break
			}
		}
	}
	return count
}

// runTestStream reads a stream as a page does and checks that no byte is lost silently.
type runTestStream struct {
	*websocket.Conn
	data    []byte
	next    int64
	skipped int64
	texts   []codeStudioRunTestFrame
}

type codeStudioRunTestFrame struct {
	Type       string
	Run        *codeStudioRun
	Offset     int64
	Skipped    int64
	State      string
	ExitCode   *int       `json:"exit_code"`
	ReasonCode string     `json:"reason_code"`
	Reason     string     `json:"reason"`
	EndedAt    *time.Time `json:"ended_at"`
	raw        string
}

// step reads one frame.
func (s *runTestStream) step(t *testing.T) (codeStudioRunTestFrame, error) {
	t.Helper()
	_ = s.SetReadDeadline(time.Now().Add(20 * time.Second))
	kind, payload, err := s.ReadMessage()
	if err != nil {
		return codeStudioRunTestFrame{}, err
	}
	if kind == websocket.BinaryMessage {
		s.data = append(s.data, payload...)
		s.next += int64(len(payload))
		return codeStudioRunTestFrame{}, nil
	}
	frame := codeStudioRunTestFrame{raw: string(payload)}
	if err := json.Unmarshal(payload, &frame); err != nil {
		t.Fatalf("frame %q: %v", payload, err)
	}
	if frame.Type == "hello" || frame.Type == "gap" {
		if frame.Type == "gap" && frame.Offset != s.next+frame.Skipped {
			t.Fatalf("gap %s after offset %d", payload, s.next)
		}
		s.next = frame.Offset
		s.skipped += frame.Skipped
	}
	s.texts = append(s.texts, frame)
	return frame, nil
}

// until reads up to a frame of the type.
func (s *runTestStream) until(t *testing.T, kind string) codeStudioRunTestFrame {
	t.Helper()
	for {
		frame, err := s.step(t)
		if err != nil {
			t.Fatalf("waiting for %s: %v", kind, err)
		}
		if frame.Type == kind {
			return frame
		}
	}
}

func (s *runTestStream) untilData(t *testing.T, want string) {
	t.Helper()
	for !strings.Contains(string(s.data), want) {
		if _, err := s.step(t); err != nil {
			t.Fatalf("waiting for %q after %q: %v", want, s.data, err)
		}
	}
}

func (s *runTestStream) requireClose(t *testing.T, code int) {
	t.Helper()
	for {
		_, err := s.step(t)
		if err == nil {
			continue
		}
		var closed *websocket.CloseError
		if !errors.As(err, &closed) || closed.Code != code {
			t.Fatalf("close = %v, want %d", err, code)
		}
		return
	}
}
