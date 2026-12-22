package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"aurago/internal/tools"
)

// Managed processes of the local workspace: one Docker exec each. The exec ID gives the
// real exit code, the tag finds the group.

const (
	// codeStudioExecPoll is how often a waiting process looks at its exec while the
	// stream is open: the leader can end while a child still holds the terminal.
	codeStudioExecPoll = 2 * time.Second
	// codeStudioExecSettle bounds the wait for the engine to record the end of an exec
	// or of its container after the stream ended.
	codeStudioExecSettle = 2 * time.Second
	codeStudioKilledExit = 137
)

// codeStudioProcessRunner is the Docker side of the managed processes. The Docker
// adapter implements it; tests use a fake.
type codeStudioProcessRunner interface {
	StartProcess(ctx context.Context, containerID string, spec codeStudioProcessSpec) (codeStudioManaged, error)
	EndProcesses(ctx context.Context, containerID string, request codeStudioEndRequest) (left int, err error)
}

var (
	_ codeStudioProcessBackend = (*codeStudioLocalBackend)(nil)
	_ codeStudioProcessRunner  = codeStudioDockerAdapter{}
)

func (b *codeStudioLocalBackend) processRunner() (codeStudioProcessRunner, error) {
	if runner, ok := b.h.docker.(codeStudioProcessRunner); ok {
		return runner, nil
	}
	return nil, codeStudioProcessesMissing("This workspace cannot start processes.")
}

func codeStudioProcessesMissing(message string) error {
	return &codeStudioRemoteError{Status: http.StatusNotImplemented, Code: codeStudioCodeNotAvailable, Message: message, Err: errCodeStudioUnsupported}
}

func (b *codeStudioLocalBackend) StartManaged(ctx context.Context, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	runner, err := b.processRunner()
	if err != nil {
		return nil, err
	}
	if _, err := checkCodeStudioProcessSpec(spec); err != nil {
		return nil, err
	}
	if spec.Cwd, err = sanitizeCodeStudioPath(spec.Cwd); err != nil {
		return nil, codeStudioBadRequest(err.Error())
	}
	process, err := runner.StartProcess(ctx, b.containerID, spec)
	if err != nil {
		return nil, err
	}
	codeStudioProcessSessions.remember(spec.Tag, process)
	return process, nil
}

func (b *codeStudioLocalBackend) EndManaged(ctx context.Context, tag string) (int, error) {
	runner, err := b.processRunner()
	if err != nil {
		return 0, err
	}
	if _, ok := parseCodeStudioProcessTag(tag); !ok {
		return 0, fmt.Errorf("end code studio processes: invalid tag %q", tag)
	}
	left, err := runner.EndProcesses(ctx, b.containerID, codeStudioEndRequest{Mode: codeStudioEndTag, Want: tag, Session: codeStudioProcessSessions.of(tag)})
	if err == nil && left == 0 {
		codeStudioProcessSessions.forget(tag)
	}
	return left, err
}

// sweepProcesses ends what an earlier AuraGo process left in the container.
func (b *codeStudioLocalBackend) sweepProcesses(ctx context.Context) (int, error) {
	runner, err := b.processRunner()
	if err != nil {
		return 0, err
	}
	boot, err := codeStudioBootID()
	if err != nil {
		return 0, err
	}
	return runner.EndProcesses(ctx, b.containerID, codeStudioEndRequest{Mode: codeStudioEndSweep, Want: boot})
}

// The ports package replaces ListenPorts and DialPort.
func (b *codeStudioLocalBackend) ListenPorts(context.Context) ([]codeStudioPort, error) {
	return nil, codeStudioProcessesMissing("Ports are not available.")
}

func (b *codeStudioLocalBackend) DialPort(context.Context, int) (net.Conn, error) {
	return nil, codeStudioProcessesMissing("Ports are not available.")
}

// holdProcesses is the part of beginCodeStudioProcesses only the container needs: the
// Docker admission and a lease against the idle stop.
func (b *codeStudioLocalBackend) holdProcesses(parent context.Context) (context.Context, func(), error) {
	host := ""
	if adapter, ok := b.h.docker.(codeStudioDockerAdapter); ok {
		host = adapter.cfg.Host
	}
	ctx, done, err := b.h.server.admitDockerBackground(parent, host)
	if err != nil {
		return nil, nil, err
	}
	release, err := b.container.HoldTerminal(b.containerID)
	if err != nil {
		done()
		return nil, nil, &codeStudioRemoteError{Status: http.StatusConflict, Code: "container_changed",
			Message: "The workspace container was replaced or stopped. Try again.", Err: err}
	}
	return ctx, func() { release(); done() }, nil
}

