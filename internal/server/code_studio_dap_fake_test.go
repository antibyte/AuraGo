package server

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"net"
	"net/http"
	"net/http/httptest"
	"runtime"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// dapTestWait is generous: the machines of this project are often busy.
const dapTestWait = 20 * time.Second

// dapTestServer is the debug bridge behind its real route and gates, on a fake Docker Engine.
// The tests play the adapters; everything between them and the page is the real code.
type dapTestServer struct {
	runTestServer
	engine   *processTestEngine
	adapters chan *dapTestAdapter
	// announce replaces what an adapter prints first.
	announce func(a *dapTestAdapter)
	// launchStatus replaces the good news of the launch script.
	launchStatus string
	handler      codeStudioHandlers
	remote       http.HandlerFunc // serves the pages with via=ssh
	header       http.Header      // of the pages, for example a cookie

	mu       sync.Mutex
	commands [][]string                            // run besides the adapters, for example rm
	source   func(x *processTestExec, path string) // plays the program that reads a file outside of the workspace
}

// dapTestDocker hides the address of the fake engine: it is not the one of the settings.
type dapTestDocker struct{ codeStudioDockerAdapter }

// dapTestAdapter is the start of one adapter.
type dapTestAdapter struct {
	*processTestExec
	t        *testing.T
	language string
	root     string
	program  string
	folder   string
	private  string // folder with the socket of js-debug
	port     int
	conns    chan *dapTestConn // one per connection, or one for stdin and stdout
	listener net.Listener
}

func newDAPTestServer(t *testing.T) *dapTestServer {
	t.Helper()
	engine, docker := newProcessTestEngine(t)
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	log := &lockedLog{}
	s.Logger = slog.New(slog.NewTextHandler(log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	env := &dapTestServer{runTestServer: runTestServer{Server: s, log: log}, engine: engine,
		adapters: make(chan *dapTestAdapter, 16), handler: codeStudioHandlers{server: s, docker: dapTestDocker{docker}}}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/code-studio/dap", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("via") == "ssh" {
			env.remote(w, r)
			return
		}
		env.handler.handleDAP(w, r)
	})
	srv := httptest.NewServer(mux)
	env.url = srv.URL
	go env.play(t)
	t.Cleanup(func() {
		if t.Failed() {
			t.Log(log)
		}
		s.shutdownCodeStudioDebuggers(dapTestWait)
		srv.Close()
		env.requireNothingLeft(t)
	})
	return env
}

// play answers the execs of the bridge.
func (env *dapTestServer) play(t *testing.T) {
	for x := env.engine.next(); x != nil; x = env.engine.next() {
		at := slices.Index(x.Cmd, "aurago-dap")
		if len(x.Cmd) > 4 && x.Cmd[3] == "aurago-run" {
			if env.launchStatus != "" {
				x.send(1, "[aurago-start "+x.Cmd[4]+" "+env.launchStatus+"]")
				env.engine.finish(x, 126)
				continue
			}
			startedOK(x, x.Cmd[4])
		}
		switch {
		case at > 0:
			a := &dapTestAdapter{processTestExec: x, t: t, folder: x.Cmd[5], root: x.Cmd[at+1], program: x.Cmd[at+2], conns: make(chan *dapTestConn, 32)}
			for language, adapter := range codeStudioDAPAdapters {
				if adapter.script == x.Cmd[at-1] {
					a.language = language
				}
			}
			if env.announce != nil {
				env.announce(a)
			} else {
				a.ready()
			}
			env.adapters <- a
		case slices.Contains(x.Cmd, "aurago-source"):
			env.mu.Lock()
			source := env.source
			env.mu.Unlock()
			go source(x, x.Cmd[len(x.Cmd)-2])
		case slices.Contains(x.Cmd, "-S"):
			go tunnelTestHelper(x)
		default:
			env.mu.Lock()
			env.commands = append(env.commands, x.Cmd)
			env.mu.Unlock()
			env.engine.finish(x, 0)
		}
	}
}

func (e *processTestEngine) finish(x *processTestExec, code int) {
	e.set(func() { x.state = codeStudioExecState{ExitCode: &code} })
	_ = x.conn.Close()
}

