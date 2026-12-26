package server

import (
	"bytes"
	"encoding/json"
	"path"
	"runtime"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// dapRecordWait covers the first build of a Go program.
const dapRecordWait = 90 * time.Second

// dapRecorder writes down what the page and the bridge say to each other in one recording.
type dapRecorder struct {
	t     *testing.T
	c     *dapImage
	pages sync.WaitGroup

	// page is what the page of each process of js-debug does. Without one it lets the process
	// go on after every stop.
	page func(p *dapRecordPage, name string)
	// refuse says no to the debugger for a process.
	refuse func(name string) bool

	mu      sync.Mutex
	session int
	sockets int
	open    []*websocket.Conn
	lines   []dapRecordLine
	loaded  map[int]int // events about loaded files, by socket
	dropped int
}

// dapRecordLine is one line of a recording: a message, or the beginning or end of a socket.
type dapRecordLine struct {
	Socket  int             `json:"socket"`
	Open    map[string]any  `json:"open,omitempty"`
	From    string          `json:"from,omitempty"` // "page" or "adapter"
	Message json.RawMessage `json:"message,omitempty"`
	Close   map[string]any  `json:"close,omitempty"`
}

// dapRecordLoaded is how many events about loaded files a socket keeps. js-debug sends one for
// each file, hundreds for vitest, and the page ignores them.
const dapRecordLoaded = 3

func (r *dapRecorder) add(line dapRecordLine) {
	var event struct{ Event string }
	_ = json.Unmarshal(line.Message, &event)
	r.mu.Lock()
	defer r.mu.Unlock()
	if event.Event == "loadedSource" {
		if r.loaded[line.Socket]++; r.loaded[line.Socket] > dapRecordLoaded {
			r.dropped++
			return
		}
	}
	r.lines = append(r.lines, line)
}

// dapRecordProgram is a program and what the page has set for it before the start.
type dapRecordProgram struct {
	adapter, cwd string
	launch       map[string]any
	points       map[string][]map[string]any // breakpoints by file
	functions    []string
	filters      []string // for exceptions
}

// dapRecordPage is the page of one session. One goroutine uses it, except for the reading.
type dapRecordPage struct {
	*dapRecorder
	dapRecordProgram
	socket int
	id     string
	conn   *websocket.Conn
	inbox  chan dapTestMessage // closed at the end of the socket
	kept   []dapTestMessage
	child  bool                  // of js-debug
	closed *websocket.CloseError // once inbox is closed
	// leaving is shared with the children: the page of the program has said goodbye, which ends them.
	leaving *atomic.Bool
	left    bool // this page has said it too

	launched chan struct{} // closed after the launch, which the breakpoints follow

	write sync.Mutex
	seq   int
}

// run starts a program and hands its page to the script of the recording.
func (r *dapRecorder) run(program dapRecordProgram, script func(p *dapRecordPage)) {
	r.start(program, "", script)
	r.pages.Wait()
}

// start is run for a session that may use the ID of one before it, and does not wait.
func (r *dapRecorder) start(program dapRecordProgram, id string, script func(p *dapRecordPage)) {
	r.pages.Go(func() {
		p := r.connect(program, id, nil)
		p.ask("initialize", dapRecordInitialize(program.adapter))
		launch := map[string]any{"request": "launch", "name": "recording"}
		for name, value := range program.launch {
			launch[name] = value
		}
		if program.adapter == "go" {
			launch["output"] = "/tmp/aurago-dlv-" + p.id
		}
		p.begin("launch", launch)
		script(p)
	})
}

func dapRecordInitialize(adapter string) map[string]any {
	return map[string]any{"clientID": "aurago", "adapterID": adapter, "pathFormat": "path", "linesStartAt1": true, "columnsStartAt1": true,
		"supportsRunInTerminalRequest": false, "supportsStartDebuggingRequest": adapter == "node", "supportsVariableType": true,
		"supportsVariablePaging": true, "supportsInvalidatedEvent": true, "supportsANSIStyling": true, "locale": "en"}
}

func (r *dapRecorder) connect(program dapRecordProgram, id string, parent *dapRecordPage) *dapRecordPage {
	r.mu.Lock()
	if id == "" {
		r.session++
		id = dapTestID(r.session)
	}
	r.sockets++
	p := &dapRecordPage{dapRecorder: r, dapRecordProgram: program, socket: r.sockets, id: id,
		inbox: make(chan dapTestMessage, 1<<16), launched: make(chan struct{}), leaving: new(atomic.Bool)}
	r.mu.Unlock()
	query := []string{"adapter=" + program.adapter, "session=" + id, "cwd=" + program.cwd}
	open := map[string]any{"adapter": program.adapter, "session": id, "cwd": program.cwd}
	if parent != nil {
		p.child, p.leaving = true, parent.leaving
		query, open["parent"] = append(query, "parent="+parent.id), parent.id
	}
	conn, err := r.c.dialQuery(query...)
	if err != nil {
		r.t.Errorf("open a debug socket: %v", err)
		runtime.Goexit()
	}
	p.conn = conn
	r.mu.Lock()
	r.open = append(r.open, conn)
	r.mu.Unlock()
	r.add(dapRecordLine{Socket: p.socket, Open: open})
	r.pages.Go(p.read)
	return p
}

func (p *dapRecordPage) read() {
	defer close(p.inbox)
	for {
		_, raw, err := p.conn.ReadMessage()
		if err != nil {
			end := map[string]any{"code": websocket.CloseAbnormalClosure}
			if closed, ok := err.(*websocket.CloseError); ok {
				p.closed, end = closed, map[string]any{"code": closed.Code, "reason": closed.Text}
			}
			p.add(dapRecordLine{Socket: p.socket, Close: end})
			return
		}
		p.add(dapRecordLine{Socket: p.socket, From: "adapter", Message: raw})
		var m dapTestMessage
		if err := json.Unmarshal(raw, &m); err != nil {
			p.t.Errorf("not a debug message: %s", raw)
			return
		}
		switch {
		case m.Event == "initialized": // js-debug says so twice
			select {
			case <-p.launched:
			case <-time.After(dapRecordWait):
			}
			p.configure()
		case m.Type == "request" && m.Command == "startDebugging":
			p.pages.Go(func() { p.adopt(m) })
			continue
		}
		p.inbox <- m
	}
}

func (p *dapRecordPage) say(message map[string]any) int {
	p.write.Lock()
	defer p.write.Unlock()
	p.seq++
	message["seq"] = p.seq
	raw, _ := json.Marshal(message)
	p.add(dapRecordLine{Socket: p.socket, From: "page", Message: raw})
	_ = p.conn.WriteMessage(websocket.TextMessage, raw)
	return p.seq
}

func (p *dapRecordPage) send(command string, arguments any) int {
	return p.say(map[string]any{"type": "request", "command": command, "arguments": arguments})
}

func (p *dapRecordPage) begin(command string, configuration any) {
	p.send(command, configuration)
	close(p.launched)
}

func (p *dapRecordPage) configure() {
	files := make([]string, 0, len(p.points))
	for file := range p.points {
		files = append(files, file)
	}
	slices.Sort(files)
	for _, file := range files {
		p.sendPoints(file, p.points[file]...)
	}
	if len(p.functions) > 0 {
		var functions []map[string]any
		for _, name := range p.functions {
			functions = append(functions, map[string]any{"name": name})
		}
		p.send("setFunctionBreakpoints", map[string]any{"breakpoints": functions})
	}
	p.send("setExceptionBreakpoints", map[string]any{"filters": append([]string{}, p.filters...)})
	p.send("configurationDone", map[string]any{})
}

func (p *dapRecordPage) sendPoints(file string, points ...map[string]any) int {
	return p.send("setBreakpoints", map[string]any{"source": map[string]any{"name": path.Base(file), "path": file},
		"breakpoints": append([]map[string]any{}, points...)})
}

// adopt opens the page of a process js-debug has found, and answers when that is decided.
func (p *dapRecordPage) adopt(m dapTestMessage) {
	var asked struct {
		Request       string
		Configuration json.RawMessage
	}
	var named struct{ Name string }
	_ = json.Unmarshal(m.Arguments, &asked)
	_ = json.Unmarshal(asked.Configuration, &named)
	answer := func(success bool) {
		p.say(map[string]any{"type": "response", "request_seq": m.Seq, "command": m.Command, "success": success})
	}
	if p.refuse != nil && p.refuse(named.Name) {
		answer(false)
		return
	}
	child := p.connect(p.dapRecordProgram, "", p)
	child.ask("initialize", dapRecordInitialize("node"))
	answer(true)
	child.begin(asked.Request, asked.Configuration)
	if p.page != nil {
		p.page(child, named.Name)
	} else {
		child.untilEnd(func(dapRecordStop) {})
	}
	child.finish()
}

func (p *dapRecordPage) fail(format string, more ...any) {
	p.t.Errorf("socket %d: "+format, append([]any{p.socket}, more...)...)
	p.mu.Lock()
	for _, conn := range p.open {
		_ = conn.Close()
	}
	p.mu.Unlock()
	runtime.Goexit()
}

// next returns the first message that matches and has not been used yet.
func (p *dapRecordPage) next(what string, matches func(m dapTestMessage) bool) dapTestMessage {
	if at := slices.IndexFunc(p.kept, matches); at >= 0 {
		m := p.kept[at]
		p.kept = slices.Delete(p.kept, at, at+1)
		return m
	}
	timeout := time.After(dapRecordWait)
	for {
		select {
		case m, open := <-p.inbox:
			if !open {
				if p.child && p.leaving.Load() {
					runtime.Goexit()
				}
				p.fail("closed (%v) before %s", p.closed, what)
			}
			if matches(m) {
				return m
			}
			p.kept = append(p.kept, m)
		case <-timeout:
			p.fail("timed out: %s", what)
		}
	}
}

func (p *dapRecordPage) event(name string) dapTestMessage {
	return p.next(name, func(m dapTestMessage) bool { return m.Event == name })
}

func (r *dapRecorder) mark() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.lines)
}

