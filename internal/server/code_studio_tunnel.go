package server

import (
	"cmp"
	"context"
	_ "embed"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/crypto/ssh"
)

// Connections to a port or a Unix socket of the workspace. The container has no published
// port and usually no network, so a small helper inside it opens the connection and carries
// it over its stdin and stdout. An SSH host forwards the port or socket itself.

const (
	codeStudioTunnelStart = 20 * time.Second // until the server of the workspace took the connection
	// codeStudioTunnelLinger is how long a closed tunnel may take to end by itself.
	codeStudioTunnelLinger = 4 * time.Second
	codeStudioTunnelFrame  = 64 << 10
	// codeStudioSocketPath is what macOS takes for the path of a socket; Linux takes 107.
	codeStudioSocketPath = 103
)

// codeStudioTunnelScript describes its protocol itself. bash with /dev/tcp and cat would
// do without Python, but could not end one direction alone and could not tell an answer
// that is complete from one that was cut off.
//
//go:embed code_studio_tunnel.py
var codeStudioTunnelScript string

var codeStudioLoopbackHosts = []string{"127.0.0.1", "::1"}

func codeStudioPortRefused(port int, err error) error {
	return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "port_refused",
		Message: fmt.Sprintf("Nothing answers on port %d.", port), Err: err}
}

func codeStudioSocketRefused(err error) error {
	return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "port_refused", Message: "Nothing answers at the socket.", Err: err}
}

const (
	codeStudioCodeNoTunnel  = "tunnel_unavailable"
	codeStudioCodeNoSockets = "socket_forwarding_disabled" // of an SSH host that forwards no Unix sockets
)

func codeStudioTunnelUnavailable(message string, err error) error {
	return &codeStudioRemoteError{Status: http.StatusConflict, Code: codeStudioCodeNoTunnel, Message: message, Err: err}
}

func checkCodeStudioDial(port int, hosts []string) ([]string, error) {
	if port < 1 || port > 65535 {
		return nil, codeStudioBadRequest("the port must be between 1 and 65535")
	}
	if len(hosts) == 0 {
		return codeStudioLoopbackHosts, nil
	}
	for _, host := range hosts {
		if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() {
			return nil, fmt.Errorf("dial workspace port %d: %q is no loopback address", port, host)
		}
	}
	return hosts, nil
}

func checkCodeStudioSocket(path string) error {
	if !strings.HasPrefix(path, "/") || len(path) > codeStudioSocketPath || strings.ContainsRune(path, 0) {
		return fmt.Errorf("dial workspace socket: %q is no absolute path of at most %d bytes", path, codeStudioSocketPath)
	}
	return nil
}

// ---- local workspace ----

// DialPort needs a running container and never starts one.
func (b *codeStudioLocalBackend) DialPort(ctx context.Context, port int, hosts ...string) (net.Conn, error) {
	hosts, err := checkCodeStudioDial(port, hosts)
	if err != nil {
		return nil, err
	}
	return b.dialTunnel(ctx, port, "", hosts...)
}

// DialSocket needs a running container and never starts one.
func (b *codeStudioLocalBackend) DialSocket(ctx context.Context, path string) (net.Conn, error) {
	if err := checkCodeStudioSocket(path); err != nil {
		return nil, err
	}
	return b.dialTunnel(ctx, 0, path)
}

