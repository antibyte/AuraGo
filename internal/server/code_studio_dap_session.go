package server

import (
	"bufio"
	"cmp"
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
)

const (
	// codeStudioDAPStartWait bounds the start of an adapter up to the open connection. A
	// workspace under load needs seconds for each step.
	codeStudioDAPStartWait = 30 * time.Second
	// codeStudioDAPCleanupWait bounds the tries to end the processes of a session.
	codeStudioDAPCleanupWait = 20 * time.Second
	codeStudioDAPCleanupTry  = 500 * time.Millisecond
	// codeStudioDAPPrinted is how much of the error output of an adapter is kept.
	codeStudioDAPPrinted = 16 << 10
)

// codeStudioDAPSession is one debugged program: its adapter, the page that started it and the
// pages of its processes.
type codeStudioDAPSession struct {
	server    *Server
	id        string // chosen by the page
	workspace string
	host      string // for messages, "" for the local workspace
	adapter   codeStudioDAPAdapter
	access    *codeStudioAccess // of the page that started it
	tag       string            // of all its processes
	program   string            // that Delve builds, "" for the other adapters
	processes codeStudioProcessBackend
	root      string // the folder of the workspace as it was set up
	logger    *slog.Logger

	ctx       context.Context // ends with the session, for whatever reason
	cancel    context.CancelCauseFunc
	done      chan struct{}  // closed when nothing is left
	children  sync.WaitGroup // open pages of processes
	tasks     sync.WaitGroup
	detaching chan struct{} // held while a process is let go
	notices   chan []byte   // of clearLeftovers, one at most

	leaving       bool // guarded by codeStudioDAPSessions.mu, as is processesOpen
	processesOpen int

	process codeStudioManaged // the adapter, nil before it has started
	printed codeStudioLSPTail // its error output
	port    int
	folder  atomic.Pointer[string] // with the socket it listens on instead of a port; nil without one
	relay   *codeStudioDAPRelay    // the other way to that socket, nil for Delve
	paths   *codeStudioDAPPaths
	sources codeStudioDAPSources // outside of the workspace, named by the adapter
}

// debugCodeStudioProgram runs a debug session for the page that starts the program. When it
// returns, the program, its processes and the adapter have ended.
func (s *Server) debugCodeStudioProgram(page *codeStudioDAPPage, b codeStudioBackend, request codeStudioDAPRequest) codeStudioDAPEnd {
	session, release, err := s.openCodeStudioDAPSession(page, b, request)
	if err != nil {
		if page.ctx.Err() != nil {
			return page.cause()
		}
		return codeStudioDAPStartFailure(err)
	}
	defer release()
	started := time.Now()
	var end codeStudioDAPEnd
	adapter, input, err := session.start(request.cwd)
	if err == nil {
		link := newCodeStudioDAPLink(session, session.id, nil, page)
		s.codeStudioDebug.open(link)
		session.logger.Info("Code Studio debugger started", "after", time.Since(started).Round(time.Millisecond))
		end = link.serve(adapter, input)
	} else {
		end = session.startFailure(err)
		page.say(end)
	}
	session.close(end)
	session.logger.Info("Code Studio debugger ended", "close", end.Close, "reason", cmp.Or(end.Code, end.Reason), "after", time.Since(started).Round(time.Second))
	return end
}

// openCodeStudioDAPSession takes a place and everything that must outlive the adapter; release
// gives it back. The session ends with the page.
func (s *Server) openCodeStudioDAPSession(page *codeStudioDAPPage, b codeStudioBackend, request codeStudioDAPRequest) (*codeStudioDAPSession, func(), error) {
	processes, err := codeStudioProcessesOf(b)
	if err != nil {
		return nil, nil, err
	}
	tag, err := newCodeStudioProcessTag(codeStudioProcessDAP)
	if err != nil {
		return nil, nil, err
	}
	admitted, done, err := s.beginCodeStudioProcesses(b, codeStudioDAPMaxTime)
	if err != nil {
		return nil, nil, err
	}
	info := b.Info()
	logger := s.Logger
	if logger == nil {
		logger = slog.Default()
	}
	session := &codeStudioDAPSession{server: s, id: request.session, workspace: info.ID, adapter: request.adapter, access: page.socket.access,
		tag: tag.String(), processes: processes, root: codeStudioWorkspaceRoot, done: make(chan struct{}), detaching: make(chan struct{}, 1), notices: make(chan []byte, 1),
		printed: codeStudioLSPTail{limit: codeStudioDAPPrinted},
		logger:  logger.With("adapter", request.adapter.name, "workspace", info.ID, "session", tag.Nonce)}
	if info.ID != codeStudioLocalWorkspaceID {
		session.root, session.host = info.Root, codeStudioWorkspaceDisplayHost(info)
	}
	if request.adapter.name == "go" {
		session.program = "/tmp/aurago-dlv-" + request.session
	}
	session.ctx, session.cancel = context.WithCancelCause(admitted)
	follow := context.AfterFunc(page.ctx, func() { session.cancel(page.cause()) })
	ctx, stop := context.WithTimeout(session.ctx, codeStudioDAPStartWait)
	defer stop()
	if err := s.codeStudioDebug.reserve(ctx, session); err != nil {
		follow()
		session.cancel(nil)
		done()
		return nil, nil, err
	}
	return session, func() {
		follow()
		done()
		s.codeStudioDebug.release(session)
	}, nil
}

