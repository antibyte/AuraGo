package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

// codeStudioDAPPage is a page behind its socket. One goroutine reads from the first
// moment on, so that a page that leaves ends a start as well. Only the goroutine that serves
// the page writes.
type codeStudioDAPPage struct {
	server   *Server
	socket   *codeStudioSocket
	conn     *websocket.Conn // of socket
	ctx      context.Context // ends with socket.open and when the page has left
	cancel   context.CancelCauseFunc
	messages chan []byte
	gone     chan struct{} // closed when nobody reads any longer
	said     bool
}

// openCodeStudioDAPPage takes the context of a request that permitSocket has admitted.
func (s *Server) openCodeStudioDAPPage(admitted context.Context, conn *websocket.Conn) *codeStudioDAPPage {
	// Some messages wait during the start, so that the reader gets on to the end of the page.
	p := &codeStudioDAPPage{server: s, socket: newCodeStudioSocket(admitted, conn), conn: conn, messages: make(chan []byte, 4), gone: make(chan struct{})}
	p.ctx, p.cancel = context.WithCancelCause(p.socket.open)
	context.AfterFunc(p.ctx, p.closeSoon)
	go p.read()
	return p
}

func (p *codeStudioDAPPage) read() {
	defer close(p.gone)
	p.conn.SetReadLimit(codeStudioDAPMessageLimit)
	pongWait := dockerManagerTerminalServeOptions.PongWait
	p.conn.SetPongHandler(func(string) error { return p.conn.SetReadDeadline(time.Now().Add(pongWait)) })
	for {
		_ = p.conn.SetReadDeadline(time.Now().Add(pongWait))
		kind, raw, err := p.conn.ReadMessage()
		switch {
		case errors.Is(err, websocket.ErrReadLimit):
			p.cancel(codeStudioDAPEnd{Close: websocket.CloseMessageTooBig, Reason: "the message is larger than 8 MiB"})
			// The close frame is out. It would be lost if the rest of the message met a closed connection.
			_ = p.conn.SetReadDeadline(time.Now().Add(codeStudioDAPCloseWait))
			_, _ = io.Copy(io.Discard, p.conn.NetConn())
			return
		case err != nil:
			p.failed(err)
			return
		case kind != websocket.TextMessage:
			p.cancel(codeStudioDAPEnd{Close: websocket.CloseUnsupportedData, Code: "debugger_message_invalid", Reason: "A debug message must be a text frame."})
		}
		select {
		case <-p.ctx.Done():
			continue // only the answer to the close frame counts now
		default:
		}
		select {
		case p.messages <- raw:
		case <-p.ctx.Done():
		}
	}
}

// send waits for a slow page. The adapter waits too then, and with it the program.
func (p *codeStudioDAPPage) send(raw []byte) error {
	_ = p.conn.SetWriteDeadline(time.Now().Add(dockerManagerTerminalServeOptions.PongWait))
	err := p.conn.WriteMessage(websocket.TextMessage, raw)
	if err != nil {
		p.failed(err)
	}
	return err
}

func (p *codeStudioDAPPage) ping() error {
	err := p.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(containerTerminalPingWriteWait))
	if err != nil {
		p.failed(err)
	}
	return err
}

func (p *codeStudioDAPPage) failed(err error) {
	var network net.Error
	if errors.As(err, &network) && network.Timeout() {
		p.cancel(codeStudioDAPPageLost)
		return
	}
	p.cancel(codeStudioDAPPageGone)
}

// passes reports whether a message of the page may still reach the adapter.
func (p *codeStudioDAPPage) passes() bool { return p.ctx.Err() == nil && p.socket.passes() }

// cause returns why ctx has ended.
func (p *codeStudioDAPPage) cause() codeStudioDAPEnd { return p.server.codeStudioDAPCause(p.ctx) }

// closeSoon gives a page time for what is still under way to it, and no more: the end of a
// session does not wait for a page that has stopped reading.
func (p *codeStudioDAPPage) closeSoon() { time.AfterFunc(codeStudioDAPCloseWait, p.socket.leave) }

// say explains the end, unless the socket does that itself because the access has ended. The
// page hears it before the cleanup, which takes a while; one that wants a new session waits
// for that, see codeStudioDAPSessions. The connection stays open for its answer to the close
// frame (see end): closing at once, as codeStudioSocket.close does, can cost it the messages
// before that when it is writing itself.
func (p *codeStudioDAPPage) say(end codeStudioDAPEnd) {
	if p.said {
		return
	}
	p.said = true
	p.cancel(end)
	if end == codeStudioDAPNoAccess { // another socket of the page may have noticed it first
		select {
		case <-p.socket.open.Done():
		case <-time.After(2 * codeStudioAccessCheck):
		}
	}
	if !p.socket.passes() {
		return
	}
	if end.Detail != "" {
		_ = p.send(codeStudioDAPOutput(end.Detail))
	}
	if end.Code != "" {
		_ = p.send(codeStudioDAPNoticeEvent(end.Reason, codeStudioDAPNoticeData{end.Code, end.Tool, end.Refused}))
	}
	_ = p.conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(end.Close, codeStudioLSPCloseReason(end.Reason)),
		time.Now().Add(codeStudioLSPCloseWriteWait))
}

// end returns when nothing of the socket is left.
func (p *codeStudioDAPPage) end(end codeStudioDAPEnd) {
	p.say(end)
	<-p.gone
	p.socket.leave()
}

// ---- Messages of the bridge itself, all with "seq":0 ----

type codeStudioDAPOutputBody struct {
	Category string                   `json:"category"`
	Output   string                   `json:"output"`
	Data     *codeStudioDAPNoticeData `json:"data,omitempty"`
}

type codeStudioDAPNoticeData struct {
	Code    string                `json:"code"`
	Tool    string                `json:"tool,omitempty"`
	Refused *codeStudioDebugDoubt `json:"refused,omitempty"` // as in GET /api/code-studio/tools
}

// codeStudioDAPNotice is an output event with a reason of the bridge. The code in body.data
// lets the page show its own text.
func codeStudioDAPNotice(code, text, tool string) []byte {
	return codeStudioDAPNoticeEvent(text, codeStudioDAPNoticeData{Code: code, Tool: tool})
}

func codeStudioDAPNoticeEvent(text string, data codeStudioDAPNoticeData) []byte {
	return codeStudioDAPOutputEvent(codeStudioDAPOutputBody{Category: "important", Output: text + "\n", Data: &data})
}

// codeStudioDAPOutput is an output event with what the adapter printed.
func codeStudioDAPOutput(text string) []byte {
	return codeStudioDAPOutputEvent(codeStudioDAPOutputBody{Category: "stderr", Output: strings.TrimRight(text, "\n") + "\n"})
}

func codeStudioDAPOutputEvent(body codeStudioDAPOutputBody) []byte {
	raw, _ := json.Marshal(struct {
		Seq   int                     `json:"seq"`
		Type  string                  `json:"type"`
		Event string                  `json:"event"`
		Body  codeStudioDAPOutputBody `json:"body"`
	}{0, "event", "output", body})
	return raw
}

// codeStudioDAPRefusal answers a request in place of the adapter.
func codeStudioDAPRefusal(request codeStudioDAPMessage, code, text string) []byte {
	raw, _ := json.Marshal(map[string]any{"seq": 0, "type": "response", "request_seq": request.seq, "command": request.command, "success": false,
		"message": code, "body": map[string]any{"error": map[string]any{"id": 1, "format": text, "showUser": true}}})
	return raw
}