// StartProcess starts a stdio process of the studio itself. Its tag has the debugger
// kind, so the port list hides what it listens on.
func (b *codeStudioLocalBackend) StartProcess(ctx context.Context, argv []string, vcwd string) (codeStudioProcess, error) {
	tag, err := newCodeStudioProcessTag(codeStudioProcessDAP)
	if err != nil {
		return nil, err
	}
	process, err := b.StartManaged(ctx, codeStudioProcessSpec{Argv: argv, Cwd: vcwd, Tag: tag.String()})
	if err != nil {
		return nil, err
	}
	return &codeStudioLocalProcess{codeStudioManaged: process, end: func() error {
		ctx, cancel := context.WithTimeout(context.Background(), codeStudioEndGroupTimeout)
		defer cancel()
		_, err := b.EndManaged(ctx, tag.String())
		return err
	}}, nil
}

type codeStudioLocalProcess struct {
	codeStudioManaged
	end func() error
}

func (p *codeStudioLocalProcess) Close() error {
	return errors.Join(p.end(), p.codeStudioManaged.Close())
}

func (p *codeStudioLocalProcess) Wait() error {
	code, err := p.codeStudioManaged.Wait(context.Background())
	if err == nil && code != nil && *code != 0 {
		err = fmt.Errorf("process exited with code %d", *code)
	}
	return err
}

// codeStudioSessionTable remembers the session of every started group until the group
// is gone, because EndManaged gets only the tag.
type codeStudioSessionTable struct {
	mu       sync.Mutex
	sessions map[string]int
}

var codeStudioProcessSessions = codeStudioSessionTable{sessions: map[string]int{}}

func (t *codeStudioSessionTable) remember(tag string, process codeStudioManaged) {
	grouped, ok := process.(interface{ groupSession() int })
	if !ok || grouped.groupSession() == 0 {
		return
	}
	t.mu.Lock()
	t.sessions[tag] = grouped.groupSession()
	t.mu.Unlock()
}

func (t *codeStudioSessionTable) of(tag string) int {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.sessions[tag]
}

func (t *codeStudioSessionTable) forget(tag string) {
	t.mu.Lock()
	delete(t.sessions, tag)
	t.mu.Unlock()
}

// ---- Docker ----

// codeStudioExecCreateError is a refused exec create.
type codeStudioExecCreateError struct {
	What   string
	Status int
	Detail string
}

func (e *codeStudioExecCreateError) Error() string {
	return "docker " + e.What + " create failed: " + e.Detail
}

// createCodeStudioExec creates an exec and returns its ID. what names it in errors.
func (a codeStudioDockerAdapter) createCodeStudioExec(ctx context.Context, containerID, what string, payload map[string]interface{}) (string, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("encode %s: %w", what, err)
	}
	data, code, err := tools.DockerRequestContext(ctx, a.cfg, http.MethodPost, "/containers/"+url.PathEscape(containerID)+"/exec", string(body))
	if err != nil {
		return "", err
	}
	if code != http.StatusCreated {
		return "", &codeStudioExecCreateError{What: what, Status: code, Detail: strings.TrimSpace(string(data))}
	}
	var created struct {
		ID string `json:"Id"`
	}
	if err := json.Unmarshal(data, &created); err != nil || created.ID == "" {
		return "", fmt.Errorf("parse docker %s id: %v", what, err)
	}
	return created.ID, nil
}

// codeStudioProcessEnv are the variables of a managed process. A variable of the caller
// replaces a default; none can replace the tag.
func codeStudioProcessEnv(spec codeStudioProcessSpec) []string {
	env := make([]string, 0, len(spec.Env)+3)
	for _, preset := range []string{"GOTOOLCHAIN=local", "TERM=xterm-256color"} {
		name, _, _ := strings.Cut(preset, "=")
		replaced := false
		for _, entry := range spec.Env {
			replaced = replaced || strings.HasPrefix(entry, name+"=")
		}
		if !replaced {
			env = append(env, preset)
		}
	}
	return append(append(env, spec.Env...), codeStudioSessionEnv+"="+spec.Tag)
}

func codeStudioProcessSize(spec codeStudioProcessSpec) (cols, rows int) {
	return clampTerminalDimension(spec.Cols, 120, 2, 500), clampTerminalDimension(spec.Rows, 30, 1, 200)
}

