package ui

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// The runs of Code Studio for the browser tests: /runs and the stream of a run. The answers and errors are those of
// internal/server/code_studio_run*.go. What a program does is said with program(); without that it prints one line and ends.
// The other routes are in code_studio_projects_fixture_test.go.

// csStep is one thing a program does, After the one before it.
type csStep struct {
	After time.Duration
	Out   string
	Bytes int    // a flood of so many bytes, as fast as they are read
	Port  int    // it listens from now on
	End   bool   // it ends with Exit
	Exit  int    // and, when the server has more to say about it, Code
	Code  string // of an end, or of a failed start in csProgram
	Lost  string // it ends in the state "lost" with this code
}

type csProgram struct {
	Steps []csStep // without an end it runs until it is stopped
	Echo  bool     // what is typed comes back, Ctrl+C ends it with 130, the end of the input with 0
	// Left is what a stop leaves running. With StopFails the program goes on as well.
	Left      *csLeft
	StopFails bool
	Refused   int    // the status of a refusal: then there is no run, and Code says why
	Code      string // without Refused: the run is there in the state "failed"
}

type csLeft struct {
	Count int    `json:"count"`
	Why   string `json:"why,omitempty"`
	// CanEnd: a stop of the ended run tries once more to end what is left.
	CanEnd bool `json:"can_end,omitempty"`
}

type csRun struct {
	ID         string     `json:"id"`
	Workspace  string     `json:"workspace"`
	Name       string     `json:"name"`
	Kind       string     `json:"kind"`
	Command    string     `json:"command"`
	Argv       []string   `json:"argv"`
	Cwd        string     `json:"cwd"`
	Entry      string     `json:"entry"`
	Dir        string     `json:"dir,omitempty"`
	EnvNames   []string   `json:"env_names"`
	PTY        bool       `json:"pty"`
	State      string     `json:"state"`
	ExitCode   *int       `json:"exit_code"`
	Reason     string     `json:"reason,omitempty"`
	ReasonCode string     `json:"reason_code,omitempty"`
	Left       *csLeft    `json:"left,omitempty"`
	Stopping   bool       `json:"stopping,omitempty"`
	StartedAt  time.Time  `json:"started_at"`
	EndedAt    *time.Time `json:"ended_at"`
	Bytes      int64      `json:"bytes"`
	Request    string     `json:"request,omitempty"`

	program csProgram
	output  []byte
	ports   []int
	inputs  string
	sizes   []string
	settled func(run *csRun)
	stop    chan struct{}
}

type csRefusal struct {
	status        int
	code, message string
}

func (e *csRefusal) Error() string { return e.message }

func csRefuse(status int, code, message string) error {
	return &csRefusal{status: status, code: code, message: message}
}

// csRunsFixture is the server of the runs. Its fields are guarded by mu; changed wakes the streams.
type csRunsFixture struct {
	mu       sync.Mutex
	changed  *sync.Cond
	runs     []*csRun
	programs []csNamedProgram
	failures []csFailure
	sockets  map[*websocket.Conn]bool
	requests []string // method and path, a stream as STREAM
	started  []string // the commands
	readOnly bool
	losing   string // see lose
	silent   bool   // no request gets an answer
	knows    bool   // a start that comes twice with the same "request" is one run
	next     int
	events   []map[string]any // the payloads of the desktop event code_studio_run
	debugged *csDebuggedPort
}

// csDebuggedPort is the server of a program at the debugger. While it is paused nobody gets an answer in time.
type csDebuggedPort struct {
	port    int
	session string
	paused  bool
}

type csNamedProgram struct {
	name    string
	program csProgram
}

// csFailure is an answer instead of the usual one. Status 0 cuts the connection.
type csFailure struct {
	route  string
	status int
	code   string
	facts  map[string]string // beside code and error
}

func newCsRunsFixture() *csRunsFixture {
	f := &csRunsFixture{sockets: map[*websocket.Conn]bool{}}
	f.changed = sync.NewCond(&f.mu)
	return f
}

// program says how every command behaves that contains name.
func (f *csRunsFixture) program(name string, program csProgram) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.programs = append([]csNamedProgram{{name, program}}, f.programs...)
}

// fail refuses the next request whose method and path begin with route, such as "POST /runs".
func (f *csRunsFixture) fail(route string, status int, code string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.failures = append(f.failures, csFailure{route: route, status: status, code: code})
}

// failBecause is fail with more facts in the answer. A fact named error takes the place of the message.
func (f *csRunsFixture) failBecause(route string, status int, code string, facts map[string]string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.failures = append(f.failures, csFailure{route, status, code, facts})
}

// lose carries out the requests that begin with route and cuts the connection instead of an answer, until any other request
// comes. The browser sends a request again by itself when a connection that it has used before breaks.
func (f *csRunsFixture) lose(route string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.losing = route
}