// printed waits until the programs have printed text so many times since the mark, on any
// socket.
func (p *dapRecordPage) printed(text string, since, times int) {
	for deadline := time.Now().Add(dapRecordWait); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		found := 0
		p.mu.Lock()
		for _, line := range p.lines[since:] {
			if line.From == "adapter" && bytes.Contains(line.Message, []byte(`"output"`)) && bytes.Contains(line.Message, []byte(text)) {
				found++
			}
		}
		p.mu.Unlock()
		if found >= times {
			return
		}
	}
	p.fail("the program did not print %q", text)
}

func (p *dapRecordPage) answer(seq int) dapTestMessage {
	return p.next("an answer", func(m dapTestMessage) bool { return m.Type == "response" && m.RequestSeq == seq })
}

func (p *dapRecordPage) ask(command string, arguments any) dapTestMessage {
	return p.answer(p.send(command, arguments))
}

type dapRecordVariable struct {
	Name, Value, Type  string
	VariablesReference int
	IndexedVariables   int
}

// dapRecordStop is what the page has learned after a stop.
type dapRecordStop struct {
	Reason    string
	ThreadID  int
	frame     int
	scopes    []int // references
	variables map[string]dapRecordVariable
}

func (p *dapRecordPage) variables(reference int, more map[string]any) []dapRecordVariable {
	arguments := map[string]any{"variablesReference": reference}
	for name, value := range more {
		arguments[name] = value
	}
	var body struct{ Variables []dapRecordVariable }
	_ = json.Unmarshal(p.ask("variables", arguments).Body, &body)
	return body.Variables
}