// ready says what the scripts and adapters say, and serves the port if there is one.
func (a *dapTestAdapter) ready() {
	a.send(1, "aurago-dap ready "+a.root+"\n")
	if !codeStudioDAPAdapters[a.language].listens {
		a.conns <- newDAPTestConn(a.t, a.reader, func(raw []byte) error {
			for part := range slices.Chunk(raw, 60_000) {
				a.send(1, string(part))
			}
			return nil
		}, a.conn.Close)
		return
	}
	a.listen()
	if a.language == "node" {
		a.send(1, a.hide())
		return
	}
	a.send(1, fmt.Sprintf("DAP server listening at: 127.0.0.1:%d\n", a.port))
}

// hide lets the port of the adapter play a socket and returns what the script then says.
func (a *dapTestAdapter) hide() string {
	nonce, _ := newContainerTerminalNonce()
	a.private = "/tmp/aurago-dap-" + nonce[:8]
	socket := codeStudioDAPSocketIn(a.private)
	tunnelTestSockets.Store(socket, a.port)
	a.t.Cleanup(func() { tunnelTestSockets.Delete(socket) })
	return "aurago-dap folder " + a.private + "\nDebug server listening at " + socket + "\n"
}

func (a *dapTestAdapter) listen() {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		a.t.Error(err)
		return
	}
	a.listener, a.port = listener, listener.Addr().(*net.TCPAddr).Port
	a.t.Cleanup(func() { _ = listener.Close() })
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			a.conns <- newDAPTestConn(a.t, conn, func(raw []byte) error { _, err := conn.Write(raw); return err }, conn.Close)
		}
	}()
}

func (env *dapTestServer) adapter(t *testing.T) *dapTestAdapter {
	t.Helper()
	select {
	case a := <-env.adapters:
		return a
	case <-time.After(dapTestWait):
		t.Fatal("no adapter was started")
		return nil
	}
}

// connection returns the next connection of the bridge to the adapter.
func (a *dapTestAdapter) connection(t *testing.T) *dapTestConn {
	t.Helper()
	select {
	case c := <-a.conns:
		return c
	case <-time.After(dapTestWait):
		t.Fatal("the bridge did not connect to the adapter")
		return nil
	}
}

func (a *dapTestAdapter) requireNoConnection(t *testing.T) {
	t.Helper()
	select {
	case <-a.conns:
		t.Fatal("the bridge connected to the adapter")
	case <-time.After(200 * time.Millisecond):
	}
}

// ended returns how often the bridge has ended the processes of the tag.
func (env *dapTestServer) ended(tag string) int {
	env.engine.mu.Lock()
	defer env.engine.mu.Unlock()
	ends := 0
	for _, x := range env.engine.execs {
		if slices.Contains(x.Cmd, "aurago-end-group") && slices.Contains(x.Cmd, tag) {
			ends++
		}
	}
	return ends
}

// waitPrinted returns when error output of the adapter has arrived.
func (env *dapTestServer) waitPrinted(t *testing.T) {
	t.Helper()
	waitDAPTest(t, "the error output of the adapter", func() bool {
		env.codeStudioDebug.mu.Lock()
		defer env.codeStudioDebug.mu.Unlock()
		for _, session := range env.codeStudioDebug.sessions {
			return session.printed.String() != ""
		}
		return false
	})
}

func (a *dapTestAdapter) tag() string {
	return strings.TrimPrefix(a.Env[len(a.Env)-1], codeStudioSessionEnv+"=")
}

func (env *dapTestServer) ran() string {
	env.mu.Lock()
	defer env.mu.Unlock()
	lines := make([]string, 0, len(env.commands))
	for _, command := range env.commands {
		lines = append(lines, strings.Join(command, " "))
	}
	return strings.Join(lines, "\n")
}