func (f *csRunsFixture) setSilent(on bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.silent = on
}

// cut belongs into a defer of the handlers, before the lock is taken.
func (f *csRunsFixture) cut(method, route string) {
	f.mu.Lock()
	lost := f.losing != "" && strings.HasPrefix(method+" "+route, f.losing)
	f.mu.Unlock()
	if lost {
		panic(http.ErrAbortHandler)
	}
}

// newest returns a copy of the run that was started last, and what was typed into it.
func (f *csRunsFixture) newest() (csRun, string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.runs) == 0 {
		return csRun{}, ""
	}
	run := f.runs[len(f.runs)-1]
	return *run, run.inputs
}

// commands returns what was started, in this order, also when its run is off the list again.
func (f *csRunsFixture) commands() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return slices.Clone(f.started)
}

func (f *csRunsFixture) seen(prefix string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	count := 0
	for _, request := range f.requests {
		if strings.HasPrefix(request, prefix) {
			count++
		}
	}
	return count
}

func (f *csRunsFixture) write(id, text string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if run := f.find(id); run != nil {
		f.printed(run, []byte(text))
	}
}

// closeStreams ends every stream with a close code, or cuts it like a pulled cable with 0.
func (f *csRunsFixture) closeStreams(code int, reason string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for conn := range f.sockets {
		if code != 0 {
			_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, reason), time.Now().Add(time.Second))
		}
		_ = conn.NetConn().Close()
	}
}

func (f *csRunsFixture) setReadOnly(on bool) {
	f.mu.Lock()
	f.readOnly = on
	f.mu.Unlock()
	if on {
		f.closeStreams(4403, "The desktop is read-only.")
	}
}

// Every function below is called with mu held.

func (f *csRunsFixture) find(id string) *csRun {
	for _, run := range f.runs {
		if run.ID == id {
			return run
		}
	}
	return nil
}

func (f *csRunsFixture) printed(run *csRun, text []byte) {
	if !run.PTY {
		text = bytes.ReplaceAll(text, []byte("\r\n"), []byte("\n"))
	}
	run.output = append(run.output, text...)
	run.Bytes += int64(len(text))
	f.changed.Broadcast()
}

func (f *csRunsFixture) note(run *csRun) {
	f.events = append(f.events, map[string]any{"workspace": run.Workspace, "id": run.ID, "kind": run.Kind, "state": run.State, "exit_code": run.ExitCode, "reason_code": run.ReasonCode})
	f.changed.Broadcast()
}

func (f *csRunsFixture) finish(run *csRun, state string, exit int, code string) {
	if run.State != "running" {
		return
	}
	now := time.Now()
	run.State, run.EndedAt, run.Stopping, run.ports = state, &now, false, nil
	run.ReasonCode, run.Reason = code, code
	if state == "exited" || state == "stopped" {
		run.ExitCode = &exit
	}
	close(run.stop)
	if run.settled != nil {
		run.settled(run)
	}
	f.note(run)
}

var csEnvName = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)

type csRunSpec struct {
	Name    string            `json:"name"`
	Kind    string            `json:"kind"`
	Command string            `json:"command"`
	Argv    []string          `json:"argv"`
	Cwd     string            `json:"cwd"`
	Env     map[string]string `json:"env"`
	Entry   string            `json:"entry"`
	Cols    int               `json:"cols"`
	Rows    int               `json:"rows"`
	Request string            `json:"request"`
}

func (spec *csRunSpec) check() error {
	spec.Kind = cmp.Or(spec.Kind, "run")
	spec.Cwd = strings.TrimRight(cmp.Or(spec.Cwd, "/workspace"), "/")
	switch {
	case !slices.Contains([]string{"run", "task", "test", "clone"}, spec.Kind):
		return csRefuse(400, "invalid_kind", "kind must be run, task, test or clone.")
	case (strings.TrimSpace(spec.Command) != "") == (len(spec.Argv) > 0):
		return csRefuse(400, "invalid_command", "Give either a command or a list of arguments.")
	case spec.Cwd != "/workspace" && !strings.HasPrefix(spec.Cwd, "/workspace/") || strings.Contains(spec.Cwd+"/", "/../"):
		return csRefuse(400, "invalid_cwd", "The folder must be inside the workspace.")
	case len([]rune(spec.Entry)) > 200 || strings.ContainsFunc(spec.Entry, func(r rune) bool { return r < ' ' || r == 0x7f }):
		return csRefuse(400, "invalid_entry", "The entry can have up to 200 characters and no control characters.")
	}
	for name := range spec.Env {
		if !csEnvName.MatchString(name) || strings.HasPrefix(name, "AURAGO_") {
			return csRefuse(400, "invalid_env", "A variable name consists of letters, digits and underscores.")
		}
	}
	spec.Name = cmp.Or(strings.Join(strings.Fields(spec.Name), " "), spec.Kind)
	return nil
}

