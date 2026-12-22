package server

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/ssh"
)

// Managed processes of an SSH workspace: one session channel each. The channel is used
// directly, not through ssh.Session, whose Wait returns only when the channel closes: a
// child that keeps the output open would hide that the program has ended.

// codeStudioRemoteLaunchScript prepares the environment of codeStudioLaunchScript: $1 is
// the tag, $2 says whether variables follow on stdin, up to a line with the tag. They do
// not travel in the command line, which other users of the host can read. A terminal is
// opened raw for them and gets its normal modes back here.
const codeStudioRemoteLaunchScript = codeStudioRemoteLSPPath + `
export GOTOOLCHAIN=local TERM=xterm-256color ` + codeStudioSessionEnv + `="$1"
if [ "$2" = env ]; then
  _ag_v= _ag_l=
  while [ "$_ag_l" != "$1" ]; do
    _ag_v="$_ag_v$_ag_l
"
    IFS= read -r _ag_l || exit 1
  done
  eval "$_ag_v"
  unset _ag_v _ag_l
  [ -t 0 ] && stty echo icanon isig icrnl ixon iexten 2>/dev/null
fi
shift 2
` + codeStudioLaunchScript

var _ codeStudioProcessBackend = (*codeStudioSSHBackend)(nil)

func (b *codeStudioSSHBackend) StartManaged(ctx context.Context, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	tag, err := checkCodeStudioProcessSpec(spec)
	if err != nil {
		return nil, err
	}
	folder := b.root
	if spec.Cwd != "" {
		if folder, err = b.remote(spec.Cwd); err != nil {
			return nil, err
		}
	}
	var process *codeStudioSSHManaged
	err = b.pool.withConn(ctx, b.rec.DeviceID, codeStudioSSHRetrySessionOpen, func(c *codeStudioSSHConn) error {
		release, err := c.acquireLong()
		if err != nil {
			return &codeStudioRemoteError{Status: http.StatusTooManyRequests, Code: "ssh_sessions_busy",
				Message: "Too many terminals, language servers and programs use this SSH connection. Close one and try again.", Err: err}
		}
		process, err = startCodeStudioSSHProcess(ctx, c, release, folder, tag, spec)
		return err
	})
	if err != nil {
		return nil, codeStudioSSHStartError(ctx, err)
	}
	codeStudioProcessSessions.remember(spec.Tag, process)
	return process, nil
}

func codeStudioSSHStartError(ctx context.Context, err error) error {
	var coded *codeStudioRemoteError
	switch {
	case ctx.Err() != nil:
		return codeStudioCanceledStart(ctx)
	case errors.As(err, &coded):
		return err
	case codeStudioSSHBroken(err):
		return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: codeStudioCodeConnectionLost, Message: "the SSH connection was lost", Err: err}
	}
	return codeStudioRefusedStart(codeStudioCodeStartRefused, "The workspace could not start the program.", "", err)
}

// EndManaged needs no folder: the end must also work after the workspace was deleted.
func (b *codeStudioSSHBackend) EndManaged(ctx context.Context, tag string) (int, error) {
	if _, ok := parseCodeStudioProcessTag(tag); !ok {
		return 0, fmt.Errorf("end code studio processes: invalid tag %q", tag)
	}
	ctx, cancel := context.WithTimeout(ctx, codeStudioEndGroupTimeout)
	defer cancel()
	request := codeStudioEndRequest{Mode: codeStudioEndTag, Want: tag, Session: codeStudioProcessSessions.of(tag)}
	output := newCodeStudioCappedBuffer(4096)
	code, err := b.run(ctx, "exec "+codeStudioShellJoin(request.argv()), nil, output, io.Discard, nil)
	if err != nil {
		return 0, fmt.Errorf("end code studio processes: %w", err)
	}
	left, ok := parseCodeStudioEndGroup(output.String())
	if !ok {
		return 0, fmt.Errorf("end code studio processes: exit code %d, unexpected output %q", code, output.String())
	}
	if left == 0 {
		codeStudioProcessSessions.forget(tag)
	}
	return left, nil
}

// The ports package replaces ListenPorts and DialPort.
func (b *codeStudioSSHBackend) ListenPorts(context.Context) ([]codeStudioPort, error) {
	return nil, codeStudioProcessesMissing("Ports are not available.")
}

