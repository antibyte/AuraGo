package server

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Programs of the studio itself whose output is passed on while it comes: the list of all
// files, the archive of a folder and the copy of one. A request that ends takes its program
// with it.

// codeStudioProgram puts shell scripts together and leaves out indentation and the lines that
// are only a comment. An SSH host can limit the length of a command (Dropbear takes 9000 bytes).
func codeStudioProgram(scripts ...string) string {
	var program strings.Builder
	for line := range strings.Lines(strings.Join(scripts, "\n")) {
		if text := strings.TrimSpace(line); text != "" && !strings.HasPrefix(text, "#") {
			program.WriteString(strings.TrimLeft(line, " \t"))
		}
	}
	return program.String()
}

// Exit codes of code_studio_enter.sh, and the one of the scripts behind it for a program that
// is not installed.
const (
	codeStudioEnterMissing = 90
	codeStudioEnterNoWay   = 91
	codeStudioEnterDenied  = 92
	codeStudioNoTool       = 93
)

func codeStudioToolMissing(sentence string) error {
	return &codeStudioRemoteError{Status: http.StatusNotImplemented, Code: codeStudioCodeNotAvailable, Message: sentence, Err: errCodeStudioUnsupported}
}

// codeStudioEnterError is the answer when a script could not go into the folder, in the
// words that a listing of the folder has for it.
func codeStudioEnterError(code int) error {
	switch code {
	case codeStudioEnterMissing:
		return codeStudioBadRequest("no such file or directory")
	case codeStudioEnterNoWay:
		return codeStudioBadRequest("not a directory")
	case codeStudioEnterDenied:
		return codeStudioBadRequest("permission denied")
	}
	return nil
}

// codeStudioStreamBackend is a workspace that passes output on while it comes. It is separate
// from codeStudioBackend, like codeStudioFileBackend.
type codeStudioStreamBackend interface {
	codeStudioBackend
	// Stream runs a program in the root of the workspace. It has ended when Stream returns,
	// also when ctx or an error of Stdout has ended it. If that is not certain, the error is
	// a codeStudioStrayError.
	Stream(ctx context.Context, program codeStudioStream) (code int, err error)
}

type codeStudioStream struct {
	Argv           []string
	Stdout, Stderr io.Writer // Stderr has to take everything
	// Long is for what can take minutes. An SSH connection has separate places for that, and
	// a Git command or a save does not have to wait for it.
	Long bool
	Tag  codeStudioProcessTag // for an owner who has to find the program again
}

func (p codeStudioStream) tag() (codeStudioProcessTag, error) {
	if p.Tag.Nonce != "" {
		return p.Tag, nil
	}
	return newCodeStudioProcessTag(codeStudioProcessDAP) // hidden in the list of ports
}

var (
	_ codeStudioStreamBackend = (*codeStudioLocalBackend)(nil)
	_ codeStudioStreamBackend = (*codeStudioSSHBackend)(nil)
)

// codeStudioRecordLimit is far more than a path can have. A program that never ends a record
// must not fill the memory.
const codeStudioRecordLimit = 64 << 10

func codeStudioStreamsOf(b codeStudioBackend) (codeStudioStreamBackend, error) {
	if streams, ok := b.(codeStudioStreamBackend); ok {
		return streams, nil
	}
	return nil, codeStudioProcessesMissing("This function is not available.")
}