// inside asks for what is in the variable with this name.
func (p *dapRecordPage) inside(variables []dapRecordVariable, name string) []dapRecordVariable {
	for _, variable := range variables {
		if variable.Name == name && variable.VariablesReference > 0 {
			return p.variables(variable.VariablesReference, nil)
		}
	}
	p.fail("nothing to open with the name %q", name)
	return nil
}

// stop waits for the next stop and asks what the page asks then, in the same order.
func (p *dapRecordPage) stop() dapRecordStop {
	stop := dapRecordStop{ThreadID: -1, variables: map[string]dapRecordVariable{}}
	_ = json.Unmarshal(p.event("stopped").Body, &stop)
	asked := stop.ThreadID < 0 // Delve does not name one after a pause. 0 is one of js-debug.
	if asked {
		var body struct {
			Threads []struct {
				ID   int
				Name string
			}
		}
		_ = json.Unmarshal(p.ask("threads", nil).Body, &body)
		if len(body.Threads) == 0 {
			p.fail("a stop without a thread")
		}
		stop.ThreadID = body.Threads[0].ID
		for _, thread := range body.Threads {
			if strings.HasPrefix(thread.Name, "* ") { // the one Delve looks at
				stop.ThreadID = thread.ID
			}
		}
	}
	var stack struct{ StackFrames []struct{ ID int } }
	_ = json.Unmarshal(p.ask("stackTrace", map[string]any{"threadId": stop.ThreadID, "startFrame": 0, "levels": 20}).Body, &stack)
	if len(stack.StackFrames) == 0 {
		p.fail("a stop without a stack")
	}
	stop.frame = stack.StackFrames[0].ID
	var scopes struct {
		Scopes []struct {
			VariablesReference int
			Expensive          bool
		}
	}
	_ = json.Unmarshal(p.ask("scopes", map[string]any{"frameId": stop.frame}).Body, &scopes)
	for _, scope := range scopes.Scopes {
		stop.scopes = append(stop.scopes, scope.VariablesReference)
		if scope.Expensive {
			continue
		}
		for _, variable := range p.variables(scope.VariablesReference, nil) {
			stop.variables[variable.Name] = variable
		}
	}
	if !asked {
		p.ask("threads", nil)
	}
	return stop
}

