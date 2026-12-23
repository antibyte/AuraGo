package server

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"sync/atomic"
	"time"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

// Calls on a pooled SSH connection. The SSH and SFTP libraries know no contexts: a call
// waits for its answer as long as the connection lives. Everything that asks the host for
// something therefore goes through codeStudioSSHAnswer.

const (
	// codeStudioSSHPatience is how long a host may take to answer a request. Files get
	// twice as long, because a disk may have to start first.
	codeStudioSSHPatience = 15 * time.Second
	// codeStudioSSHLateLimit bounds work that goes on after its request has ended, such as
	// the rest of a save.
	codeStudioSSHLateLimit   = 10 * time.Minute
	codeStudioSSHRetireCheck = time.Second
)

var errCodeStudioSSHSilent error = &codeStudioRemoteError{Status: http.StatusGatewayTimeout, Code: "ssh_unreachable",
	Message: "The SSH host does not answer."}

// codeStudioSSHLimit says when a host counts as silent.
type codeStudioSSHLimit struct {
	wait  time.Duration // 0 = only the context ends the call
	heard *atomic.Int64 // when the host last sent something that counts as progress; may be nil
}

func (l codeStudioSSHLimit) left(begin time.Time) time.Duration {
	if l.heard != nil {
		if heard := time.Unix(0, l.heard.Load()); heard.After(begin) {
			begin = heard
		}
	}
	return l.wait - time.Since(begin)
}

type codeStudioSSHResult[T any] struct {
	value T
	err   error
}

// codeStudioSSHAnswer returns when the call does, when ctx ends or when the host is silent.
// The call then goes on alone, so it must not touch variables of the caller; late gets what
// it still returns. A silent host retires the connection, which ends the call.
func codeStudioSSHAnswer[T any](ctx context.Context, c *codeStudioSSHConn, limit codeStudioSSHLimit, call func() (T, error), late func(T)) (T, error) {
	var none T
	if err := ctx.Err(); err != nil {
		return none, err
	}
	c.calls.Add(1)
	defer func() { c.calls.Add(-1); c.touch() }()
	results := make(chan codeStudioSSHResult[T], 1)
	go func() {
		value, err := call()
		results <- codeStudioSSHResult[T]{value, err}
	}()
	if result, ok := awaitCodeStudioSSH(ctx, limit, results); ok {
		return result.value, result.err
	}
	err := ctx.Err()
	if err == nil {
		c.retire()
		err = errCodeStudioSSHSilent
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), codeStudioSSHLateLimit)
		defer cancel()
		if limit.wait == 0 {
			limit.wait = c.pool.patience
		}
		result, ok := awaitCodeStudioSSH(ctx, limit, results)
		if !ok {
			c.retire()
			result = <-results
		}
		if result.err == nil && late != nil {
			late(result.value)
		}
	}()
	return none, err
}

// awaitCodeStudioSSH reports false when ctx has ended or the host is silent.
func awaitCodeStudioSSH[T any](ctx context.Context, limit codeStudioSSHLimit, results <-chan T) (result T, ok bool) {
	var silence <-chan time.Time
	begin := time.Now()
	timer := time.NewTimer(limit.wait)
	defer timer.Stop()
	if limit.wait > 0 {
		silence = timer.C
	}
	for {
		select {
		case result = <-results:
			return result, true
		case <-ctx.Done():
			return result, false
		case <-silence:
			left := limit.left(begin)
			if left <= 0 {
				return result, false
			}
			timer.Reset(left)
		}
	}
}

func (c *codeStudioSSHConn) requestLimit() codeStudioSSHLimit {
	return codeStudioSSHLimit{wait: c.pool.patience}
}

// ask is codeStudioSSHAnswer for a request of a session.
func (c *codeStudioSSHConn) ask(ctx context.Context, call func() error) error {
	_, err := codeStudioSSHAnswer(ctx, c, c.requestLimit(), func() (struct{}, error) { return struct{}{}, call() }, nil)
	return err
}

func (c *codeStudioSSHConn) openSession(ctx context.Context) (*ssh.Session, error) {
	session, err := codeStudioSSHAnswer(ctx, c, c.requestLimit(), c.client.NewSession, func(s *ssh.Session) { _ = s.Close() })
	if err != nil {
		return nil, codeStudioSSHSessionOpenError{err}
	}
	return session, nil
}

// startSession starts a command. It may run although the answer is missing, so silence is
// no error that a second try follows.
func (c *codeStudioSSHConn) startSession(ctx context.Context, session *ssh.Session, command string) error {
	err := c.ask(ctx, func() error { return session.Start(command) })
	if err == nil || errors.Is(err, errCodeStudioSSHSilent) {
		return err
	}
	return codeStudioSSHSessionOpenError{err}
}

// hangUp ends a session without waiting for the host. gone closes when the host has
// confirmed the end. If it does not, the session stays open there and its goroutines here,
// until the connection closes.
func (c *codeStudioSSHConn) hangUp(end func(), gone <-chan struct{}) {
	late := time.AfterFunc(c.pool.patience, c.retire)
	go func() {
		defer late.Stop()
		end()
		select {
		case <-gone:
		case <-c.done:
		}
	}()
}

// retire takes a connection that leaves requests unanswered out of the pool, so that the
// next request opens another one. What still works on it, such as a terminal, may go on.
// Then it is closed, and with it ends everything that waits for an answer.
func (c *codeStudioSSHConn) retire() {
	if !c.retired.CompareAndSwap(false, true) {
		return
	}
	c.pool.forget(c)
	go func() {
		defer c.close()
		ticker := time.NewTicker(codeStudioSSHRetireCheck)
		defer ticker.Stop()
		for c.busy() {
			select {
			case <-c.done:
				return
			case <-c.pool.stop:
				return
			case <-ticker.C:
			}
		}
	}()
}