// requireSessionOver checks that nothing of a debug session is left on either side.
func (env *dapTestServer) requireSessionOver(t *testing.T, a *dapTestAdapter) {
	t.Helper()
	waitDAPTest(t, "the end of the debug session", func() bool {
		env.codeStudioDebug.mu.Lock()
		defer env.codeStudioDebug.mu.Unlock()
		return len(env.codeStudioDebug.sessions) == 0 && len(env.codeStudioDebug.links) == 0
	})
	if a != nil {
		if tag, ok := parseCodeStudioProcessTag(a.tag()); !ok || tag.Kind != codeStudioProcessDAP || env.ended(a.tag()) == 0 {
			t.Errorf("the processes of %q were not ended", a.tag())
		}
		for _, left := range []string{a.program, a.private} {
			if left != "" && !strings.Contains(env.ran(), "rm -rf "+left) {
				t.Errorf("%s is still there; commands: %s", left, env.ran())
			}
		}
	}
	env.requireNothingLeft(t)
	waitDAPTest(t, "the goroutines of the debugger", func() bool { return dapTestGoroutines() == "" })
}

func waitDAPTest(t *testing.T, what string, done func() bool) {
	t.Helper()
	for deadline := time.Now().Add(dapTestWait); !done(); time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("timed out: %s\n%s", what, dapTestGoroutines())
		}
	}
}

func dapTestGoroutines() string {
	stacks := make([]byte, 4<<20)
	stacks = stacks[:runtime.Stack(stacks, true)]
	var left []string
	for _, stack := range strings.Split(string(stacks), "\n\n") {
		if strings.Contains(stack, "server.(*codeStudioDAP") || strings.Contains(stack, "server.codeStudioWithin") || strings.Contains(stack, "server.(*codeStudioTunnelConn)") {
			left = append(left, stack)
		}
	}
	return strings.Join(left, "\n\n")
}

// ---- The adapter side of a connection ----

type dapTestConn struct {
	t     *testing.T
	got   chan string
	write func([]byte) error
	close func() error
}

func newDAPTestConn(t *testing.T, in io.Reader, write func([]byte) error, closeConn func() error) *dapTestConn {
	c := &dapTestConn{t: t, got: make(chan string, 4096), write: write, close: closeConn}
	reader, ok := in.(*bufio.Reader)
	if !ok || reader.Size() < codeStudioLSPReadBuffer {
		reader = bufio.NewReaderSize(in, codeStudioLSPReadBuffer)
	}
	go func() {
		defer close(c.got)
		for {
			raw, err := readCodeStudioLSPMessage(reader)
			if err != nil {
				return
			}
			c.got <- string(raw)
		}
	}()
	return c
}

func (c *dapTestConn) send(messages ...string) {
	c.t.Helper()
	for _, raw := range messages {
		if err := c.write(fmt.Appendf(nil, "Content-Length: %d\r\n\r\n%s", len(raw), raw)); err != nil {
			c.t.Errorf("adapter write: %v", err)
		}
	}
}

// next returns the next message of the bridge; "" is the end of the connection.
func (c *dapTestConn) next(t *testing.T) string {
	t.Helper()
	select {
	case raw := <-c.got:
		return raw
	case <-time.After(dapTestWait):
		t.Fatal("no message for the adapter")
		return ""
	}
}

func (c *dapTestConn) requireNext(t *testing.T, want string) {
	t.Helper()
	if got := c.next(t); got != want {
		t.Fatalf("the adapter got\n%s\nwant\n%s", got, want)
	}
}

func (c *dapTestConn) requireSilence(t *testing.T) {
	t.Helper()
	select {
	case raw, open := <-c.got:
		if open {
			t.Fatalf("the adapter got %s", raw)
		}
	case <-time.After(200 * time.Millisecond):
	}
}

// requireDisconnect waits for the disconnect request and answers it.
func (c *dapTestConn) requireDisconnect(t *testing.T, terminate bool) {
	t.Helper()
	raw := c.next(t)
	var request struct {
		Seq       int64
		Command   string
		Arguments struct{ TerminateDebuggee bool }
	}
	if json.Unmarshal([]byte(raw), &request) != nil || request.Command != "disconnect" || request.Arguments.TerminateDebuggee != terminate {
		t.Fatalf("the adapter got %s, want a disconnect with terminateDebuggee %t", raw, terminate)
	}
	c.send(fmt.Sprintf(`{"seq":900,"type":"response","request_seq":%d,"command":"disconnect","success":true}`, request.Seq))
}

// ---- The page ----

type dapTestPage struct {
	*websocket.Conn
	id string
}

func dapTestID(n int) string { return fmt.Sprintf("%032x", n) }

