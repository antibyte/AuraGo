package ui

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

const (
	codeStudioDAPPath = "/api/code-studio/dap"
	codeStudioReplay  = "js/desktop/apps/code-studio/dap-replay.fixture.cjs"
)

// fakeCodeStudioDAP plays the debugger bridge of AuraGo with the recordings of the real adapters. The playing itself is
// done by dap-replay.fixture.cjs, which also has the options; this is the way between its sockets and those of a browser.
// What the page sends and no recording fits is an error of the test.
//
//	fake := newFakeCodeStudioDAP(t, map[string]any{"recording": "go-steps"})
//	page, backend := newCodeStudioBrowserOver(t, fake.over)
type fakeCodeStudioDAP struct {
	t     *testing.T
	stdin io.WriteCloser

	mu      sync.Mutex // also keeps the lines to the player and the frames of each socket apart
	sockets map[int]*fakeDAPSocket
	opened  int
	sent    []fakeDAPMessage
	misfits []string
	refuse  *fakeDAPRefusal
}

type fakeDAPSocket struct {
	conn    *websocket.Conn
	session string
	closed  bool
}

type fakeDAPMessage struct {
	Socket    int             `json:"-"`
	Type      string          `json:"type"`
	Seq       int64           `json:"seq"`
	Request   int64           `json:"request_seq"`
	Command   string          `json:"command"`
	Event     string          `json:"event"`
	Success   bool            `json:"success"`
	Arguments json.RawMessage `json:"arguments"`
}

type fakeDAPRefusal struct {
	status int
	code   string
}

func newFakeCodeStudioDAP(t *testing.T, options map[string]any) *fakeCodeStudioDAP {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("NOT CHECKED: node is not installed")
	}
	player := exec.Command(node, codeStudioReplay)
	stdin, err := player.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	stdout, err := player.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	var problems bytes.Buffer
	player.Stderr = &problems
	if err := player.Start(); err != nil {
		t.Fatal(err)
	}
	f := &fakeCodeStudioDAP{t: t, stdin: stdin, sockets: map[int]*fakeDAPSocket{}}
	read := make(chan struct{})
	go func() {
		defer close(read)
		f.play(stdout)
	}()
	t.Cleanup(func() {
		_ = stdin.Close() // the player ends with its input
		late := time.AfterFunc(5*time.Second, func() { _ = player.Process.Kill() })
		<-read
		err := player.Wait()
		late.Stop()
		if err != nil {
			t.Errorf("the player of the recordings: %v\n%s", err, problems.String())
		}
		for _, misfit := range f.takeMisfits() {
			t.Errorf("no recording fits: %s", misfit)
		}
	})
	f.tell(map[string]any{"options": options})
	return f
}

// set changes the options while it plays, for example {"disorder": {"close": {"after": 3, "code": 1012}}}.
func (f *fakeCodeStudioDAP) set(options map[string]any) { f.tell(map[string]any{"set": options}) }

// refuseWith answers the next requests without a socket. Status 0 ends that.
func (f *fakeCodeStudioDAP) refuseWith(status int, code string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.refuse = nil
	if status != 0 {
		f.refuse = &fakeDAPRefusal{status, code}
	}
}

// closeAll ends all sockets now. say is the code that the bridge names before, "" for none.
func (f *fakeCodeStudioDAP) closeAll(code int, reason, say string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, socket := range f.sockets {
		if say != "" && !socket.closed {
			f.notice(socket, say)
		}
		f.end(socket, code, reason)
	}
}

// requests returns what the page has sent of a command, on all sockets.
func (f *fakeCodeStudioDAP) requests(command string) []fakeDAPMessage {
	f.mu.Lock()
	defer f.mu.Unlock()
	var found []fakeDAPMessage
	for _, message := range f.sent {
		if message.Type == "request" && message.Command == command {
			found = append(found, message)
		}
	}
	return found
}

// starts returns how many sockets the page has opened, the refused ones too.
func (f *fakeCodeStudioDAP) starts() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.opened
}

// takeMisfits is for a test that expects some.
func (f *fakeCodeStudioDAP) takeMisfits() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	misfits := f.misfits
	f.misfits = nil
	return misfits
}