func codeStudioProcessPayload(spec codeStudioProcessSpec, nonce string) map[string]interface{} {
	payload := map[string]interface{}{
		"AttachStdin":  true,
		"AttachStdout": true,
		"AttachStderr": true,
		"Cmd":          append([]string{"/bin/sh", "-c", codeStudioLaunchScript, "aurago-run", nonce, codeStudioProcessCwd(spec)}, spec.Argv...),
		"Env":          codeStudioProcessEnv(spec),
		"Tty":          spec.TTY,
		"User":         "developer",
		"WorkingDir":   "/", // the launch script enters the folder and can tell that it is missing
	}
	if spec.TTY {
		cols, rows := codeStudioProcessSize(spec)
		payload["ConsoleSize"] = []int{rows, cols} // API 1.42; older engines get the resize after the start
	}
	return payload
}

func (a codeStudioDockerAdapter) StartProcess(ctx context.Context, containerID string, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	tag, err := checkCodeStudioProcessSpec(spec)
	if err != nil {
		return nil, err
	}
	execID, err := a.createCodeStudioExec(ctx, containerID, "process exec", codeStudioProcessPayload(spec, tag.Nonce))
	if err != nil {
		return nil, codeStudioDockerStartError(ctx, err)
	}
	engine := newCodeStudioEngine(a.cfg.Host)
	conn, err := engine.openExec(ctx, execID, spec.TTY)
	if err != nil {
		engine.close()
		return nil, codeStudioDockerStartError(ctx, err)
	}
	p := &codeStudioDockerProcess{engine: engine, containerID: containerID, execID: execID, tty: spec.TTY,
		conn: conn, stdout: conn, ended: make(chan struct{})}
	early := &codeStudioLSPTail{}
	var demux *codeStudioLSPDemux
	if !spec.TTY {
		demux = &codeStudioLSPDemux{src: conn, stderr: early}
		p.stdout = demux
	}
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() })
	p.session, p.rest, err = awaitCodeStudioStart(p.stdout, tag.Nonce, spec)
	if !stop() {
		err = ctx.Err()
	}
	if err != nil {
		_ = p.Close()
		var refusal *codeStudioStartRefusal
		if errors.As(err, &refusal) && refusal.Detail == "" {
			refusal.Detail = early.String()
		}
		return nil, codeStudioDockerStartError(ctx, err)
	}
	if spec.TTY {
		cols, rows := codeStudioProcessSize(spec)
		_ = p.Resize(ctx, cols, rows)
	} else {
		p.stderr, p.stderrIn = io.Pipe()
		demux.stderr = p.stderrIn
	}
	return p, nil
}

// codeStudioDockerStartError gives every failed start a code. Errors with one pass.
func codeStudioDockerStartError(ctx context.Context, err error) error {
	var coded *codeStudioRemoteError
	var create *codeStudioExecCreateError
	switch {
	case ctx.Err() != nil:
		return codeStudioCanceledStart(ctx)
	case errors.As(err, &coded):
		return err
	case errors.Is(err, tools.ErrDockerReadOnly):
		return &codeStudioRemoteError{Status: http.StatusForbidden, Code: "docker_readonly", Message: "Docker is in read-only mode", Err: err}
	case errors.As(err, &create) && (create.Status == http.StatusConflict || create.Status == http.StatusNotFound):
		return codeStudioRefusedStart("container_not_running", "The workspace container is not running.", "", err)
	}
	return codeStudioRefusedStart(codeStudioCodeStartRefused, "The workspace could not start the program.", "", err)
}

// EndProcesses runs codeStudioEndGroupScript and waits for its count. A container that
// does not run has no processes left.
func (a codeStudioDockerAdapter) EndProcesses(ctx context.Context, containerID string, request codeStudioEndRequest) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, codeStudioEndGroupTimeout)
	defer cancel()
	engine := newCodeStudioEngine(a.cfg.Host)
	defer engine.close()
	left, err := engine.endProcesses(ctx, containerID, request)
	if err != nil && ctx.Err() == nil {
		if state, stateErr := engine.container(ctx, containerID); stateErr == nil && !state.Running {
			return 0, nil
		}
	}
	return left, err
}

// codeStudioDockerProcess is one Docker exec with its attached stream.
type codeStudioDockerProcess struct {
	engine              *codeStudioEngine
	containerID, execID string
	tty                 bool
	session             int
	conn                *bufferedDockerRawConn
	stdout              io.Reader // conn, or its demultiplexer without a TTY
	rest                []byte    // output that came with the start line
	stderr              *io.PipeReader
	stderrIn            *io.PipeWriter
	endOnce, closeOnce  sync.Once
	ended               chan struct{} // closed when the stream has ended
	cut                 bool          // the stream broke instead of ending; set before ended closes
}