// dialTunnel connects to socket or, without one, to port at one of hosts.
func (b *codeStudioLocalBackend) dialTunnel(ctx context.Context, port int, socket string, hosts ...string) (net.Conn, error) {
	tag, err := newCodeStudioProcessTag(codeStudioProcessTunnel)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, codeStudioTunnelStart)
	defer cancel()
	// -I and -S: no module of the workspace takes the place of one the helper imports.
	argv := append([]string{"python3", "-I", "-S", "-c", codeStudioTunnelScript, cmp.Or(socket, strconv.Itoa(port))}, hosts...)
	process, err := b.StartManaged(ctx, codeStudioProcessSpec{Argv: argv, Tag: tag.String()})
	if err != nil {
		if codeStudioMayRun(err) {
			go endCodeStudioStream(b, tag)
		}
		var refused *codeStudioRemoteError
		if errors.As(err, &refused) && refused.Code == codeStudioCodeCommandNotFound {
			return nil, codeStudioTunnelUnavailable("Ports need python3 in the image of the workspace.", err)
		}
		return nil, err
	}
	conn := newCodeStudioTunnelConn(process, port, func(ctx context.Context) error {
		left, err := b.EndManaged(ctx, tag.String())
		if err == nil && left.Count > 0 {
			err = fmt.Errorf("%d processes left", left.Count)
		}
		return err
	})
	conn.socket = socket
	conn.onLeftover = func(err error) {
		b.h.warnCodeStudioFiles("code studio tunnel could not be ended", "port", port, "socket", socket, "error", err)
	}
	conn.onEnd = func() { codeStudioProcessSessions.forget(tag.String()) }
	if err := conn.await(ctx); err != nil {
		_ = conn.Close()
		return nil, err
	}
	return conn, nil
}

// codeStudioTunnelConn is the connection behind codeStudioTunnelScript.
type codeStudioTunnelConn struct {
	process    codeStudioManaged
	port       int
	socket     string                      // instead of a port
	kill       func(context.Context) error // ends the helper that does not end itself
	onLeftover func(error)
	onEnd      func()

	status  chan byte      // "+" or "-" once; closed without one when the helper ended
	in      *io.PipeReader // unbuffered: a slow reader slows the server down
	inWrite *io.PipeWriter
	ended   chan struct{} // the output of the helper has ended

	writeMu   sync.Mutex
	frame     []byte
	halfShut  bool
	closed    atomic.Bool
	closeOnce sync.Once
	gone      chan struct{} // everything is released
}

func newCodeStudioTunnelConn(process codeStudioManaged, port int, kill func(context.Context) error) *codeStudioTunnelConn {
	c := &codeStudioTunnelConn{process: process, port: port, kill: kill, onLeftover: func(error) {}, onEnd: func() {},
		status: make(chan byte, 1), ended: make(chan struct{}), gone: make(chan struct{})}
	c.in, c.inWrite = io.Pipe()
	if stderr := process.Stderr(); stderr != nil {
		go func() { _, _ = io.Copy(io.Discard, stderr) }()
	}
	go c.receive()
	return c
}

// await returns when the workspace took or refused the connection.
func (c *codeStudioTunnelConn) await(ctx context.Context) error {
	select {
	case status := <-c.status:
		switch status {
		case '+':
			return nil
		case '-':
			if c.socket != "" {
				return codeStudioSocketRefused(nil)
			}
			return codeStudioPortRefused(c.port, nil)
		}
		return codeStudioTunnelUnavailable("The connection to the port could not be opened.", errors.New("the tunnel ended without an answer"))
	case <-ctx.Done():
		return codeStudioCanceledStart(ctx)
	}
}

// receive reads the helper until it ends, also after Close: only then its end is known.
func (c *codeStudioTunnelConn) receive() {
	defer close(c.ended)
	var first [1]byte
	if _, err := io.ReadFull(c.process, first[:]); err != nil {
		close(c.status)
		_ = c.inWrite.CloseWithError(io.ErrUnexpectedEOF)
		return
	}
	c.status <- first[0]
	_ = c.inWrite.CloseWithError(c.receiveFrames())
	_, _ = io.Copy(io.Discard, c.process)
}

func (c *codeStudioTunnelConn) receiveFrames() error {
	var head [4]byte
	for {
		if _, err := io.ReadFull(c.process, head[:]); err != nil {
			return io.ErrUnexpectedEOF
		}
		size := int64(binary.BigEndian.Uint32(head[:]))
		if size == 0 {
			return io.EOF
		}
		if _, err := io.CopyN(c.inWrite, c.process, size); err != nil {
			return io.ErrUnexpectedEOF
		}
	}
}

func (c *codeStudioTunnelConn) Read(p []byte) (int, error) {
	n, err := c.in.Read(p)
	if errors.Is(err, io.ErrClosedPipe) {
		err = net.ErrClosed
	}
	return n, err
}

