package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// dapTestProgram is a program a test debugs as the page of Code Studio does. The adapters are
// real; code_studio_dap_linux_test.go, _node_linux_test.go and _image_test.go use it.
type dapTestProgram struct {
	adapter     string
	id          int    // of the session; those of its processes follow
	cwd         string // project folder, virtual
	launch      map[string]any
	file        string // with the breakpoints, virtual
	breakpoints []int
	// refuse says no to the debugger for a process, by the number of its request.
	refuse func(n int) bool
	// stopped is called at each stop, before the program goes on. After false the page leaves
	// without a word, with all its sockets.
	stopped func(stop dapTestStop) bool
}

type dapTestStop struct {
	Name string
	File string
	Line int
}

// dapTestReport is what the page has seen.
type dapTestReport struct {
	mu       sync.Mutex
	stops    []dapTestStop
	output   strings.Builder
	codes    []string // of the notices of the bridge
	failure  string   // the answer to a refused launch
	started  int      // processes the adapter asked for
	closed   *websocket.CloseError
	verified bool // the adapter has confirmed a breakpoint
}

func (r *dapTestReport) String() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return fmt.Sprintf("stops %v, processes %d, codes %v, failure %q, close %v, output:\n%s", r.stops, r.started, r.codes, r.failure, r.closed, r.output.String())
}

func (r *dapTestReport) text() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.output.String()
}

type dapTestDial func(adapter string, id int, more ...string) (*websocket.Conn, error)

type dapTestSession struct {
	t       *testing.T
	program dapTestProgram
	dial    dapTestDial
	report  *dapTestReport
	pages   sync.WaitGroup

	mu    sync.Mutex
	next  int
	conns []*websocket.Conn
	left  bool
}

// debug runs program and returns when all its sockets are closed.
func (p dapTestProgram) debug(t *testing.T, dial dapTestDial) *dapTestReport {
	t.Helper()
	s := &dapTestSession{t: t, program: p, dial: dial, report: &dapTestReport{}, next: p.id}
	closed := s.open("", "launch", p.launch)
	s.pages.Wait()
	s.report.mu.Lock()
	s.report.closed = <-closed
	s.report.mu.Unlock()
	return s.report
}

// open serves one socket; command and arguments start or adopt the process.
func (s *dapTestSession) open(parent, command string, arguments any) <-chan *websocket.CloseError {
	closed := make(chan *websocket.CloseError, 1)
	s.mu.Lock()
	id := s.next
	s.next++
	s.mu.Unlock()
	more := []string{"cwd=" + s.program.cwd}
	if parent != "" {
		more = append(more, "parent="+parent)
	}
	conn, err := s.dial(s.program.adapter, id, more...)
	if err != nil {
		s.t.Errorf("open a debug socket: %v", err)
		closed <- nil
		return closed
	}
	s.mu.Lock()
	s.conns = append(s.conns, conn)
	s.mu.Unlock()
	page := &dapTestDebugPage{dapTestSession: s, conn: conn, id: dapTestID(id), command: command, arguments: arguments}
	s.pages.Go(func() { closed <- page.run() })
	return closed
}

// leave closes the sockets as a browser does that closes the page.
func (s *dapTestSession) leave() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.left = true
	for _, conn := range s.conns {
		_ = conn.Close()
	}
}

func (s *dapTestSession) hasLeft() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.left
}

type dapTestDebugPage struct {
	*dapTestSession
	conn      *websocket.Conn
	id        string
	command   string
	arguments any
	seq       int
	asked     map[int]string
	thread    int // that has stopped
}

type dapTestMessage struct {
	Seq        int             `json:"seq"`
	Type       string          `json:"type"`
	Command    string          `json:"command"`
	Event      string          `json:"event"`
	RequestSeq int             `json:"request_seq"`
	Success    bool            `json:"success"`
	Message    string          `json:"message"`
	Body       json.RawMessage `json:"body"`
	Arguments  json.RawMessage `json:"arguments"`
}

func (p *dapTestDebugPage) write(message map[string]any) {
	p.seq++
	message["seq"] = p.seq
	_ = p.conn.WriteJSON(message)
}

func (p *dapTestDebugPage) request(command string, arguments any) {
	p.write(map[string]any{"type": "request", "command": command, "arguments": arguments})
	p.asked[p.seq] = command
}