// codeStudioSSHInput passes on what is written to it. Closing the writer ends the input of
// the session, closing the reader lets a waiting writer go even if the host takes nothing.
func codeStudioSSHInput(session io.WriteCloser) (*io.PipeReader, *io.PipeWriter) {
	reader, writer := io.Pipe()
	go func() {
		_, err := io.Copy(session, reader)
		_ = session.Close()
		_ = reader.CloseWithError(err)
	}()
	return reader, writer
}

// ---- files ----

// codeStudioSFTP are the files of a host during one request.
type codeStudioSFTP struct {
	ctx context.Context
	c   *codeStudioSSHConn
}

func (c *codeStudioSSHConn) files(ctx context.Context) codeStudioSFTP { return codeStudioSFTP{ctx, c} }

// codeStudioSFTPCall runs several steps as one: they are completed even if the request ends
// meanwhile.
func codeStudioSFTPCall[T any](s codeStudioSFTP, call func(*sftp.Client) (T, error), late func(T)) (T, error) {
	if s.c.retired.Load() {
		var none T
		return none, errCodeStudioSSHSilent
	}
	limit := codeStudioSSHLimit{wait: 2 * s.c.pool.patience, heard: &s.c.heard}
	return codeStudioSSHAnswer(s.ctx, s.c, limit, func() (T, error) { return call(s.c.sftpClient) }, late)
}

func (s codeStudioSFTP) do(call func(*sftp.Client) error) error {
	_, err := codeStudioSFTPCall(s, func(client *sftp.Client) (struct{}, error) { return struct{}{}, call(client) }, nil)
	return err
}

// afterwards runs fn even if the request has ended. It waits for it only until then.
func (s codeStudioSFTP) afterwards(fn func(codeStudioSFTP)) {
	done := make(chan struct{})
	go func() {
		defer close(done)
		fn(s.c.files(context.WithoutCancel(s.ctx)))
	}()
	select {
	case <-done:
	case <-s.ctx.Done():
	}
}

// discard removes a temporary file.
func (s codeStudioSFTP) discard(path string) {
	s.afterwards(func(files codeStudioSFTP) { _ = files.Remove(path) })
}

func (s codeStudioSFTP) Getwd() (string, error) {
	return codeStudioSFTPCall(s, (*sftp.Client).Getwd, nil)
}

func (s codeStudioSFTP) RealPath(path string) (string, error) {
	return codeStudioSFTPCall(s, func(client *sftp.Client) (string, error) { return client.RealPath(path) }, nil)
}

func (s codeStudioSFTP) ReadLink(path string) (string, error) {
	return codeStudioSFTPCall(s, func(client *sftp.Client) (string, error) { return client.ReadLink(path) }, nil)
}

func (s codeStudioSFTP) Stat(path string) (os.FileInfo, error) {
	return codeStudioSFTPCall(s, func(client *sftp.Client) (os.FileInfo, error) { return client.Stat(path) }, nil)
}

func (s codeStudioSFTP) Lstat(path string) (os.FileInfo, error) {
	return codeStudioSFTPCall(s, func(client *sftp.Client) (os.FileInfo, error) { return client.Lstat(path) }, nil)
}

func (s codeStudioSFTP) ReadDir(path string) ([]os.FileInfo, error) {
	return codeStudioSFTPCall(s, func(client *sftp.Client) ([]os.FileInfo, error) { return client.ReadDirContext(s.ctx, path) }, nil)
}

func (s codeStudioSFTP) Read(target, what string, max int64) ([]byte, error) {
	return codeStudioSFTPCall(s, func(client *sftp.Client) ([]byte, error) { return codeStudioSFTPRead(client, target, what, max) }, nil)
}

func (s codeStudioSFTP) MkdirAll(path string) error {
	return s.do(func(client *sftp.Client) error { return client.MkdirAll(path) })
}

func (s codeStudioSFTP) Remove(path string) error {
	return s.do(func(client *sftp.Client) error { return client.Remove(path) })
}

func (s codeStudioSFTP) Chmod(path string, mode os.FileMode) error {
	return s.do(func(client *sftp.Client) error { return client.Chmod(path, mode) })
}

func (s codeStudioSFTP) Symlink(target, link string) error {
	return s.do(func(client *sftp.Client) error { return client.Symlink(target, link) })
}

func (s codeStudioSFTP) Rename(from, to string) error {
	return s.do(func(client *sftp.Client) error { return client.Rename(from, to) })
}

// codeStudioHeardReader notes when the host last sent something.
type codeStudioHeardReader struct {
	io.Reader
	heard *atomic.Int64
}

func (r codeStudioHeardReader) Read(p []byte) (int, error) {
	n, err := r.Reader.Read(p)
	r.heard.Store(time.Now().UnixNano())
	return n, err
}

// openFiles starts the SFTP session of a new connection.
func (c *codeStudioSSHConn) openFiles() error {
	session, err := c.client.NewSession()
	if err != nil {
		return err
	}
	input, inputErr := session.StdinPipe()
	output, outputErr := session.StdoutPipe()
	complaints, complaintsErr := session.StderrPipe()
	if err := errors.Join(inputErr, outputErr, complaintsErr); err != nil {
		return err
	}
	if err := session.RequestSubsystem("sftp"); err != nil {
		return err
	}
	go func() { _, _ = io.Copy(io.Discard, complaints) }() // unread, it would use up the window
	c.sftpClient, err = sftp.NewClientPipe(codeStudioHeardReader{output, &c.heard}, input)
	return err
}