// over puts the bridge in front of another server.
func (f *fakeCodeStudioDAP) over(next http.Handler) http.Handler {
	upgrader := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != codeStudioDAPPath {
			next.ServeHTTP(w, r)
			return
		}
		status, code := http.StatusBadRequest, "invalid_request"
		f.mu.Lock()
		f.opened++
		if f.refuse != nil {
			status, code = f.refuse.status, f.refuse.code
		}
		refused := f.refuse != nil
		f.mu.Unlock()
		if refused || !websocket.IsWebSocketUpgrade(r) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "refused", "code": code})
			return
		}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		f.serve(conn, r.URL.Query())
	})
}

func (f *fakeCodeStudioDAP) serve(conn *websocket.Conn, query url.Values) {
	socket := &fakeDAPSocket{conn: conn, session: query.Get("session")}
	f.mu.Lock()
	id := f.opened
	for f.sockets[id] != nil {
		id++
	}
	double := slices.ContainsFunc(slices.Collect(maps.Values(f.sockets)), func(other *fakeDAPSocket) bool { return other.session == socket.session })
	if double {
		f.notice(socket, "debugger_session_open")
		f.end(socket, 4500, "This debug session is already open.")
	} else {
		f.sockets[id] = socket
	}
	f.mu.Unlock()
	if !double {
		f.tell(map[string]any{"socket": id, "open": map[string]string{"adapter": query.Get("adapter"), "session": socket.session, "cwd": query.Get("cwd"), "parent": query.Get("parent")}})
	}
	for {
		_, payload, err := conn.ReadMessage()
		if err != nil {
			break
		}
		if double {
			continue
		}
		message := fakeDAPMessage{Socket: id}
		if err := json.Unmarshal(payload, &message); err != nil {
			f.misfit("the page sends no JSON: " + err.Error())
			continue
		}
		f.mu.Lock()
		f.sent = append(f.sent, message)
		f.mu.Unlock()
		f.tell(map[string]any{"socket": id, "text": string(payload)})
	}
	if double {
		return
	}
	f.mu.Lock()
	delete(f.sockets, id)
	f.mu.Unlock()
	f.tell(map[string]any{"socket": id, "left": true})
}

// play carries what the recordings answer to the sockets.
func (f *fakeCodeStudioDAP) play(from io.Reader) {
	lines := bufio.NewReader(from)
	for {
		line, err := lines.ReadBytes('\n')
		if err != nil {
			return
		}
		var out struct {
			Socket int               `json:"socket"`
			Text   *string           `json:"text"`
			Close  []json.RawMessage `json:"close"`
			Misfit string            `json:"misfit"`
		}
		if err := json.Unmarshal(line, &out); err != nil {
			f.misfit("the player says " + strings.TrimSpace(string(line)))
			continue
		}
		if out.Misfit != "" {
			f.misfit(out.Misfit)
			continue
		}
		f.mu.Lock()
		socket := f.sockets[out.Socket]
		switch {
		case socket == nil || socket.closed: // the page has left
		case out.Text != nil:
			_ = socket.conn.WriteMessage(websocket.TextMessage, []byte(*out.Text))
		case len(out.Close) > 0:
			var code int
			var reason string
			_ = json.Unmarshal(out.Close[0], &code)
			if len(out.Close) > 1 {
				_ = json.Unmarshal(out.Close[1], &reason)
			}
			f.end(socket, code, reason)
		}
		f.mu.Unlock()
	}
}

// notice and end want f.mu.
func (f *fakeCodeStudioDAP) notice(socket *fakeDAPSocket, code string) {
	_ = socket.conn.WriteJSON(map[string]any{"seq": 0, "type": "event", "event": "output",
		"body": map[string]any{"category": "important", "output": "The bridge says why.\n", "data": map[string]string{"code": code}}})
}

func (f *fakeCodeStudioDAP) end(socket *fakeDAPSocket, code int, reason string) {
	if socket.closed {
		return
	}
	socket.closed = true
	if code == websocket.CloseAbnormalClosure { // a cable that is pulled
		_ = socket.conn.Close()
		return
	}
	_ = socket.conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, reason), time.Now().Add(time.Second))
	_ = socket.conn.SetReadDeadline(time.Now().Add(2 * time.Second))
}