// start starts the adapter and connects to it.
func (s *codeStudioDAPSession) start(cwd string) (io.ReadWriteCloser, *bufio.Reader, error) {
	s.tasks.Go(func() { s.server.codeStudioDebug.clearLeftovers(s) })
	ctx, cancel := context.WithTimeout(s.ctx, codeStudioDAPStartWait)
	defer cancel()
	process, err := codeStudioWithin(ctx, func(ctx context.Context) (codeStudioManaged, error) {
		return s.processes.StartManaged(ctx, codeStudioProcessSpec{Argv: s.adapter.argv(s.root, s.program, s.host != ""), Cwd: cwd, Tag: s.tag})
	}, func(late codeStudioManaged) { _ = late.Close() }) // close has kept the tag for another try
	if err != nil {
		return nil, nil, err
	}
	s.process = process
	s.tasks.Go(func() { _, _ = io.Copy(&s.printed, process.Stderr()) })
	output := bufio.NewReaderSize(process, codeStudioLSPReadBuffer)
	root, err := codeStudioWithin(ctx, func(context.Context) (string, error) {
		root, err := awaitCodeStudioDAPReady(output)
		if err == nil && s.adapter.listens {
			s.port, err = awaitCodeStudioDAPAddress(output, func(folder string) { s.folder.Store(&folder) })
		}
		return root, err
	}, func(string) {})
	if err != nil {
		return nil, nil, err
	}
	if s.workspace != codeStudioLocalWorkspaceID {
		s.paths = newCodeStudioDAPPaths(root, s.root)
	}
	if !s.adapter.listens {
		return process, output, nil
	}
	if s.adapter.processes {
		s.relay = newCodeStudioDAPRelay(process)
		s.tasks.Go(func() { s.relay.receive(output) })
		s.tasks.Go(s.relay.send)
	} else {
		s.tasks.Go(func() { _, _ = io.Copy(io.Discard, output) })
	}
	conn, err := s.dial(ctx)
	if err != nil {
		return nil, nil, err
	}
	return conn, bufio.NewReaderSize(conn, codeStudioLSPReadBuffer), nil
}

func (s *codeStudioDAPSession) startFailure(err error) codeStudioDAPEnd {
	if s.ctx.Err() != nil {
		return s.cause()
	}
	s.logger.Warn("Code Studio debugger did not start", "error", err)
	var missing codeStudioDAPMissingTool
	var unsafe codeStudioDAPUnsafeTool
	switch {
	case errors.As(err, &unsafe):
		err = &codeStudioRemoteError{Status: http.StatusConflict, Code: "debugger_folder_unsafe", Message: unsafe.Error() + ".", Err: err}
	case errors.As(err, &missing):
		message := missing.Error()
		if s.host != "" {
			message += " on " + s.host
		}
		err = &codeStudioRemoteError{Status: http.StatusNotFound, Code: "debugger_missing", Message: message, Err: err}
	case errors.Is(err, context.DeadlineExceeded):
		err = &codeStudioRemoteError{Status: http.StatusConflict, Code: codeStudioCodeStartTimeout, Message: "The debugger did not start in time.", Err: err}
	case errors.Is(err, io.ErrUnexpectedEOF):
		if lost := s.lost(); lost != nil {
			return *lost
		}
	}
	end := codeStudioDAPStartFailure(err)
	if end.Detail == "" && end.Close != codeStudioDAPCloseMissing {
		end.Detail = codeStudioDAPErrorText(s.printed.String())
	}
	return end
}

// cause returns why ctx has ended.
func (s *codeStudioDAPSession) cause() codeStudioDAPEnd { return s.server.codeStudioDAPCause(s.ctx) }

// leave tells everybody that the session ends. The pages of its processes close, which
// js-debug needs to end the program itself, and a page that wants the place waits for it.
func (s *codeStudioDAPSession) leave(end codeStudioDAPEnd) {
	s.server.codeStudioDebug.leave(s)
	s.cancel(end)
}

// close ends the program with all its processes and returns when they are gone, or when
// nobody can end them now.
func (s *codeStudioDAPSession) close(end codeStudioDAPEnd) {
	s.leave(end)
	s.children.Wait() // their pages leave js-debug within codeStudioDAPDisconnectWait
	wait := codeStudioDAPCleanupWait
	if end == codeStudioDAPShutdown {
		wait = codeStudioRunShutdownWait
	}
	ctx, cancel := context.WithTimeout(context.Background(), wait)
	defer cancel()
	left, err := s.endProcesses(ctx)
	group := codeStudioDAPGroup{s.workspace, s.tag, s.leavings()}
	if err == nil {
		s.tidy(ctx, group)
	}
	if err != nil || left.Count > 0 {
		s.logger.Warn("The processes of a Code Studio debugger could not be ended", "left", left.Count, "why", left.Why, "error", err)
	}
	if err != nil || left.Count > 0 || s.process == nil { // an unanswered start can still happen
		s.server.codeStudioDebug.keepUnfinished(group)
	}
	if s.process != nil {
		_ = s.process.Close()
	}
	s.tasks.Wait()
}