func (c *codeStudioTunnelConn) Write(p []byte) (int, error) {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	written := 0
	for len(p) > 0 {
		if c.closed.Load() || c.halfShut {
			return written, net.ErrClosed
		}
		part := p[:min(len(p), codeStudioTunnelFrame)]
		c.frame = append(binary.BigEndian.AppendUint32(c.frame[:0], uint32(len(part))), part...)
		if _, err := c.process.Write(c.frame); err != nil {
			if c.closed.Load() {
				err = net.ErrClosed
			}
			return written, err
		}
		written += len(part)
		p = p[len(part):]
	}
	return written, nil
}

// CloseWrite ends the own direction. The other one goes on.
func (c *codeStudioTunnelConn) CloseWrite() error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	if c.closed.Load() || c.halfShut {
		return net.ErrClosed
	}
	c.halfShut = true
	_, err := c.process.Write(make([]byte, 4))
	return err
}

// Close returns at once. The helper ends when its input ends; gone closes when nothing
// of it is left.
func (c *codeStudioTunnelConn) Close() error {
	err := net.ErrClosed
	c.closeOnce.Do(func() {
		err = nil
		c.closed.Store(true)
		_ = c.in.Close()
		go c.release()
	})
	return err
}

func (c *codeStudioTunnelConn) release() {
	defer close(c.gone)
	defer c.onEnd()
	shut := make(chan error, 1)
	go func() { shut <- c.process.CloseWrite() }() // a blocked transport can block here, too
	linger := time.NewTimer(codeStudioTunnelLinger)
	defer linger.Stop()
	for shut := shut; ; {
		select {
		case <-c.ended:
			_ = c.process.Close()
			return
		case err := <-shut:
			if shut = nil; err == nil {
				continue
			}
		case <-linger.C:
		}
		break
	}
	ctx, cancel := context.WithTimeout(context.Background(), codeStudioEndGroupTimeout)
	defer cancel()
	err := c.kill(ctx)
	_ = c.process.Close()
	if err != nil {
		c.onLeftover(err)
	}
}

func (c *codeStudioTunnelConn) LocalAddr() net.Addr {
	return &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1)}
}

func (c *codeStudioTunnelConn) RemoteAddr() net.Addr {
	if c.socket != "" {
		return &net.UnixAddr{Name: c.socket, Net: "unix"}
	}
	return &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1), Port: c.port}
}

// A pipe has no deadlines. Close ends every waiting call.
func (c *codeStudioTunnelConn) SetDeadline(time.Time) error      { return os.ErrNoDeadline }
func (c *codeStudioTunnelConn) SetReadDeadline(time.Time) error  { return os.ErrNoDeadline }
func (c *codeStudioTunnelConn) SetWriteDeadline(time.Time) error { return os.ErrNoDeadline }

// ---- SSH workspace ----

// DialPort asks the SSH server to connect. That takes no session slot.
func (b *codeStudioSSHBackend) DialPort(ctx context.Context, port int, hosts ...string) (net.Conn, error) {
	hosts, err := checkCodeStudioDial(port, hosts)
	if err != nil {
		return nil, err
	}
	addresses := make([]string, len(hosts))
	for i, host := range hosts {
		addresses[i] = net.JoinHostPort(host, strconv.Itoa(port))
	}
	ctx, cancel := context.WithTimeout(ctx, codeStudioTunnelStart)
	defer cancel()
	tunnel, err := b.forward(ctx, "tcp", addresses...)
	if err != nil {
		return nil, codeStudioSSHDialError(ctx, port, err)
	}
	return tunnel, nil
}

// DialSocket asks the SSH server to connect (direct-streamlocal@openssh.com). It answers a
// socket it must not forward (AllowStreamLocalForwarding), a kind of channel it does not know
// and a socket nobody listens on in much the same way.
func (b *codeStudioSSHBackend) DialSocket(ctx context.Context, path string) (net.Conn, error) {
	if err := checkCodeStudioSocket(path); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, codeStudioTunnelStart)
	defer cancel()
	tunnel, err := b.forward(ctx, "unix", path)
	var refused *ssh.OpenChannelError
	switch {
	case err == nil:
		return tunnel, nil
	case ctx.Err() == nil && errors.As(err, &refused):
		return nil, &codeStudioRemoteError{Status: http.StatusConflict, Code: codeStudioCodeNoSockets,
			Message: "The SSH server does not forward Unix sockets (AllowStreamLocalForwarding).", Err: err}
	}
	return nil, codeStudioSSHDialError(ctx, 0, err)
}

