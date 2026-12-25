package server

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/gorilla/websocket"
)

const (
	// codeStudioRunInputLimit is the largest frame a page may send.
	codeStudioRunInputLimit = 64 << 10
	// codeStudioRunFrameWait bounds one frame to the page. A page that sleeps longer
	// comes back with its offset.
	codeStudioRunFrameWait = 30 * time.Second
	// codeStudioRunFrameGap is the least time between two small frames: a program that
	// writes line by line would otherwise cost one frame per line.
	codeStudioRunFrameGap = 10 * time.Millisecond
	// codeStudioRunCloseWait is how long the page has to answer the close frame. Closing
	// earlier can cost it the last frames.
	codeStudioRunCloseWait = 3 * time.Second
)

// codeStudioRunMessage is a text frame to the page. Binary frames carry the output.
type codeStudioRunMessage struct {
	Type       string            `json:"type"`              // hello, gap, run or exit
	Run        *codeStudioRun    `json:"run,omitempty"`     // hello and run
	Offset     *int64            `json:"offset,omitempty"`  // hello and gap: of the next output byte
	Skipped    *int64            `json:"skipped,omitempty"` // hello and gap: bytes that are no longer kept
	State      string            `json:"state,omitempty"`   // exit, and the rest too
	ExitCode   **int             `json:"exit_code,omitempty"`
	Reason     string            `json:"reason,omitempty"`
	ReasonCode string            `json:"reason_code,omitempty"`
	Left       codeStudioRunRest `json:"left,omitzero"`
	EndedAt    *time.Time        `json:"ended_at,omitempty"`
}

// handleRunStream is GET /api/code-studio/runs/{id}/stream?from=, a WebSocket.
func (h codeStudioHandlers) handleRunStream(w http.ResponseWriter, r *http.Request) {
	done, ok := h.permitSocket(w, r)
	if !ok {
		return
	}
	defer done()
	workspace, err := h.runWorkspace(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	runs, err := h.runService()
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	entry, err := runs.find(workspace, r.PathValue("id"))
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	from, _ := strconv.ParseInt(r.URL.Query().Get("from"), 10, 64)
	conn, err := codeStudioWSUpgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	serveCodeStudioRunStream(r.Context(), conn, entry, max(from, 0))
}

// serveCodeStudioRunStream shows a run to one page: it sends the output from an offset
// on and passes input to the program. The caller's goroutine writes, a second one reads.
// The run does not depend on it: it goes on when the user logs out.
func serveCodeStudioRunStream(ctx context.Context, conn *websocket.Conn, entry *codeStudioRunEntry, from int64) {
	socket := newCodeStudioSocket(ctx, conn)
	ctx, leave := context.WithCancel(socket.open)
	pageGone := make(chan struct{})
	go func() {
		defer close(pageGone)
		defer leave()
		readCodeStudioRunInput(ctx, socket, entry)
	}()
	defer func() {
		leave()
		socket.leave()
		<-pageGone
	}()

	stream := codeStudioRunStream{conn: conn, entry: entry, next: from}
	finished, err := stream.write(ctx)
	switch {
	case !socket.passes(): // the socket says why, also when the run has ended with the access
	case finished:
		stream.close(websocket.CloseNormalClosure, "run ended")
	case err != nil:
		return
	}
	select {
	case <-pageGone:
	case <-socket.ctx.Done():
	case <-time.After(codeStudioRunCloseWait):
	}
}

func readCodeStudioRunInput(ctx context.Context, socket *codeStudioSocket, entry *codeStudioRunEntry) {
	conn := socket.conn
	conn.SetReadLimit(codeStudioRunInputLimit)
	pongWait := dockerManagerTerminalServeOptions.PongWait
	conn.SetPongHandler(func(string) error { return conn.SetReadDeadline(time.Now().Add(pongWait)) })
	for {
		_ = conn.SetReadDeadline(time.Now().Add(pongWait))
		kind, payload, err := conn.ReadMessage()
		if err != nil {
			return
		}
		if ctx.Err() != nil || !socket.passes() {
			continue // only the answer to our close frame counts now
		}
		if kind == websocket.BinaryMessage {
			if len(payload) > 0 {
				entry.send(ctx, codeStudioRunInput{data: payload})
			}
			continue
		}
		if size, ok := parseContainerTerminalResize(payload); ok {
			entry.resize(size.Cols, size.Rows)
			continue
		}
		var message struct {
			Type string `json:"type"`
		}
		if json.Unmarshal(payload, &message) == nil && message.Type == "eof" {
			entry.send(ctx, codeStudioRunInput{eof: true})
		}
	}
}

type codeStudioRunStream struct {
	conn    *websocket.Conn
	entry   *codeStudioRunEntry
	next    int64 // offset of the next byte for the page
	version int   // of the run the page knows
}

func (s *codeStudioRunStream) send(message codeStudioRunMessage) error {
	payload, err := json.Marshal(message)
	if err != nil {
		return err
	}
	_ = s.conn.SetWriteDeadline(time.Now().Add(codeStudioRunFrameWait))
	return s.conn.WriteMessage(websocket.TextMessage, payload)
}

func (s *codeStudioRunStream) close(code int, reason string) {
	_ = s.conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, reason), time.Now().Add(codeStudioLSPCloseWriteWait))
}