// leavings are the files of the session outside of the workspace, separated by line breaks.
func (s *codeStudioDAPSession) leavings() string {
	var paths []string
	if s.program != "" {
		paths = append(paths, s.program)
	}
	if folder := s.folder.Load(); folder != nil {
		paths = append(paths, *folder)
	}
	return strings.Join(paths, "\n")
}

// tidy removes the leavings of a group that has ended. The script of the adapter has already
// done so, unless it had to be killed.
func (s *codeStudioDAPSession) tidy(ctx context.Context, group codeStudioDAPGroup) {
	if group.leavings == "" {
		return
	}
	argv := slices.Concat([]string{"rm", "-rf"}, strings.Split(group.leavings, "\n"))
	_, err := codeStudioWithin(ctx, func(ctx context.Context) (codeStudioExecResult, error) {
		return s.processes.Exec(ctx, argv, "", nil, codeStudioEndGroupTimeout)
	}, func(codeStudioExecResult) {})
	if err != nil {
		s.logger.Debug("Code Studio could not look for the files of a debugger", "error", err)
	}
}

// endProcesses ends the group of the session. An error is tried again, processes that
// survived are not: the workspace has already used KILL.
func (s *codeStudioDAPSession) endProcesses(ctx context.Context) (left codeStudioLeft, err error) {
	for {
		if left, err = s.endGroup(ctx, s.tag); err == nil {
			return left, nil
		}
		select {
		case <-ctx.Done():
			return left, err
		case <-time.After(codeStudioDAPCleanupTry):
		}
	}
}

func (s *codeStudioDAPSession) endGroup(ctx context.Context, tag string) (codeStudioLeft, error) {
	ctx, cancel := context.WithTimeout(ctx, codeStudioEndGroupTimeout)
	defer cancel()
	return codeStudioWithin(ctx, func(ctx context.Context) (codeStudioLeft, error) { return s.processes.EndManaged(ctx, tag) }, func(codeStudioLeft) {})
}

// ---- What went wrong ----

// lost returns the end of a session whose workspace is gone, nil if only the adapter is. It
// also gives the last error output of the adapter time to arrive.
func (s *codeStudioDAPSession) lost() *codeStudioDAPEnd {
	if s.process == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(s.ctx, time.Second)
	defer cancel()
	_, err := s.process.Wait(ctx)
	var lost *codeStudioLostError
	if errors.As(err, &lost) && lost != errCodeStudioExitUnknown {
		return &codeStudioDAPEnd{Close: websocket.CloseInternalServerErr, Code: lost.Code, Reason: lost.Message}
	}
	return nil
}

func (s *codeStudioDAPSession) printedError() bool {
	return strings.Contains(s.printed.String(), "Error")
}

// adapterEnded returns the end of a page whose adapter has closed the connection.
func (l *codeStudioDAPLink) adapterEnded() *codeStudioDAPEnd {
	l.mu.Lock()
	expected, launching := l.disconnect.seq != 0 || l.terminated, l.launch.open()
	l.mu.Unlock()
	if expected {
		over := codeStudioDAPOver
		return &over
	}
	if lost := l.session.lost(); lost != nil {
		return lost
	}
	if launching {
		return l.launchLost()
	}
	return &codeStudioDAPEnd{Close: websocket.CloseInternalServerErr, Code: "debugger_ended", Reason: "The debugger ended unexpectedly.",
		Detail: codeStudioDAPErrorText(l.session.printed.String())}
}

// launchLost returns the end of a session whose adapter did not answer the launch. js-debug
// prints the reason instead.
func (l *codeStudioDAPLink) launchLost() *codeStudioDAPEnd {
	return &codeStudioDAPEnd{Close: codeStudioDAPCloseStartFailed, Code: "debugger_launch_failed", Reason: "The debugger could not start the program.",
		Detail: codeStudioDAPErrorText(l.session.printed.String())}
}

// launchFailed explains a refused launch where the answer of Delve does not.
func (l *codeStudioDAPLink) launchFailed(m codeStudioDAPMessage) [][]byte {
	if l.session.adapter.name != "go" {
		return nil
	}
	printed := codeStudioDAPErrorText(l.session.printed.String())
	var explanations [][]byte
	l.mu.Lock()
	silent := !l.printed
	l.mu.Unlock()
	if silent && printed != "" {
		explanations = append(explanations, codeStudioDAPOutput(printed))
	}
	if strings.Contains(strings.ToLower(string(m.raw)+printed), "operation not permitted") {
		explanations = append(explanations, codeStudioDAPNotice("debugger_ptrace_blocked",
			"This workspace does not let Delve control the program (ptrace is blocked). You can still run it without the debugger.", ""))
	}
	return explanations
}