func (f *fakeCodeStudioDAP) misfit(text string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.misfits = append(f.misfits, text)
}

func (f *fakeCodeStudioDAP) tell(value any) {
	line, err := json.Marshal(value)
	if err != nil {
		f.misfit(err.Error())
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, err := f.stdin.Write(append(line, '\n')); err != nil && !errors.Is(err, os.ErrClosed) {
		f.misfits = append(f.misfits, "the player has ended: "+err.Error())
	}
}

// ---- Does the fixture itself play right? ----

type fakeDAPLine struct {
	Socket  int             `json:"socket"`
	From    string          `json:"from"`
	Message json.RawMessage `json:"message"`
	Open    *struct {
		Adapter, Cwd, Session string
	} `json:"open"`
}

// readFakeDAPLines returns the first socket of a recording.
func readFakeDAPLines(t *testing.T, recording string) []fakeDAPLine {
	t.Helper()
	content, err := os.ReadFile(filepath.Join("testdata", "code-studio-debug", recording+".jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	var lines []fakeDAPLine
	for _, row := range strings.Split(strings.TrimSpace(string(content)), "\n")[1:] {
		var line fakeDAPLine
		if err := json.Unmarshal([]byte(row), &line); err != nil {
			t.Fatal(err)
		}
		if line.Socket == 1 {
			lines = append(lines, line)
		}
	}
	return lines
}

func dialFakeDAP(t *testing.T, address string, line fakeDAPLine) *websocket.Conn {
	t.Helper()
	query := url.Values{"adapter": {line.Open.Adapter}, "session": {strings.Repeat("ab", 16)}, "cwd": {line.Open.Cwd}}
	conn, _, err := websocket.DefaultDialer.DialContext(t.Context(), "ws"+strings.TrimPrefix(address, "http")+codeStudioDAPPath+"?"+query.Encode(), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	_ = conn.SetReadDeadline(time.Now().Add(20 * time.Second))
	return conn
}

func fakeDAPKind(raw []byte) string {
	var message fakeDAPMessage
	_ = json.Unmarshal(raw, &message)
	return message.Type + " " + message.Command + message.Event
}

// followFakeDAP sends what the recorded page has sent, each message after what it had seen by then. It returns what came.
func followFakeDAP(t *testing.T, conn *websocket.Conn, lines []fakeDAPLine) (map[string]int, error) {
	t.Helper()
	came, due := map[string]int{}, map[string]int{}
	read := func() error {
		_, payload, err := conn.ReadMessage()
		if err == nil {
			came[fakeDAPKind(payload)]++
		}
		return err
	}
	for _, line := range lines {
		switch line.From {
		case "adapter":
			due[fakeDAPKind(line.Message)]++
		case "page":
			for kind, count := range due {
				for came[kind] < count {
					if err := read(); err != nil {
						return came, err
					}
				}
			}
			if err := conn.WriteMessage(websocket.TextMessage, line.Message); err != nil {
				return came, err
			}
		}
	}
	for {
		if err := read(); err != nil {
			if !maps.Equal(came, due) {
				t.Logf("recorded %v\ncame     %v", due, came)
			}
			return came, err
		}
	}
}

func closeCodeOf(err error) int {
	var closed *websocket.CloseError
	if errors.As(err, &closed) {
		return closed.Code
	}
	return 0
}

func TestFakeCodeStudioDAPPlaysRecordings(t *testing.T) {
	for _, recording := range []string{"go-steps", "python-steps", "go-values"} {
		t.Run(recording, func(t *testing.T) {
			fake := newFakeCodeStudioDAP(t, map[string]any{"recording": recording})
			server := httptest.NewServer(fake.over(http.NotFoundHandler()))
			t.Cleanup(server.Close)
			lines := readFakeDAPLines(t, recording)
			came, err := followFakeDAP(t, dialFakeDAP(t, server.URL, lines[0]), lines)
			if closeCodeOf(err) != websocket.CloseNormalClosure {
				t.Errorf("the end is %v", err)
			}
			if came["event stopped"] == 0 || came["event terminated"] != 1 {
				t.Errorf("came %v", came)
			}
			if len(fake.requests("launch")) != 1 || fake.starts() != 1 {
				t.Errorf("%d launches on %d sockets", len(fake.requests("launch")), fake.starts())
			}
		})
	}
}

func TestFakeCodeStudioDAPOnCommand(t *testing.T) {
	const recording = "go-steps"
	lines := readFakeDAPLines(t, recording)
	start := func(t *testing.T, options map[string]any) (*fakeCodeStudioDAP, *httptest.Server) {
		fake := newFakeCodeStudioDAP(t, options)
		server := httptest.NewServer(fake.over(http.NotFoundHandler()))
		t.Cleanup(server.Close)
		return fake, server
	}
	t.Run("a close code, and the bridge says why", func(t *testing.T) {
		_, server := start(t, map[string]any{"recording": recording, "disorder": map[string]any{"close": map[string]any{"after": 2, "code": 4429, "say": "debugger_limit"}}})
		came, err := followFakeDAP(t, dialFakeDAP(t, server.URL, lines[0]), lines)
		if closeCodeOf(err) != 4429 || came["event output"] == 0 {
			t.Errorf("came %v, then %v", came, err)
		}
	})
	t.Run("all sockets at once", func(t *testing.T) {
		fake, server := start(t, map[string]any{"recording": recording})
		conn := dialFakeDAP(t, server.URL, lines[0])
		if err := conn.WriteMessage(websocket.TextMessage, lines[1].Message); err != nil {
			t.Fatal(err)
		}
		if _, _, err := conn.ReadMessage(); err != nil {
			t.Fatal(err)
		}
		fake.closeAll(1012, "The settings have changed.", "")
		if _, _, err := conn.ReadMessage(); closeCodeOf(err) != 1012 {
			t.Errorf("the end is %v", err)
		}
	})
	t.Run("a session that is open already", func(t *testing.T) {
		_, server := start(t, map[string]any{"recording": recording})
		first := dialFakeDAP(t, server.URL, lines[0])
		if err := first.WriteMessage(websocket.TextMessage, lines[1].Message); err != nil {
			t.Fatal(err)
		}
		if _, _, err := first.ReadMessage(); err != nil {
			t.Fatal(err)
		}
		second := dialFakeDAP(t, server.URL, lines[0])
		if _, payload, err := second.ReadMessage(); err != nil || !strings.Contains(string(payload), "debugger_session_open") {
			t.Errorf("the bridge says %s, %v", payload, err)
		}
		if _, _, err := second.ReadMessage(); closeCodeOf(err) != 4500 {
			t.Errorf("the end is %v", err)
		}
	})
	t.Run("no socket", func(t *testing.T) {
		fake, server := start(t, map[string]any{"recording": recording})
		fake.refuseWith(http.StatusForbidden, "desktop_readonly")
		answer, err := http.Get(server.URL + codeStudioDAPPath)
		if err != nil {
			t.Fatal(err)
		}
		defer answer.Body.Close()
		body, _ := io.ReadAll(answer.Body)
		if answer.StatusCode != http.StatusForbidden || !strings.Contains(string(body), "desktop_readonly") {
			t.Errorf("%d %s", answer.StatusCode, body)
		}
	})
	t.Run("what nobody has recorded is a misfit", func(t *testing.T) {
		fake, server := start(t, map[string]any{"recording": recording})
		conn := dialFakeDAP(t, server.URL, lines[0])
		if err := conn.WriteMessage(websocket.TextMessage, []byte(`{"seq":1,"type":"request","command":"attach","arguments":{}}`)); err != nil {
			t.Fatal(err)
		}
		if _, payload, err := conn.ReadMessage(); err != nil || !strings.Contains(string(payload), `"success":false`) {
			t.Errorf("the page gets %s, %v", payload, err)
		}
		deadline := time.Now().Add(5 * time.Second)
		var misfits []string
		for len(misfits) == 0 && time.Now().Before(deadline) {
			misfits = fake.takeMisfits()
			time.Sleep(10 * time.Millisecond)
		}
		if len(misfits) == 0 || !strings.Contains(misfits[0], "attach") {
			t.Errorf("misfits: %q", misfits)
		}
	})
}