// write sends until the run is over and the page has all of it (finished), the page is
// gone or ctx ends. It pings from here too, so that a ping never waits for a frame.
func (s *codeStudioRunStream) write(ctx context.Context) (finished bool, err error) {
	run, version := s.entry.current()
	part := s.entry.output.read(s.next)
	skipped := max(part.offset-s.next, 0)
	s.next, s.version = part.offset, version
	offset := s.next
	if err := s.send(codeStudioRunMessage{Type: "hello", Run: &run, Offset: &offset, Skipped: &skipped}); err != nil {
		return false, err
	}
	ping := time.NewTicker(dockerManagerTerminalServeOptions.PingInterval)
	defer ping.Stop()
	gap := time.NewTimer(0)
	defer gap.Stop()
	var sent time.Time
	for {
		part := s.entry.output.read(s.next)
		if wait := codeStudioRunFrameGap - time.Since(sent); part.last && !part.closed && len(part.data) > 0 && len(part.data) < codeStudioRunBlock/2 && wait > 0 {
			gap.Reset(wait)
			select {
			case <-ctx.Done():
				return false, nil
			case <-gap.C:
			}
			part = s.entry.output.read(s.next)
		}
		if part.offset > s.next {
			skipped, offset := part.offset-s.next, part.offset
			if err := s.send(codeStudioRunMessage{Type: "gap", Offset: &offset, Skipped: &skipped}); err != nil {
				return false, err
			}
			s.next = part.offset
		}
		if len(part.data) > 0 {
			_ = s.conn.SetWriteDeadline(time.Now().Add(codeStudioRunFrameWait))
			if err := s.conn.WriteMessage(websocket.BinaryMessage, part.data); err != nil {
				return false, err
			}
			s.next += int64(len(part.data))
			sent = time.Now()
		}
		if err := s.sendChange(); err != nil {
			return false, err
		}
		if part.closed {
			return true, s.sendExit()
		}
		changed := part.changed
		if changed == nil { // there may be more
			if ctx.Err() != nil {
				return false, nil
			}
			select {
			case <-ping.C:
				if err := s.ping(); err != nil {
					return false, err
				}
			default:
			}
			continue
		}
		select {
		case <-ctx.Done():
			return false, nil
		case <-changed:
		case <-ping.C:
			if err := s.ping(); err != nil {
				return false, err
			}
		}
	}
}

func (s *codeStudioRunStream) ping() error {
	return s.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(containerTerminalPingWriteWait))
}

// sendChange tells about a requested or failed stop while the program runs.
func (s *codeStudioRunStream) sendChange() error {
	run, version := s.entry.current()
	if version == s.version || run.State != codeStudioRunRunning {
		return nil
	}
	s.version = version
	return s.send(codeStudioRunMessage{Type: "run", Run: &run})
}

func (s *codeStudioRunStream) sendExit() error {
	run := s.entry.snapshot()
	return s.send(codeStudioRunMessage{Type: "exit", State: run.State, ExitCode: &run.ExitCode, Reason: run.Reason,
		ReasonCode: run.ReasonCode, Left: run.Left, EndedAt: run.EndedAt})
}