func (b *codeStudioSSHBackend) DialPort(context.Context, int) (net.Conn, error) {
	return nil, codeStudioProcessesMissing("Ports are not available.")
}

// codeStudioSSHManaged is one program on its own session channel.
type codeStudioSSHManaged struct {
	channel ssh.Channel
	conn    *codeStudioSSHConn
	tty     bool
	session int
	rest    []byte // output that came with the start line
	release func()

	endOnce, closeOnce sync.Once
	ended              chan struct{} // closed when the program has ended or the channel is gone
	code               *int          // set before ended closes
}

// startCodeStudioSSHProcess opens the channel and waits until the program runs. It owns
// release from here on. The library cannot cancel its requests, so the work goes on in
// its own goroutine when ctx ends and cleans up behind itself.
func startCodeStudioSSHProcess(ctx context.Context, c *codeStudioSSHConn, release func(), folder string, tag codeStudioProcessTag, spec codeStudioProcessSpec) (*codeStudioSSHManaged, error) {
	type opened struct {
		process *codeStudioSSHManaged
		err     error
	}
	result := make(chan opened, 1)
	go func() {
		process, err := openCodeStudioSSHProcess(ctx, c, release, folder, tag, spec)
		if err != nil {
			release()
		}
		result <- opened{process, err}
	}()
	select {
	case r := <-result:
		return r.process, r.err
	case <-ctx.Done():
		go func() {
			if r := <-result; r.process != nil {
				_ = r.process.Close()
			}
		}()
		return nil, ctx.Err()
	}
}

func openCodeStudioSSHProcess(ctx context.Context, c *codeStudioSSHConn, release func(), folder string, tag codeStudioProcessTag, spec codeStudioProcessSpec) (*codeStudioSSHManaged, error) {
	channel, requests, err := c.client.OpenChannel("session", nil)
	if err != nil {
		return nil, codeStudioSSHSessionOpenError{err}
	}
	p := &codeStudioSSHManaged{channel: channel, conn: c, tty: spec.TTY, release: release, ended: make(chan struct{})}
	go p.watch(requests)
	stop := context.AfterFunc(ctx, func() { _ = channel.Close() })
	err = p.launch(folder, tag, spec)
	if !stop() {
		err = ctx.Err()
	}
	if err != nil {
		_ = p.Close()
		return nil, err
	}
	return p, nil
}

func (p *codeStudioSSHManaged) launch(folder string, tag codeStudioProcessTag, spec codeStudioProcessSpec) error {
	if spec.TTY {
		if err := p.request("pty-req", codeStudioSSHPtyRequest(spec), "The SSH server does not allow a terminal."); err != nil {
			return err
		}
		go func() { _, _ = io.Copy(io.Discard, p.channel.Stderr()) }() // unused, but it shares the window
	}
	source := "-"
	if len(spec.Env) > 0 {
		source = "env"
	}
	argv := append([]string{"sh", "-c", codeStudioRemoteLaunchScript, "aurago-run", tag.String(), source, tag.Nonce, folder}, spec.Argv...)
	// exec: the login shell, whose command line this is, does not stay behind.
	command := ssh.Marshal(struct{ Command string }{"exec " + codeStudioShellJoin(argv)})
	if err := p.request("exec", command, "The SSH server does not allow programs to be started."); err != nil {
		return err
	}
	if len(spec.Env) > 0 {
		var block strings.Builder
		for _, entry := range spec.Env {
			name, value, _ := strings.Cut(entry, "=")
			block.WriteString("export " + name + "=" + shellQuote(value) + "\n")
		}
		if _, err := io.WriteString(p.channel, block.String()+tag.String()+"\n"); err != nil {
			return err
		}
	}
	var err error
	p.session, p.rest, err = awaitCodeStudioStart(p.channel, tag.Nonce, spec)
	return err
}

func (p *codeStudioSSHManaged) request(name string, payload []byte, refused string) error {
	ok, err := p.channel.SendRequest(name, true, payload)
	if err == nil && !ok {
		return codeStudioRefusedStart(codeStudioCodeStartRefused, refused, "", nil)
	}
	return err
}

