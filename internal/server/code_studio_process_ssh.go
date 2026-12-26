package server

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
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
// the tag, $2 the ID of the workspace. $3 says whether variables follow on stdin, up to a
// line with the tag. They do not travel in the command line, which other users of the host
// can read. A terminal is opened raw for them and gets its normal modes back here.
const codeStudioRemoteLaunchScript = codeStudioRemoteLSPPath + `
export GOTOOLCHAIN=local TERM=xterm-256color ` + codeStudioSessionEnv + `="$1" ` + codeStudioWorkspaceEnv + `="$2"
if [ "$3" = env ]; then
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
shift 3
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
	connected, opened := false, false
	err = b.pool.withConn(ctx, b.rec.DeviceID, codeStudioSSHRetrySessionOpen, func(c *codeStudioSSHConn) error {
		connected = true
		release, err := c.acquireLong()
		if err != nil {
			return err
		}
		process, err = startCodeStudioSSHProcess(ctx, c, release, b.rec.ID, folder, tag, spec)
		opened = !codeStudioSSHRetrySessionOpen(err)
		return err
	})
	switch {
	case err == nil:
	case !opened && errors.Is(ctx.Err(), context.DeadlineExceeded):
		return nil, codeStudioSSHSessionOpenError{errCodeStudioSSHSilent}
	case !connected:
		return nil, codeStudioSSHSessionOpenError{codeStudioSSHStartError(ctx, err)}
	default:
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
func (b *codeStudioSSHBackend) EndManaged(ctx context.Context, tag string) (codeStudioLeft, error) {
	if _, ok := parseCodeStudioProcessTag(tag); !ok {
		return codeStudioLeft{}, fmt.Errorf("end code studio processes: invalid tag %q", tag)
	}
	ctx, cancel := context.WithTimeout(ctx, codeStudioEndGroupTimeout)
	defer cancel()
	request := codeStudioEndRequest{Mode: codeStudioEndTag, Want: tag, Session: codeStudioProcessSessions.of(tag)}
	output := newCodeStudioCappedBuffer(4096)
	code, err := b.run(ctx, "exec "+codeStudioShellJoin(request.argv()), nil, output, io.Discard, nil)
	if err != nil {
		return codeStudioLeft{}, fmt.Errorf("end code studio processes: %w", err)
	}
	left, ok := parseCodeStudioEndGroup(output.String())
	if !ok {
		return codeStudioLeft{}, fmt.Errorf("end code studio processes: exit code %d, unexpected output %q", code, output.String())
	}
	if left.Count == 0 {
		codeStudioProcessSessions.forget(tag)
	}
	return left, nil
}

// codeStudioSSHManaged is one program on its own session channel.
type codeStudioSSHManaged struct {
	channel codeStudioSSHChannel
	conn    *codeStudioSSHConn
	tty     bool
	session int
	rest    []byte // output that came with the start line
	release func()

	endOnce, closeOnce sync.Once
	ended              chan struct{} // closed when the program has ended or the channel is gone
	gone               chan struct{} // closed when the channel is gone
	code               *int          // set before ended closes
}

type codeStudioSSHChannel struct {
	ssh.Channel
	requests <-chan *ssh.Request
}

// startCodeStudioSSHProcess opens the channel and waits until the program runs. It owns
// release from here on.
func startCodeStudioSSHProcess(ctx context.Context, c *codeStudioSSHConn, release func(), workspace, folder string, tag codeStudioProcessTag, spec codeStudioProcessSpec) (*codeStudioSSHManaged, error) {
	manage := func(channel codeStudioSSHChannel, release func()) *codeStudioSSHManaged {
		p := &codeStudioSSHManaged{channel: channel, conn: c, tty: spec.TTY, release: release, ended: make(chan struct{}), gone: make(chan struct{})}
		go p.watch(channel.requests)
		return p
	}
	channel, err := codeStudioSSHAnswer(ctx, c, c.requestLimit(), func() (codeStudioSSHChannel, error) {
		channel, requests, err := c.client.OpenChannel("session", nil)
		return codeStudioSSHChannel{channel, requests}, err
	}, func(channel codeStudioSSHChannel) { _ = manage(channel, func() {}).Close() })
	if err != nil {
		release()
		return nil, codeStudioSSHSessionOpenError{err}
	}
	p := manage(channel, release)
	if err := p.launch(ctx, workspace, folder, tag, spec); err != nil {
		_ = p.Close()
		if errors.Is(err, errCodeStudioSSHSilent) { // the program may run all the same
			err = &codeStudioRemoteError{Status: http.StatusGatewayTimeout, Code: codeStudioCodeConnectionLost, Message: err.Error(), Err: err}
		}
		return nil, err
	}
	return p, nil
}

func (p *codeStudioSSHManaged) launch(ctx context.Context, workspace, folder string, tag codeStudioProcessTag, spec codeStudioProcessSpec) error {
	if spec.TTY {
		if err := p.request(ctx, "pty-req", codeStudioSSHPtyRequest(spec), "The SSH server does not allow a terminal."); err != nil {
			return err
		}
		go func() { _, _ = io.Copy(io.Discard, p.channel.Stderr()) }() // unused, but it shares the window
	}
	source := "-"
	if len(spec.Env) > 0 {
		source = "env"
	}
	argv := append([]string{"sh", "-c", codeStudioRemoteLaunchScript, "aurago-run", tag.String(), workspace, source, tag.Nonce, folder}, spec.Argv...)
	// exec: the login shell, whose command line this is, does not stay behind.
	command := ssh.Marshal(struct{ Command string }{"exec " + codeStudioShellJoin(argv)})
	if err := p.request(ctx, "exec", command, "The SSH server does not allow programs to be started."); err != nil {
		return err
	}
	var block strings.Builder
	for _, entry := range spec.Env {
		name, value, _ := strings.Cut(entry, "=")
		block.WriteString("export " + name + "=" + shellQuote(value) + "\n")
	}
	type started struct {
		session int
		rest    []byte
	}
	// A login shell may take its time, so only ctx ends this.
	start, err := codeStudioSSHAnswer(ctx, p.conn, codeStudioSSHLimit{}, func() (start started, err error) {
		if block.Len() > 0 {
			if _, err := io.WriteString(p.channel, block.String()+tag.String()+"\n"); err != nil {
				return start, err
			}
		}
		start.session, start.rest, err = awaitCodeStudioStart(p.channel, tag.Nonce, spec)
		return start, err
	}, nil)
	p.session, p.rest = start.session, start.rest
	return err
}

func (p *codeStudioSSHManaged) request(ctx context.Context, name string, payload []byte, refused string) error {
	ok, err := codeStudioSSHAnswer(ctx, p.conn, p.conn.requestLimit(), func() (bool, error) { return p.channel.SendRequest(name, true, payload) }, nil)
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
	defer close(p.gone)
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
	p.closeOnce.Do(func() {
		p.conn.hangUp(func() { _ = p.channel.Close() }, p.gone)
		p.release()
	})
	return nil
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
