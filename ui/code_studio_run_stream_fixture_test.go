package ui

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/gorilla/websocket"
)

// The stream of a run for the browser tests, see code_studio_runs_fixture_test.go.

func (f *csRunsFixture) stream(w http.ResponseWriter, r *http.Request) {
	if !f.admitted(w, "STREAM", "/runs/"+r.PathValue("id"), true) {
		return
	}
	f.mu.Lock()
	run := f.find(r.PathValue("id"))
	f.mu.Unlock()
	if run == nil {
		csWriteRefusal(w, csRefuse(404, "run_not_found", "This run no longer exists."))
		return
	}
	upgrader := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	gone := false
	f.mu.Lock()
	f.sockets[conn] = true
	f.mu.Unlock()
	go func() {
		for {
			kind, data, err := conn.ReadMessage()
			f.mu.Lock()
			if err != nil {
				gone = true
				delete(f.sockets, conn)
				f.changed.Broadcast()
				f.mu.Unlock()
				return
			}
			var message struct {
				Type       string
				Cols, Rows int
			}
			if kind == websocket.BinaryMessage {
				f.typed(run, data)
			} else if json.Unmarshal(data, &message) == nil && message.Type == "resize" {
				run.sizes = append(run.sizes, fmt.Sprintf("%dx%d", message.Cols, message.Rows))
			} else if message.Type == "eof" && !run.PTY && run.program.Echo {
				f.finish(run, "exited", 0, "")
			}
			f.mu.Unlock()
		}
	}()
	f.follow(conn, run, r.URL.Query().Get("from"), &gone)
	// The page answers the close, and then its own end is over too.
	f.mu.Lock()
	defer f.mu.Unlock()
	for deadline := time.Now().Add(time.Second); !gone && time.Now().Before(deadline); {
		f.mu.Unlock()
		time.Sleep(5 * time.Millisecond)
		f.mu.Lock()
	}
}

const (
	csRunRing  = 2 << 20
	csRunFrame = 32 << 10
)

func (f *csRunsFixture) follow(conn *websocket.Conn, run *csRun, from string, gone *bool) {
	asked, _ := strconv.ParseInt(from, 10, 64)
	f.mu.Lock()
	defer f.mu.Unlock()
	// The sending is done without the lock, so that a slow page holds up nobody else.
	send := func(kind int, value any) bool {
		data, isBytes := value.([]byte)
		if !isBytes {
			data, _ = json.Marshal(value)
		}
		f.mu.Unlock()
		err := conn.WriteMessage(kind, data)
		f.mu.Lock()
		return err == nil && !*gone
	}
	skip := func() int64 { // the server has only the last 2 MB
		first := max(run.Bytes-csRunRing, 0)
		skipped := max(first-asked, 0)
		asked = min(max(asked, first), run.Bytes)
		return skipped
	}
	state := func() string { return fmt.Sprint(run.Stopping, run.ReasonCode, run.Left) }
	skipped, told := skip(), state()
	if !send(websocket.TextMessage, map[string]any{"type": "hello", "run": *run, "offset": asked, "skipped": skipped}) {
		return
	}
	for !*gone {
		if skipped := skip(); skipped > 0 && !send(websocket.TextMessage, map[string]any{"type": "gap", "offset": asked, "skipped": skipped}) {
			return
		}
		if asked < run.Bytes {
			part := bytes.Clone(run.output[asked:min(asked+csRunFrame, run.Bytes)])
			asked += int64(len(part))
			if !send(websocket.BinaryMessage, part) {
				return
			}
			continue
		}
		if run.State != "running" {
			exit := map[string]any{"type": "exit", "state": run.State, "exit_code": run.ExitCode, "ended_at": run.EndedAt}
			if run.ReasonCode != "" {
				exit["reason"], exit["reason_code"] = run.Reason, run.ReasonCode
			}
			if run.Left != nil {
				exit["left"] = run.Left
			}
			if send(websocket.TextMessage, exit) {
				_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseNormalClosure, "run ended"), time.Now().Add(time.Second))
			}
			return
		}
		if now := state(); now != told {
			told = now
			if !send(websocket.TextMessage, map[string]any{"type": "run", "run": *run}) {
				return
			}
			continue
		}
		f.changed.Wait()
	}
}
