package server

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"time"
)

// js-debug holds every process of the program, the first one too, until a debugger has
// connected for it. It asks for that with a startDebugging request on the connection of the
// process that started the new one. The page answers with a socket of its own and starts it
// with the configuration of that request; it gets no other process that way.

// codeStudioDAPWaiting bounds the processes of one process that wait for a page.
const codeStudioDAPWaiting = 256

// codeStudioDAPProcess is a process js-debug holds until a debugger has connected.
type codeStudioDAPProcess struct {
	seq           int64  // of the startDebugging request
	command       string // launch or attach
	shown         []byte // the configuration as the page knows it
	configuration []byte
}

// wait remembers the process a startDebugging request is about. shown is that request with
// the paths of the page.
func (l *codeStudioDAPLink) wait(m codeStudioDAPMessage, shown []byte) {
	process, ok := codeStudioDAPProcessOf(m)
	if !ok {
		return
	}
	if translated, ok := parseCodeStudioDAPMessage(shown); ok {
		if same, ok := codeStudioDAPProcessOf(translated); ok {
			process.shown = same.configuration
		}
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if len(l.targets) < codeStudioDAPWaiting {
		l.targets = append(l.targets, process)
	}
}

func codeStudioDAPProcessOf(m codeStudioDAPMessage) (*codeStudioDAPProcess, bool) {
	if m.arguments == nil {
		return nil, false
	}
	fields, ok := codeStudioJSONFields(m.raw, m.arguments.from, "request", "configuration")
	configuration, given := fields["configuration"]
	command := m.text(m.arguments, "request")
	if !ok || !given || (command != "launch" && command != "attach") {
		return nil, false
	}
	// The message is not kept for the configuration.
	return &codeStudioDAPProcess{seq: m.seq, command: command, configuration: slices.Clone(configuration.of(m.raw))}, true
}

// take removes the first waiting process that fits.
func (l *codeStudioDAPLink) take(fits func(*codeStudioDAPProcess) bool) *codeStudioDAPProcess {
	l.mu.Lock()
	defer l.mu.Unlock()
	i := slices.IndexFunc(l.targets, fits)
	if i < 0 {
		return nil
	}
	process := l.targets[i]
	l.targets = slices.Delete(l.targets, i, i+1)
	return process
}

// claim gives the page of a child the process it asks for, if that waits for its parent.
func (l *codeStudioDAPLink) claim(m codeStudioDAPMessage) ([]byte, *codeStudioDAPRefused) {
	if m.arguments == nil || l.claimed {
		return nil, codeStudioDAPAttachRefused
	}
	process := l.parent.take(func(process *codeStudioDAPProcess) bool {
		return process.command == m.command && sameCodeStudioJSON(process.shown, m.arguments.of(m.raw))
	})
	if process == nil {
		return nil, codeStudioDAPAttachRefused
	}
	l.claimed = true
	return slices.Concat(m.raw[:m.arguments.from], process.configuration, m.raw[m.arguments.to:]), nil
}

// pageAnswered lets a process go on without a debugger if the page does not want it, for
// example because too many are open. js-debug itself would hold it forever.
func (l *codeStudioDAPLink) pageAnswered(m codeStudioDAPMessage) {
	if m.success {
		return
	}
	if process := l.take(func(process *codeStudioDAPProcess) bool { return process.seq == m.requestSeq }); process != nil {
		l.session.letGo(process)
	}
}

// letGo connects to process and leaves it again, one process at a time.
func (s *codeStudioDAPSession) letGo(process *codeStudioDAPProcess) {
	s.tasks.Go(func() {
		select {
		case s.detaching <- struct{}{}:
			defer func() { <-s.detaching }()
		case <-s.ctx.Done():
			return
		}
		ctx, cancel := context.WithTimeout(s.ctx, codeStudioDAPStartWait)
		defer cancel()
		if err := s.detach(ctx, process); err != nil && s.ctx.Err() == nil {
			s.logger.Warn("A process of a debugged program could not go on without the debugger", "error", err)
		}
	})
}

func (s *codeStudioDAPSession) detach(ctx context.Context, process *codeStudioDAPProcess) error {
	conn, err := s.dial(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	defer context.AfterFunc(ctx, func() { _ = conn.Close() })()
	for _, request := range []string{
		`{"seq":1,"type":"request","command":"initialize","arguments":{"adapterID":"pwa-node","supportsStartDebuggingRequest":true}}`,
		`{"seq":2,"type":"request","command":"configurationDone","arguments":{}}`,
		fmt.Sprintf(`{"seq":3,"type":"request","command":%q,"arguments":%s}`, process.command, process.configuration),
	} {
		if err := writeCodeStudioLSPMessage(conn, []byte(request)); err != nil {
			return err
		}
	}
	input := bufio.NewReaderSize(conn, codeStudioLSPReadBuffer)
	for {
		raw, err := readCodeStudioLSPMessage(input)
		if err != nil {
			return err
		}
		m, ok := parseCodeStudioDAPMessage(raw)
		switch {
		case !ok:
		case m.kind == "request" && m.command == "startDebugging":
			if next, ok := codeStudioDAPProcessOf(m); ok {
				s.letGo(next)
			}
		case m.kind == "response" && m.requestSeq == 3:
			if err := writeCodeStudioLSPMessage(conn, []byte(`{"seq":4,"type":"request","command":"disconnect","arguments":{"terminateDebuggee":false}}`)); err != nil {
				return err
			}
		case m.kind == "response" && m.requestSeq == 4:
			return nil
		}
	}
}

// sameLogin reports whether a and other belong to one login; its cookie is renewed from time
// to time.
func (a *codeStudioAccess) sameLogin(other *codeStudioAccess) bool {
	return a.bearer == other.bearer && a.token == other.token && sessionNonce(a.session) == sessionNonce(other.session)
}

// join adds the page of one more process to the session of its program. A page learns
// nothing about sessions that are not its own.
func (d *codeStudioDAPSessions) join(page *codeStudioDAPPage, workspace string, request codeStudioDAPRequest) (*codeStudioDAPLink, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	parent := d.links[request.parent]
	if parent == nil || parent.session.leaving || !parent.session.adapter.processes || parent.session.adapter.name != request.adapter.name ||
		parent.session.workspace != workspace || !parent.session.access.sameLogin(page.socket.access) {
		return nil, &codeStudioRemoteError{Status: http.StatusNotFound, Code: "debugger_parent_unknown", Message: "The program of this process is not being debugged."}
	}
	session := parent.session
	if d.links[request.session] != nil || d.sessions[request.session] != nil {
		return nil, errCodeStudioDAPOpen
	}
	if session.processesOpen >= codeStudioDAPProcesses {
		return nil, codeStudioDAPLimit("debugger_processes", "The debugger is connected to eight processes of this program. The others run without it.")
	}
	session.processesOpen++
	session.children.Add(1)
	link := newCodeStudioDAPLink(session, request.session, parent, page)
	d.links[link.id] = link
	return link, nil
}

// part gives the place of a child back. Processes it has started can still wait for a page,
// which finds them through this link.
func (d *codeStudioDAPSessions) part(link *codeStudioDAPLink) {
	link.mu.Lock()
	waiting := len(link.targets) > 0
	link.mu.Unlock()
	d.mu.Lock()
	defer d.mu.Unlock()
	link.session.processesOpen--
	link.session.children.Done()
	if !waiting {
		delete(d.links, link.id)
	}
}

// joinCodeStudioDebugger serves the page of one process of js-debug.
func (s *Server) joinCodeStudioDebugger(page *codeStudioDAPPage, b codeStudioBackend, request codeStudioDAPRequest) codeStudioDAPEnd {
	link, err := s.codeStudioDebug.join(page, b.Info().ID, request)
	if err != nil {
		return codeStudioDAPStartFailure(err)
	}
	defer s.codeStudioDebug.part(link)
	session := link.session
	ctx, cancel := context.WithTimeout(session.ctx, codeStudioDAPStartWait)
	stop := context.AfterFunc(page.ctx, cancel)
	conn, err := session.dial(ctx)
	stop()
	cancel()
	switch {
	case err == nil:
	case page.ctx.Err() != nil:
		return page.cause()
	case session.ctx.Err() != nil:
		return codeStudioDAPOver
	default:
		return codeStudioDAPStartFailure(err)
	}
	return link.serve(conn, bufio.NewReaderSize(conn, codeStudioLSPReadBuffer))
}

// dial connects to the adapter. A host can forbid the forwarding of sockets while it allows
// that of ports. An open port is no way out, everybody on the host could use it. The process of
// js-debug, whose input and output the bridge has anyway, then carries the connections: that
// needs no permission, no further program and no further session of the SSH server.
func (s *codeStudioDAPSession) dial(ctx context.Context) (io.ReadWriteCloser, error) {
	return codeStudioWithin(ctx, func(ctx context.Context) (io.ReadWriteCloser, error) {
		folder := s.folder.Load()
		if folder == nil {
			return s.processes.DialPort(ctx, s.port, "127.0.0.1")
		}
		if s.relay != nil && s.relay.used.Load() {
			return s.relay.dial(ctx)
		}
		conn, err := s.processes.DialSocket(ctx, codeStudioDAPSocketIn(*folder))
		var refused *codeStudioRemoteError
		if s.relay == nil || !errors.As(err, &refused) || (refused.Code != codeStudioCodeNoSockets && refused.Code != codeStudioCodeNoTunnel) {
			return conn, err
		}
		if !s.relay.used.Swap(true) {
			s.logger.Info("The debugger is reached through its own process, because the workspace forwards no sockets", "error", err)
		}
		return s.relay.dial(ctx)
	}, func(late io.ReadWriteCloser) { _ = late.Close() })
}

// codeStudioWithinGrace is how long work has to report its own error after its context ended.
const codeStudioWithinGrace = time.Second

// codeStudioWithin returns soon after ctx has ended, also if work does not notice that: a
// host that has gone silent holds nobody. late gets a value that comes after all.
func codeStudioWithin[T any](ctx context.Context, work func(context.Context) (T, error), late func(T)) (T, error) {
	type result struct {
		value T
		err   error
	}
	results, left := make(chan result), make(chan struct{})
	defer close(left)
	go func() {
		value, err := work(ctx)
		select {
		case results <- result{value, err}:
		case <-left:
			if err == nil {
				late(value)
			}
		}
	}()
	select {
	case r := <-results:
		return r.value, r.err
	case <-ctx.Done():
	}
	select {
	case r := <-results:
		return r.value, r.err
	case <-time.After(codeStudioWithinGrace):
		var none T
		return none, ctx.Err()
	}
}