func (p *codeStudioDockerProcess) groupSession() int { return p.session }

func (p *codeStudioDockerProcess) Read(b []byte) (int, error) {
	if len(p.rest) > 0 {
		n := copy(b, p.rest)
		p.rest = p.rest[n:]
		return n, nil
	}
	n, err := p.stdout.Read(b)
	if err != nil {
		p.endOnce.Do(func() {
			p.cut = !errors.Is(err, io.EOF)
			close(p.ended)
			if p.stderrIn != nil {
				_ = p.stderrIn.Close()
			}
		})
	}
	return n, err
}

func (p *codeStudioDockerProcess) Write(b []byte) (int, error) { return p.conn.Write(b) }

func (p *codeStudioDockerProcess) CloseWrite() error {
	if closer, ok := p.conn.Conn.(interface{ CloseWrite() error }); ok && !p.tty {
		return closer.CloseWrite()
	}
	return errors.New("the input of this process cannot be closed")
}

func (p *codeStudioDockerProcess) Close() error {
	var err error
	p.closeOnce.Do(func() {
		err = p.conn.Close()
		if p.stderr != nil {
			_ = p.stderr.Close() // a blocked write of the demultiplexer returns
		}
		p.engine.close()
	})
	return err
}

func (p *codeStudioDockerProcess) Stderr() io.Reader {
	if p.stderr == nil {
		return nil
	}
	return p.stderr
}

func (p *codeStudioDockerProcess) Resize(ctx context.Context, cols, rows int) error {
	if !p.tty {
		return nil
	}
	cols, rows = codeStudioProcessSize(codeStudioProcessSpec{Cols: cols, Rows: rows})
	_, err := p.engine.client.DoJSON(ctx, http.MethodPost, fmt.Sprintf("exec/%s/resize?h=%d&w=%d", url.PathEscape(p.execID), rows, cols), nil, nil)
	return err
}

// Wait needs a caller that reads the output: the end of the stream is its first sign.
func (p *codeStudioDockerProcess) Wait(ctx context.Context) (*int, error) {
	before, _ := p.engine.container(ctx, p.containerID)
	ended := p.ended
	ticker := time.NewTicker(codeStudioExecPoll)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-ended:
			ended = nil // a program can close its output and run on
		case <-ticker.C:
			if state, _, err := p.engine.exec(ctx, p.execID); err != nil || state.Running {
				continue
			}
		}
		if code, err, over := p.exit(ctx, before); over {
			return code, err
		}
	}
}

// exit reads how the process ended; over is false while it runs. The stop of a container kills its processes, which
// looks like any other kill, so that code counts only while the same container runs on.
func (p *codeStudioDockerProcess) exit(ctx context.Context, before codeStudioContainerState) (code *int, err error, over bool) {
	deadline := time.Now().Add(codeStudioExecSettle)
	var state codeStudioExecState
	var failed error
	for {
		status := 0
		state, status, failed = p.engine.exec(ctx, p.execID)
		if (failed == nil && !state.Running) || status == http.StatusNotFound || time.Now().After(deadline) {
			break
		}
		if !codeStudioSleep(ctx, 50*time.Millisecond) {
			return nil, ctx.Err(), true
		}
	}
	if failed == nil && state.Running && !p.cut {
		return nil, nil, false
	}
	if failed == nil && !state.Running && state.ExitCode != nil && *state.ExitCode != codeStudioKilledExit {
		return state.ExitCode, nil, true
	}
	settled := time.Now().Add(codeStudioExecSettle / 2)
	for {
		now, err := p.engine.container(ctx, p.containerID)
		switch {
		case err != nil:
			return nil, errCodeStudioConnectionLost, true
		case !now.Running || (before.StartedAt != "" && now.StartedAt != before.StartedAt):
			return nil, errCodeStudioContainerStopped, true
		case time.Now().After(settled):
			switch {
			case failed == nil && state.Running:
				return nil, errCodeStudioConnectionLost, true
			case failed != nil || state.ExitCode == nil:
				return nil, errCodeStudioExitUnknown, true
			}
			return state.ExitCode, nil, true
		}
		if !codeStudioSleep(ctx, 100*time.Millisecond) {
			return nil, ctx.Err(), true
		}
	}
}

// codeStudioSleep waits for d and reports whether ctx is still valid.
func codeStudioSleep(ctx context.Context, d time.Duration) bool {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return true
	case <-ctx.Done():
		return false
	}
}
