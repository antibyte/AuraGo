package server

import (
	"context"
	"errors"
	"io"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// A terminal, the output of a run, a language server and a debugger live on long after
// the request that opened them was checked. Whoever opened one may lose the right to it
// meanwhile: by a logout, a revoked token or a setting.

const (
	codeStudioAccessCheck = 250 * time.Millisecond
	// codeStudioAccessFarewell is how long the page has to read why its socket ends.
	// Together with the check it stays below a second.
	codeStudioAccessFarewell = 500 * time.Millisecond

	// Close codes of a socket whose access has ended. The page must not open it again by
	// itself. If the access is still there, the code is websocket.CloseServiceRestart.
	codeStudioCloseSignedOut = 4401
	codeStudioCloseForbidden = 4403
)

// codeStudioAccess is what a request was allowed with, and to what.
type codeStudioAccess struct {
	server  *Server
	remote  bool // an SSH workspace: no Docker, but an administrator
	reads   bool // for beginCodeStudioReading: a desktop that is read-only may be read
	bearer  bool
	token   string // of a bearer
	session string // the cookie of anybody else, empty when the login is switched off
}

type codeStudioAccessKey struct{}

func (s *Server) codeStudioAccessOf(r *http.Request, workspace string) *codeStudioAccess {
	a := &codeStudioAccess{server: s, remote: workspace != codeStudioLocalWorkspaceID}
	if a.token, a.bearer = bearerCredential(r.Header.Get("Authorization")); a.bearer {
		return a
	}
	if cookie, err := r.Cookie(sessionCookieName); err == nil {
		a.session = cookie.Value
	}
	return a
}

// allowed reports whether the workspace may still be used.
func (a *codeStudioAccess) allowed() bool { return a.refusal() == nil }

// refusal returns why not.
func (a *codeStudioAccess) refusal() *codeStudioRemoteError {
	signedOut := &codeStudioRemoteError{Status: http.StatusUnauthorized, Code: "unauthorized", Message: "The login has ended."}
	if a == nil || a.server == nil {
		return signedOut
	}
	s := a.server
	s.CfgMu.RLock()
	if s.Cfg == nil {
		s.CfgMu.RUnlock()
		return signedOut
	}
	desktop, docker := s.Cfg.VirtualDesktop, s.Cfg.Docker
	login, secret := s.Cfg.Auth.Enabled, s.Cfg.Auth.SessionSecret
	s.CfgMu.RUnlock()

	forbidden := func(code, message string) *codeStudioRemoteError {
		return &codeStudioRemoteError{Status: http.StatusForbidden, Code: code, Message: message}
	}
	switch {
	case !desktop.Enabled:
		return forbidden("desktop_disabled", "The desktop is switched off.")
	case !desktop.CodeStudio.Enabled:
		return codeStudioSwitchedOff()
	case desktop.ReadOnly && !a.reads:
		return forbidden("desktop_readonly", "The desktop is read-only.")
	case !a.remote && !docker.Enabled:
		return forbidden("docker_disabled", "Docker is switched off.")
	case !a.remote && docker.ReadOnly: // also for reading, which starts a program in the container
		return forbidden("docker_readonly", "Docker is read-only.")
	}
	if a.bearer {
		scope := desktopScopeWrite
		switch {
		case a.remote:
			scope = desktopScopeAdmin
		case a.reads:
			scope = desktopScopeRead
		}
		if !desktopTokenHasScope(s, a.token, scope) {
			return signedOut
		}
		return nil
	}
	if login && !sessionStillValid(secret, a.session) {
		return signedOut
	}
	return nil
}

// interruption returns why the server has ended work whose page is still there. Without a
// refusal the work may simply be repeated, and the page can do that by itself.
func (a *codeStudioAccess) interruption() *codeStudioRemoteError {
	if refused := a.refusal(); refused != nil {
		return refused
	}
	return &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "interrupted", Message: "The request was interrupted. It can be repeated."}
}

func codeStudioSwitchedOff() *codeStudioRemoteError {
	return &codeStudioRemoteError{Status: http.StatusForbidden, Code: "code_studio_disabled", Message: "Code Studio is switched off."}
}

// codeStudioOn returns an error when Code Studio is switched off.
func (s *Server) codeStudioOn() error {
	if s == nil {
		return codeStudioSwitchedOff()
	}
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	if s.Cfg == nil || !s.Cfg.VirtualDesktop.CodeStudio.Enabled {
		return codeStudioSwitchedOff()
	}
	return nil
}