func (b *codeStudioLocalBackend) Stream(ctx context.Context, program codeStudioStream) (int, error) {
	ctx, release, err := b.holdProcesses(ctx)
	if err != nil {
		return -1, err
	}
	defer release()
	tag, err := program.tag()
	if err != nil {
		return -1, err
	}
	process, err := b.StartManaged(ctx, codeStudioProcessSpec{Argv: program.Argv, Tag: tag.String()})
	if codeStudioMayRun(err) {
		endCodeStudioStream(b, tag)
		return -1, codeStudioStrayError{err}
	}
	if err != nil {
		return -1, err
	}
	defer process.Close()
	_ = process.CloseWrite()
	ended, gone := make(chan struct{}), false
	stop := context.AfterFunc(ctx, func() {
		defer close(ended)
		gone = endCodeStudioStream(b, tag)
		_ = process.Close() // so that a read that still waits returns
	})
	complaints := make(chan struct{})
	go func() {
		defer close(complaints)
		if source := process.Stderr(); source != nil {
			_, _ = io.Copy(program.Stderr, source)
		}
	}()
	_, failed := io.Copy(program.Stdout, process)
	if failed == nil {
		<-complaints
		var code *int
		if code, failed = process.Wait(ctx); failed == nil && code == nil {
			failed = errCodeStudioExitUnknown
		}
		if failed == nil && stop() {
			return *code, nil
		}
	}
	if stop() {
		gone = endCodeStudioStream(b, tag)
		_ = process.Close()
	} else {
		<-ended
	}
	<-complaints
	return -1, codeStudioStreamFailure(gone, ctx.Err(), failed)
}

func codeStudioStreamFailure(gone bool, causes ...error) error {
	err := errors.Join(causes...)
	if !gone {
		return codeStudioStrayError{err}
	}
	return err
}

func (b *codeStudioSSHBackend) Stream(ctx context.Context, program codeStudioStream) (int, error) {
	tag, err := program.tag()
	if err != nil {
		return -1, err
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	// The library goes on without its reader, and the program would wait forever.
	stdout, stderr := &codeStudioStreamWriter{to: program.Stdout, failed: cancel}, &codeStudioStreamWriter{to: program.Stderr, failed: func() {}}
	line := "export " + codeStudioSessionEnv + "=" + tag.String() + "; cd " + shellQuote(b.root) + " && exec " + codeStudioShellJoin(program.Argv)
	code, connected := -1, false
	err = b.pool.withConn(ctx, b.rec.DeviceID, codeStudioSSHRetrySessionOpen, func(c *codeStudioSSHConn) (err error) {
		connected = true
		if program.Long {
			code, err = c.runLong(ctx, codeStudioSSHCommandLine(line), stdout, stderr)
		} else {
			code, err = c.run(ctx, codeStudioSSHCommandLine(line), nil, stdout, stderr, nil)
		}
		return err
	})
	refused := stdout.close()
	_ = stderr.close()
	switch {
	case refused == nil && err == nil && code >= 0:
		return code, nil
	case refused == nil && err == nil:
		err = errCodeStudioConnectionLost
	case refused == nil && (!connected || !codeStudioMayRun(err)):
		return -1, err
	}
	// An older SSH server does not pass the signal on that ends a session.
	gone := endCodeStudioStream(b, tag)
	return -1, codeStudioStreamFailure(gone && !errors.As(err, new(codeStudioStrayError)), refused, err)
}

// codeStudioStreamWriter reports the first error at once. The end of a session does not wait
// for its output for long, so what comes after close goes nowhere.
type codeStudioStreamWriter struct {
	mu     sync.Mutex
	to     io.Writer
	failed func()
	err    error
}

func (w *codeStudioStreamWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.err != nil {
		return 0, w.err
	}
	n, err := w.to.Write(p)
	if err != nil {
		w.err = err
		w.failed()
	}
	return n, err
}

// close returns the error of the writer, if there was one.
func (w *codeStudioStreamWriter) close() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	err := w.err
	w.err = io.ErrClosedPipe
	return err
}

// endCodeStudioStream ends what is left of a program whose request is over, and reports
// whether nothing is left.
func endCodeStudioStream(b codeStudioProcessBackend, tag codeStudioProcessTag) bool {
	ctx, cancel := context.WithTimeout(context.Background(), codeStudioEndGroupTimeout+5*time.Second)
	defer cancel()
	left, err := b.EndManaged(ctx, tag.String())
	return err == nil && left.Count == 0
}