// step sends one of the commands that let the program go on, and waits for the next stop.
func (p *dapRecordPage) step(command string, at dapRecordStop) dapRecordStop {
	p.ask(command, map[string]any{"threadId": at.ThreadID})
	return p.stop()
}

func (p *dapRecordPage) proceed(at dapRecordStop) {
	p.ask("continue", map[string]any{"threadId": at.ThreadID})
}

func (p *dapRecordPage) evaluate(text, context string, at dapRecordStop) dapTestMessage {
	return p.ask("evaluate", map[string]any{"expression": text, "context": context, "frameId": at.frame})
}

// finish waits for the end of the program and leaves as the page does, unless it has left.
func (p *dapRecordPage) finish() {
	if p.left {
		return
	}
	p.event("terminated")
	p.disconnect()
}

func (p *dapRecordPage) disconnect() {
	p.left = true
	if !p.child {
		p.leaving.Store(true)
	}
	p.send("disconnect", map[string]any{"terminateDebuggee": true})
	p.over()
}

// over waits for the end of the socket.
func (p *dapRecordPage) over() {
	timeout := time.After(dapRecordWait)
	for {
		select {
		case _, open := <-p.inbox:
			if !open {
				return
			}
		case <-timeout:
			p.fail("the socket stays open")
		}
	}
}

// pointAt returns a breakpoint at the line of file with mark in it.
func (r *dapRecorder) pointAt(file, mark string, more ...string) map[string]any {
	for i, line := range strings.Split(dapRecordSource(r.t, file), "\n") {
		if strings.Contains(line, mark) {
			point := map[string]any{"line": i + 1}
			for at := 0; at+1 < len(more); at += 2 {
				point[more[at]] = more[at+1]
			}
			return point
		}
	}
	r.t.Errorf("%q is not in %s", mark, file)
	runtime.Goexit()
	return nil
}