// hold returns a context that ends with the access. Its owner must call leave.
func (a *codeStudioAccess) hold(parent context.Context) (ctx context.Context, leave context.CancelFunc) {
	ctx, end := context.WithCancelCause(context.WithValue(parent, codeStudioAccessKey{}, a))
	go func() {
		ticker := time.NewTicker(codeStudioAccessCheck)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if refused := a.refusal(); refused != nil {
					end(refused)
					return
				}
			}
		}
	}()
	return ctx, func() { end(nil) }
}

// codeStudioSocket is an open WebSocket behind permitSocket.
type codeStudioSocket struct {
	conn   *websocket.Conn
	access *codeStudioAccess
	// open ends with the access: from then on nothing passes to or from the program.
	open context.Context
	shut context.CancelCauseFunc
	// ctx ends when the page has also had the time to read why, and conn is closed then.
	ctx context.Context
	end context.CancelFunc
}

// newCodeStudioSocket takes the context of a request that permitSocket has admitted. Its
// owner must call leave.
func newCodeStudioSocket(ctx context.Context, conn *websocket.Conn) *codeStudioSocket {
	k := &codeStudioSocket{conn: conn}
	k.access, _ = ctx.Value(codeStudioAccessKey{}).(*codeStudioAccess)
	k.open, k.shut = context.WithCancelCause(ctx)
	k.ctx, k.end = context.WithCancel(context.WithoutCancel(ctx))
	go k.sayWhy()
	return k
}

// leave closes the socket at once.
func (k *codeStudioSocket) leave() {
	k.end()
	k.shut(nil)
	_ = k.conn.Close()
}

// passes reports whether something from the page may still reach the program.
func (k *codeStudioSocket) passes() bool {
	if k.open.Err() != nil {
		return false
	}
	if refused := k.access.refusal(); refused != nil {
		k.shut(refused)
		return false
	}
	return true
}

func (k *codeStudioSocket) sayWhy() {
	select {
	case <-k.ctx.Done():
		return
	case <-k.open.Done():
	}
	defer k.leave()
	code, reason := websocket.CloseServiceRestart, "The settings have changed."
	var refused *codeStudioRemoteError
	if !errors.As(context.Cause(k.open), &refused) {
		refused = k.access.refusal() // waits until the new settings are published
	}
	if refused != nil {
		code, reason = codeStudioCloseForbidden, refused.Message
		if refused.Status == http.StatusUnauthorized {
			code = codeStudioCloseSignedOut
		}
	}
	farewell, cancel := context.WithTimeout(k.ctx, codeStudioAccessFarewell)
	defer cancel()
	until, _ := farewell.Deadline()
	_ = k.conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, codeStudioLSPCloseReason(reason)), until)
	<-farewell.Done()
}

// close ends the socket with code and reason, or with why the access has ended.
func (k *codeStudioSocket) close(code int, reason string) {
	if !k.passes() {
		<-k.ctx.Done()
		return
	}
	closeCodeStudioLSP(k.conn, code, reason)
}

// terminal is session as long as the socket is open.
func (k *codeStudioSocket) terminal(session containerTerminalSession) containerTerminalSession {
	return &codeStudioSocketTerminal{containerTerminalSession: session, socket: k, closed: make(chan struct{})}
}

// codeStudioSocketTerminal swallows the input after the access has ended and keeps the
// reader waiting: an error would close the socket before the page knows why.
type codeStudioSocketTerminal struct {
	containerTerminalSession
	socket *codeStudioSocket
	once   sync.Once
	closed chan struct{}
}

func (t *codeStudioSocketTerminal) Read(p []byte) (int, error) {
	n, err := t.containerTerminalSession.Read(p)
	if t.socket.open.Err() != nil {
		<-t.closed
		return 0, io.EOF
	}
	return n, err
}

func (t *codeStudioSocketTerminal) Write(p []byte) (int, error) {
	if !t.socket.passes() {
		return len(p), nil
	}
	n, err := t.containerTerminalSession.Write(p)
	if err != nil && t.socket.open.Err() != nil {
		return len(p), nil
	}
	return n, err
}

func (t *codeStudioSocketTerminal) Resize(ctx context.Context, cols, rows int) error {
	if !t.socket.passes() {
		return nil
	}
	return t.containerTerminalSession.Resize(ctx, cols, rows)
}

func (t *codeStudioSocketTerminal) SetWriteDeadline(until time.Time) error {
	if session, ok := t.containerTerminalSession.(containerTerminalWriteDeadliner); ok {
		return session.SetWriteDeadline(until)
	}
	return nil
}

func (t *codeStudioSocketTerminal) End(ctx context.Context) error {
	if session, ok := t.containerTerminalSession.(containerTerminalEnder); ok && t.socket.passes() {
		return session.End(ctx)
	}
	return nil
}

func (t *codeStudioSocketTerminal) Close() error {
	t.once.Do(func() { close(t.closed) })
	return t.containerTerminalSession.Close()
}