// forward returns a connection to the first address that takes one.
func (b *codeStudioSSHBackend) forward(ctx context.Context, network string, addresses ...string) (*codeStudioSSHTunnel, error) {
	var tunnel *codeStudioSSHTunnel
	err := b.pool.withConn(ctx, b.rec.DeviceID, codeStudioSSHRetryAlways, func(c *codeStudioSSHConn) error {
		var failed error
		for _, address := range addresses {
			c.tunnels.Add(1)
			conn, err := codeStudioSSHAnswer(ctx, c, c.requestLimit(), func() (net.Conn, error) { return c.client.Dial(network, address) },
				func(conn net.Conn) { _ = conn.Close() })
			if err == nil {
				tunnel = newCodeStudioSSHTunnel(conn, c)
				return nil
			}
			c.tunnels.Add(-1)
			var refused *ssh.OpenChannelError
			if !errors.As(err, &refused) || refused.Reason != ssh.ConnectionFailed {
				return err
			}
			failed = err
		}
		return failed
	})
	return tunnel, err
}

func codeStudioSSHDialError(ctx context.Context, port int, err error) error {
	var coded *codeStudioRemoteError
	var refused *ssh.OpenChannelError
	switch {
	case ctx.Err() != nil:
		return codeStudioCanceledStart(ctx)
	case errors.As(err, &coded):
		return err
	case errors.As(err, &refused):
		switch refused.Reason {
		case ssh.ConnectionFailed:
			return codeStudioPortRefused(port, err)
		case ssh.Prohibited, ssh.UnknownChannelType:
			return &codeStudioRemoteError{Status: http.StatusConflict, Code: "port_forwarding_disabled",
				Message: "The SSH server does not allow port forwarding (AllowTcpForwarding).", Err: err}
		}
		return codeStudioTunnelUnavailable("The SSH server opened no more connections.", err)
	case codeStudioSSHBroken(err):
		return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: codeStudioCodeConnectionLost, Message: "the SSH connection was lost", Err: err}
	}
	return codeStudioTunnelUnavailable("The connection to the port could not be opened.", err)
}

// codeStudioSSHTunnel keeps the shared SSH connection from its idle close.
type codeStudioSSHTunnel struct {
	net.Conn // of the SSH library, without deadlines
	conn     *codeStudioSSHConn
	in       *io.PipeReader // unbuffered: a slow reader slows the server down
	once     sync.Once
}

// newCodeStudioSSHTunnel reads through a pipe. A read of the SSH library ends only when the
// host confirms the end, and a silent one never does.
func newCodeStudioSSHTunnel(channel net.Conn, conn *codeStudioSSHConn) *codeStudioSSHTunnel {
	in, out := io.Pipe()
	go func() {
		_, err := io.Copy(out, channel)
		_ = out.CloseWithError(err) // nil is the end of the answer
	}()
	return &codeStudioSSHTunnel{Conn: channel, conn: conn, in: in}
}

func (t *codeStudioSSHTunnel) Read(p []byte) (int, error) {
	n, err := t.in.Read(p)
	switch {
	case errors.Is(err, io.ErrClosedPipe):
		err = net.ErrClosed
	case errors.Is(err, io.EOF) && t.conn.dead():
		err = io.ErrUnexpectedEOF // the end of the SSH connection, not of the answer
	}
	return n, err
}

func (t *codeStudioSSHTunnel) CloseWrite() error {
	if closer, ok := t.Conn.(interface{ CloseWrite() error }); ok {
		return closer.CloseWrite()
	}
	return errors.New("this connection has no half-close")
}

// Close can wait for a host that takes nothing. Whoever reads is free at once.
func (t *codeStudioSSHTunnel) Close() error {
	t.once.Do(func() {
		_ = t.in.Close()
		t.conn.touch()
		t.conn.tunnels.Add(-1)
	})
	return t.Conn.Close()
}