func (f *csRunsFixture) start(workspace string, spec csRunSpec, prepare func(run *csRun)) (*csRun, error) {
	if err := spec.check(); err != nil {
		return nil, err
	}
	if !f.knows {
		spec.Request = ""
	}
	for _, run := range f.runs {
		if spec.Request != "" && run.Workspace == workspace && run.Request == spec.Request {
			return run, nil
		}
	}
	program := csProgram{Steps: []csStep{{Out: "hello from code studio\r\n"}, {After: 40 * time.Millisecond, End: true}}}
	text := spec.Command + strings.Join(spec.Argv, " ")
	for _, named := range f.programs {
		if strings.Contains(text, named.name) {
			program = named.program
			break
		}
	}
	if program.Refused != 0 {
		return nil, csRefuse(program.Refused, program.Code, program.Code)
	}
	here, all := 0, 0
	for _, run := range f.runs {
		if run.State == "running" {
			all++
			if run.Workspace == workspace {
				here++
			}
		}
	}
	if here >= 8 || all >= 16 {
		return nil, csRefuse(429, "run_limit", "Too many programs are running. Stop one of them first.")
	}
	names := []string{}
	for name := range spec.Env {
		names = append(names, name)
	}
	sort.Strings(names)
	f.next++
	run := &csRun{
		ID: fmt.Sprintf("%016x", f.next), Workspace: workspace, Name: spec.Name, Kind: spec.Kind, Command: spec.Command, Argv: append([]string{}, spec.Argv...), Cwd: spec.Cwd,
		Entry: spec.Entry, EnvNames: names, PTY: spec.Kind != "test", State: "running", StartedAt: time.Now(), Request: spec.Request, program: program, stop: make(chan struct{}), sizes: []string{fmt.Sprintf("%dx%d", spec.Cols, spec.Rows)},
	}
	if prepare != nil {
		prepare(run)
	}
	f.runs = append(f.runs, run)
	f.started = append(f.started, text)
	if program.Code != "" {
		f.finish(run, "failed", 0, program.Code)
		return run, nil
	}
	f.note(run)
	go f.play(run)
	return run, nil
}

func (f *csRunsFixture) play(run *csRun) {
	for _, step := range run.program.Steps {
		select {
		case <-run.stop:
			return
		case <-time.After(step.After):
		}
		for left, line := step.Bytes, 0; left > 0; {
			var block strings.Builder
			for ; block.Len() < min(left, 32<<10); line++ {
				fmt.Fprintf(&block, "%07d building for production, transforming modules and writing chunks\r\n", line)
			}
			left -= block.Len()
			f.mu.Lock()
			f.printed(run, []byte(block.String()))
			f.mu.Unlock()
		}
		f.mu.Lock()
		if step.Out != "" {
			f.printed(run, []byte(step.Out))
		}
		if step.Port != 0 {
			run.ports = append(run.ports, step.Port)
		}
		if step.Lost != "" {
			f.finish(run, "lost", 0, step.Lost)
		} else if step.End {
			f.finish(run, "exited", step.Exit, step.Code)
		}
		f.mu.Unlock()
	}
}

func (f *csRunsFixture) stopRun(run *csRun) {
	if run.Left != nil && run.Left.CanEnd && run.State != "running" && !run.Stopping {
		run.Stopping = true
		f.note(run)
		time.AfterFunc(60*time.Millisecond, func() {
			f.mu.Lock()
			defer f.mu.Unlock()
			run.Stopping, run.Left, run.ReasonCode, run.Reason = false, nil, "", ""
			f.note(run)
		})
		return
	}
	if run.State != "running" || run.Stopping {
		return
	}
	run.Stopping, run.Left, run.ReasonCode, run.Reason = true, nil, "", ""
	f.changed.Broadcast()
	time.AfterFunc(60*time.Millisecond, func() {
		f.mu.Lock()
		defer f.mu.Unlock()
		run.Left = run.program.Left
		switch {
		case run.program.StopFails:
			run.Stopping, run.ReasonCode, run.Reason = false, "stop_incomplete", "The program could not be stopped."
			f.note(run)
		case run.program.Left != nil:
			f.finish(run, "exited", 143, "stop_incomplete")
		case run.Kind == "clone":
			f.finish(run, "stopped", 143, "clone_stopped")
		default:
			f.finish(run, "stopped", 143, "")
		}
	})
}

func (f *csRunsFixture) typed(run *csRun, data []byte) {
	run.inputs += string(data)
	switch {
	case !run.program.Echo:
	case bytes.Contains(data, []byte{3}):
		f.finish(run, "exited", 130, "")
	case bytes.Contains(data, []byte{4}):
		f.finish(run, "exited", 0, "")
	default:
		f.printed(run, bytes.ReplaceAll(data, []byte("\r"), []byte("\r\n")))
	}
}