// codeStudioSSHPtyRequest is the pty-req payload (RFC 4254, 6.2). With variables on
// stdin the terminal starts without echo and line editing, see codeStudioRemoteLaunchScript.
func codeStudioSSHPtyRequest(spec codeStudioProcessSpec) []byte {
	cooked := uint32(1)
	if len(spec.Env) > 0 {
		cooked = 0
	}
	var modes []byte
	for _, mode := range []byte{ssh.ECHO, ssh.ICANON, ssh.ISIG, ssh.ICRNL, ssh.IXON, ssh.IEXTEN} {
		modes = binary.BigEndian.AppendUint32(append(modes, mode), cooked)
	}
	for _, speed := range []byte{ssh.TTY_OP_ISPEED, ssh.TTY_OP_OSPEED} {
		modes = binary.BigEndian.AppendUint32(append(modes, speed), 14400)
	}
	cols, rows := codeStudioProcessSize(spec)
	return ssh.Marshal(struct {
		Term                      string
		Cols, Rows, Width, Height uint32
		Modes                     string
	}{"xterm-256color", uint32(cols), uint32(rows), 0, 0, string(append(modes, 0))})
}

// codeStudioSSHSignals are the signal names of RFC 4254, 6.10. As in a shell, a program
// ended by a signal has the exit code 128 + its number.
var codeStudioSSHSignals = map[string]int{"ABRT": 6, "ALRM": 14, "FPE": 8, "HUP": 1, "ILL": 4, "INT": 2, "KILL": 9,
	"PIPE": 13, "QUIT": 3, "SEGV": 11, "TERM": 15, "USR1": 10, "USR2": 12}

// watch answers the requests of the server until the channel is gone.
func (p *codeStudioSSHManaged) watch(requests <-chan *ssh.Request) {
	defer p.release()
	defer p.end(nil)
	for request := range requests {
		switch request.Type {
		case "exit-status":
			var status struct{ Code uint32 }
			if ssh.Unmarshal(request.Payload, &status) == nil {
				code := int(status.Code)
				p.end(&code)
			}
		case "exit-signal":
			var signal struct {
				Name       string
				CoreDumped bool
				Message    string
				Language   string
			}
			if ssh.Unmarshal(request.Payload, &signal) == nil && codeStudioSSHSignals[signal.Name] != 0 {
				code := 128 + codeStudioSSHSignals[signal.Name]
				p.end(&code)
			}
		}
		if request.WantReply {
			_ = request.Reply(false, nil)
		}
	}
}

func (p *codeStudioSSHManaged) end(code *int) {
	p.endOnce.Do(func() {
		p.code = code
		close(p.ended)
	})
}

func (p *codeStudioSSHManaged) groupSession() int { return p.session }

func (p *codeStudioSSHManaged) Read(b []byte) (int, error) {
	if len(p.rest) > 0 {
		n := copy(b, p.rest)
		p.rest = p.rest[n:]
		return n, nil
	}
	return p.channel.Read(b)
}

func (p *codeStudioSSHManaged) Write(b []byte) (int, error) { return p.channel.Write(b) }

func (p *codeStudioSSHManaged) CloseWrite() error {
	if p.tty {
		return errors.New("the input of this process cannot be closed")
	}
	return p.channel.CloseWrite()
}

func (p *codeStudioSSHManaged) Close() error {
	var err error
	p.closeOnce.Do(func() {
		err = p.channel.Close()
		p.release()
	})
	return err
}

func (p *codeStudioSSHManaged) Stderr() io.Reader {
	if p.tty {
		return nil
	}
	return p.channel.Stderr()
}

func (p *codeStudioSSHManaged) Resize(_ context.Context, cols, rows int) error {
	if !p.tty {
		return nil
	}
	cols, rows = codeStudioProcessSize(codeStudioProcessSpec{Cols: cols, Rows: rows})
	_, err := p.channel.SendRequest("window-change", false, ssh.Marshal(struct{ Cols, Rows, Width, Height uint32 }{uint32(cols), uint32(rows), 0, 0}))
	return err
}

func (p *codeStudioSSHManaged) Wait(ctx context.Context) (*int, error) {
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-p.ended:
	}
	if p.code != nil {
		return p.code, nil
	}
	// The channel ends a moment before the pool notices a lost connection.
	timer := time.NewTimer(500 * time.Millisecond)
	defer timer.Stop()
	select {
	case <-p.conn.done:
		return nil, errCodeStudioConnectionLost
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-timer.C:
		return nil, errCodeStudioExitUnknown
	}
}