func (p *dapTestDebugPage) run() *websocket.CloseError {
	defer p.conn.Close()
	p.asked = map[int]string{}
	p.request("initialize", map[string]any{"clientID": "aurago", "adapterID": p.program.adapter, "pathFormat": "path", "linesStartAt1": true,
		"columnsStartAt1": true, "supportsRunInTerminalRequest": false, "supportsStartDebuggingRequest": p.program.adapter == "node"})
	for {
		_ = p.conn.SetReadDeadline(time.Now().Add(4 * time.Minute)) // the first build of a Go program takes a while
		var m dapTestMessage
		if err := p.conn.ReadJSON(&m); err != nil {
			var closed *websocket.CloseError
			if !errors.As(err, &closed) && !p.hasLeft() {
				p.t.Errorf("the socket of %s ended with %v", p.id, err)
			}
			return closed
		}
		switch m.Type {
		case "response":
			p.answered(m)
		case "event":
			p.happened(m)
		case "request":
			p.asks(m)
		}
	}
}

func (p *dapTestDebugPage) answered(m dapTestMessage) {
	switch p.asked[m.RequestSeq] {
	case "initialize":
		p.request(p.command, p.arguments)
	case "launch", "attach":
		if !m.Success {
			p.report.mu.Lock()
			p.report.failure = m.Message + " " + string(m.Body)
			p.report.mu.Unlock()
			p.request("disconnect", map[string]any{"terminateDebuggee": true})
		}
	case "setBreakpoints":
		var body struct{ Breakpoints []struct{ Verified bool } }
		_ = json.Unmarshal(m.Body, &body)
		p.report.mu.Lock()
		p.report.verified = p.report.verified || (len(body.Breakpoints) > 0 && body.Breakpoints[0].Verified)
		p.report.mu.Unlock()
	case "stackTrace":
		var body struct {
			StackFrames []struct {
				Name   string
				Line   int
				Source struct{ Path string }
			}
		}
		if err := json.Unmarshal(m.Body, &body); err != nil || !m.Success || len(body.StackFrames) == 0 {
			p.t.Errorf("stack trace: %v %s %s", err, m.Message, m.Body)
			p.request("disconnect", map[string]any{"terminateDebuggee": true})
			return
		}
		top := body.StackFrames[0]
		stop := dapTestStop{top.Name, top.Source.Path, top.Line}
		p.report.mu.Lock()
		p.report.stops = append(p.report.stops, stop)
		p.report.mu.Unlock()
		if p.program.stopped != nil && !p.program.stopped(stop) {
			p.leave()
			return
		}
		p.request("continue", map[string]any{"threadId": p.thread})
	}
}

func (p *dapTestDebugPage) happened(m dapTestMessage) {
	switch m.Event {
	case "initialized": // js-debug sends it twice
		points := []map[string]any{}
		for _, line := range p.program.breakpoints {
			points = append(points, map[string]any{"line": line})
		}
		p.request("setBreakpoints", map[string]any{"source": map[string]any{"path": p.program.file}, "breakpoints": points})
		p.request("configurationDone", map[string]any{})
	case "output":
		var body struct {
			Output string
			Data   struct{ Code string }
		}
		_ = json.Unmarshal(m.Body, &body)
		p.report.mu.Lock()
		p.report.output.WriteString(body.Output)
		if body.Data.Code != "" {
			p.report.codes = append(p.report.codes, body.Data.Code)
		}
		p.report.mu.Unlock()
	case "stopped":
		var body struct{ ThreadID int }
		_ = json.Unmarshal(m.Body, &body)
		p.thread = body.ThreadID
		p.request("stackTrace", map[string]any{"threadId": body.ThreadID, "startFrame": 0, "levels": 20})
	case "terminated":
		p.request("disconnect", map[string]any{"terminateDebuggee": true})
	}
}

func (p *dapTestDebugPage) asks(m dapTestMessage) {
	if m.Command != "startDebugging" {
		return
	}
	p.report.mu.Lock()
	p.report.started++
	n := p.report.started
	p.report.mu.Unlock()
	wanted := p.program.refuse == nil || !p.program.refuse(n)
	if wanted {
		var arguments struct {
			Request       string
			Configuration json.RawMessage
		}
		_ = json.Unmarshal(m.Arguments, &arguments)
		p.open(p.id, arguments.Request, arguments.Configuration)
	}
	p.write(map[string]any{"type": "response", "request_seq": m.Seq, "command": m.Command, "success": wanted})
}