func csWriteRefusal(w http.ResponseWriter, err error) {
	refusal := err.(*csRefusal)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(refusal.status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": refusal.message, "code": refusal.code})
}

// admitted answers a request that must not go through: a failure of the test, or a desktop that is read-only.
func (f *csRunsFixture) admitted(w http.ResponseWriter, method, route string, writes bool) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.requests = append(f.requests, method+" "+route)
	if f.silent {
		panic(http.ErrAbortHandler)
	}
	if f.losing != "" && !strings.HasPrefix(method+" "+route, f.losing) {
		f.losing = ""
	}
	for i, failure := range f.failures {
		if strings.HasPrefix(method+" "+route, failure.route) {
			f.failures = slices.Delete(f.failures, i, i+1)
			if failure.status == 0 {
				panic(http.ErrAbortHandler)
			}
			answer := map[string]string{"error": failure.code, "code": failure.code}
			maps.Copy(answer, failure.facts)
			csAnswer(w, failure.status, answer)
			return false
		}
	}
	if f.readOnly && writes {
		csWriteRefusal(w, csRefuse(403, "desktop_readonly", "Virtual desktop is read-only"))
		return false
	}
	return true
}

func csWorkspaceOf(r *http.Request) string {
	return cmp.Or(r.Header.Get("X-Code-Studio-Workspace"), cmp.Or(r.URL.Query().Get("workspace"), "local"))
}

func csAnswer(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if value != nil {
		_ = json.NewEncoder(w).Encode(value)
	}
}

func (f *csRunsFixture) register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/code-studio/runs", func(w http.ResponseWriter, r *http.Request) {
		if !f.admitted(w, "GET", "/runs", false) {
			return
		}
		f.mu.Lock()
		defer f.mu.Unlock()
		list := []*csRun{}
		for _, run := range slices.Backward(f.runs) {
			if run.Workspace == csWorkspaceOf(r) {
				list = append(list, run)
			}
		}
		csAnswer(w, 200, map[string]any{"runs": list})
	})
	mux.HandleFunc("POST /api/code-studio/runs", func(w http.ResponseWriter, r *http.Request) {
		if !f.admitted(w, "POST", "/runs", true) {
			return
		}
		defer f.cut("POST", "/runs")
		var spec csRunSpec
		if err := json.NewDecoder(r.Body).Decode(&spec); err != nil {
			csWriteRefusal(w, csRefuse(400, "invalid_json", "The request is not valid JSON."))
			return
		}
		f.mu.Lock()
		defer f.mu.Unlock()
		run, err := f.start(csWorkspaceOf(r), spec, nil)
		if err != nil {
			csWriteRefusal(w, err)
			return
		}
		csAnswer(w, 201, run)
	})
	one := func(method, action string, answer func(w http.ResponseWriter, run *csRun)) {
		mux.HandleFunc(method+" /api/code-studio/runs/{id}"+action, func(w http.ResponseWriter, r *http.Request) {
			if !f.admitted(w, method, "/runs/"+r.PathValue("id")+action, false) {
				return
			}
			defer f.cut(method, "/runs/"+r.PathValue("id")+action)
			f.mu.Lock()
			defer f.mu.Unlock()
			run := f.find(r.PathValue("id"))
			if run == nil {
				csWriteRefusal(w, csRefuse(404, "run_not_found", "This run no longer exists."))
				return
			}
			answer(w, run)
		})
	}
	one("POST", "/stop", func(w http.ResponseWriter, run *csRun) {
		f.stopRun(run)
		csAnswer(w, 202, run)
	})
	one("DELETE", "", func(w http.ResponseWriter, run *csRun) {
		if run.State == "running" {
			csWriteRefusal(w, csRefuse(409, "run_active", "This program is still running. Stop it first."))
			return
		}
		f.runs = slices.DeleteFunc(f.runs, func(other *csRun) bool { return other == run })
		csAnswer(w, 204, nil)
	})
	mux.HandleFunc("GET /api/code-studio/runs/{id}/stream", f.stream)
	// The page of the fixture hands these to the desktop, which gets them through its event stream otherwise.
	mux.HandleFunc("GET /code-studio-run-events", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		defer context.AfterFunc(r.Context(), func() {
			f.mu.Lock()
			defer f.mu.Unlock()
			f.changed.Broadcast()
		})()
		f.mu.Lock()
		defer f.mu.Unlock()
		for sent := len(f.events); r.Context().Err() == nil; f.changed.Wait() {
			for ; sent < len(f.events); sent++ {
				data, _ := json.Marshal(map[string]any{"type": "code_studio_run", "payload": f.events[sent]})
				fmt.Fprintf(w, "data: %s\n\n", data)
			}
			_ = http.NewResponseController(w).Flush()
		}
	})
}