// page opens the socket of a session. more are query parameters such as "parent=...".
func (env *dapTestServer) page(t *testing.T, adapter string, id int, more ...string) *dapTestPage {
	t.Helper()
	conn, response, err := env.dial(adapter, id, more...)
	if err != nil {
		t.Fatalf("open a debug socket: %v %v", err, response)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return &dapTestPage{conn, dapTestID(id)}
}

func (env *dapTestServer) dial(adapter string, id int, more ...string) (*websocket.Conn, *http.Response, error) {
	query := strings.Join(append([]string{"adapter=" + adapter, "session=" + dapTestID(id)}, more...), "&")
	header := http.Header{"Origin": {env.url}}
	maps.Copy(header, env.header)
	return websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(env.url, "http")+"/api/code-studio/dap?"+query, header)
}

func (p *dapTestPage) send(t *testing.T, messages ...string) {
	t.Helper()
	for _, raw := range messages {
		if err := p.WriteMessage(websocket.TextMessage, []byte(raw)); err != nil {
			t.Fatalf("page write: %v", err)
		}
	}
}

func (p *dapTestPage) next(t *testing.T) string {
	t.Helper()
	_ = p.SetReadDeadline(time.Now().Add(dapTestWait))
	kind, raw, err := p.ReadMessage()
	if err != nil || kind != websocket.TextMessage {
		t.Fatalf("page read: kind %d, %v", kind, err)
	}
	return string(raw)
}

func (p *dapTestPage) requireNext(t *testing.T, want string) {
	t.Helper()
	if got := p.next(t); got != want {
		t.Fatalf("the page got\n%s\nwant\n%s", got, want)
	}
}

// requireClose reads to the end and returns the messages before it, and the reason.
func (p *dapTestPage) requireClose(t *testing.T, code int) (messages []string, reason string) {
	t.Helper()
	for {
		_ = p.SetReadDeadline(time.Now().Add(2 * dapTestWait))
		_, raw, err := p.ReadMessage()
		if err == nil {
			messages = append(messages, string(raw))
			continue
		}
		var closed *websocket.CloseError
		if !errors.As(err, &closed) || closed.Code != code {
			t.Fatalf("the page was closed with %v after %q, want %d", err, messages, code)
		}
		return messages, closed.Text
	}
}

// requireNotice reads to the end and checks the explanation in the last message.
func (p *dapTestPage) requireNotice(t *testing.T, closeCode int, notice, text string) (before []string) {
	t.Helper()
	messages, reason := p.requireClose(t, closeCode)
	if len(messages) == 0 {
		t.Fatalf("no explanation before the close, reason %q", reason)
	}
	last := messages[len(messages)-1]
	requireDAPNotice(t, last, notice, text)
	if reason != codeStudioLSPCloseReason(text) {
		t.Errorf("reason = %q, want %q", reason, text)
	}
	return messages[:len(messages)-1]
}

func requireDAPNotice(t *testing.T, raw, code, text string) {
	t.Helper()
	var event struct {
		Seq         int
		Type, Event string
		Body        struct {
			Category, Output string
			Data             struct{ Code, Tool string }
		}
	}
	if json.Unmarshal([]byte(raw), &event) != nil || event.Type != "event" || event.Event != "output" || event.Body.Category != "important" ||
		event.Body.Data.Code != code || event.Body.Output != text+"\n" {
		t.Fatalf("the page got %s, want the notice %s %q", raw, code, text)
	}
}

// requireRefusal checks an answer of the bridge in place of the adapter.
func (p *dapTestPage) requireRefusal(t *testing.T, seq int, code string) {
	t.Helper()
	raw := p.next(t)
	var answer struct {
		Type, Message string
		RequestSeq    int `json:"request_seq"`
		Success       *bool
		Body          struct {
			Error struct {
				ID       int
				Format   string
				ShowUser bool
			}
		}
	}
	if json.Unmarshal([]byte(raw), &answer) != nil || answer.Type != "response" || answer.RequestSeq != seq || answer.Success == nil || *answer.Success ||
		answer.Message != code || answer.Body.Error.Format == "" || !answer.Body.Error.ShowUser {
		t.Fatalf("the page got %s, want the refusal %s of request %d", raw, code, seq)
	}
}
