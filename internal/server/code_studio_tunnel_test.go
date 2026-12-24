package server

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
)

// tunnelTestServer accepts connections on a loopback port and gives each to serve.
func tunnelTestServer(t *testing.T, serve func(*net.TCPConn)) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go func() { defer conn.Close(); serve(conn.(*net.TCPConn)) }()
		}
	}()
	return ln.Addr().(*net.TCPAddr).Port
}

// tunnelTestEcho sends a greeting before it has read anything, reads up to the end of
// the input and only then answers with it: that needs a half-closed connection.
func tunnelTestEcho(conn *net.TCPConn) {
	_, _ = io.WriteString(conn, "hello ")
	data, err := io.ReadAll(conn)
	if err == nil {
		_, _ = conn.Write(data)
	}
}

func tunnelTestRoundTrip(t *testing.T, conn net.Conn) {
	t.Helper()
	data := make([]byte, 3<<20+7)
	_, _ = rand.Read(data)
	copy(data, "\x00\xff\r\n\x00\x00\x00\x00") // what a terminal or a framing error would change
	go func() {
		for part := range slices.Chunk(data, 100_003) {
			if _, err := conn.Write(part); err != nil {
				t.Errorf("write: %v", err)
				return
			}
		}
		if err := conn.(interface{ CloseWrite() error }).CloseWrite(); err != nil {
			t.Errorf("half-close: %v", err)
		}
	}()
	got, err := io.ReadAll(conn)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if !bytes.Equal(got, append([]byte("hello "), data...)) {
		t.Fatalf("%d bytes came back, want the %d sent ones after the greeting", len(got), len(data))
	}
	if _, err := conn.Write([]byte("x")); err == nil {
		t.Error("a write after the half-close must fail")
	}
}

// tunnelTestSockets has the ports that play the Unix sockets of a workspace, by path.
var tunnelTestSockets sync.Map

func tunnelTestDialSocket(path string) (net.Conn, error) {
	port, known := tunnelTestSockets.Load(path)
	if !known {
		return nil, errors.New("no such socket")
	}
	return net.Dial("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port.(int))))
}

// tunnelTestHelper plays code_studio_tunnel.py for one exec.
func tunnelTestHelper(x *processTestExec) {
	argv := x.Cmd[slices.Index(x.Cmd, "-S")+3:] // after the script: the port and the hosts, or a socket
	var conn net.Conn
	err := errors.New("no host")
	if strings.HasPrefix(argv[0], "/") {
		conn, err = tunnelTestDialSocket(argv[0])
	}
	for _, host := range argv[1:] {
		if conn, err = net.Dial("tcp", net.JoinHostPort(host, argv[0])); err == nil {
			break
		}
	}
	if err != nil {
		x.send(1, "-")
		_ = x.conn.Close()
		return
	}
	defer x.conn.Close()
	x.send(1, "+")
	both := make(chan struct{}, 2)
	go func() {
		defer func() { both <- struct{}{} }()
		for {
			var head [4]byte
			if _, err := io.ReadFull(x.reader, head[:]); err != nil {
				_ = conn.Close()
				return
			}
			size := binary.BigEndian.Uint32(head[:])
			if size == 0 {
				_ = conn.(*net.TCPConn).CloseWrite()
				return
			}
			_, _ = io.CopyN(conn, x.reader, int64(size))
		}
	}()
	go func() {
		defer func() { both <- struct{}{} }()
		chunk := make([]byte, 32<<10)
		for {
			n, err := conn.Read(chunk)
			if n > 0 {
				x.send(1, string(binary.BigEndian.AppendUint32(nil, uint32(n)))+string(chunk[:n]))
			}
			if err != nil {
				if errors.Is(err, io.EOF) {
					x.send(1, "\x00\x00\x00\x00")
				}
				return
			}
		}
	}()
	<-both
	<-both
}

func TestCodeStudioLocalTunnel(t *testing.T) {
	e, a := newProcessTestEngine(t)
	b := &codeStudioLocalBackend{h: codeStudioHandlers{docker: a}, containerID: "code-1"}
	helpers := make(chan *processTestExec, 4)
	play := tunnelTestHelper
	go func() {
		for x := range e.streams {
			tag, _ := strings.CutPrefix(x.Env[len(x.Env)-1], codeStudioSessionEnv+"=")
			parsed, _ := parseCodeStudioProcessTag(tag)
			if parsed.Kind != codeStudioProcessTunnel {
				t.Errorf("tag = %q", tag)
			}
			startedOK(x, parsed.Nonce)
			helpers <- x
			go play(x)
		}
	}()
	t.Cleanup(func() { close(e.streams) })

	t.Run("bytes and half-close", func(t *testing.T) {
		conn, err := b.DialPort(t.Context(), tunnelTestServer(t, tunnelTestEcho), "127.0.0.1")
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		if x := <-helpers; !slices.Equal(x.Cmd[len(x.Cmd)-7:len(x.Cmd)-3], []string{"python3", "-I", "-S", "-c"}) || x.Tty {
			t.Errorf("command = %q", x.Cmd)
		}
		tunnelTestRoundTrip(t, conn)
	})
	t.Run("a socket", func(t *testing.T) {
		const path = "/tmp/aurago-tunnel-test/s"
		tunnelTestSockets.Store(path, tunnelTestServer(t, tunnelTestEcho))
		defer tunnelTestSockets.Delete(path)
		conn, err := b.DialSocket(t.Context(), path)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		if x := <-helpers; x.Cmd[len(x.Cmd)-1] != path || conn.RemoteAddr().String() != path {
			t.Errorf("command = %q, connected to %s", x.Cmd, conn.RemoteAddr())
		}
		tunnelTestRoundTrip(t, conn)
		_, err = b.DialSocket(t.Context(), path+"-none")
		requireCodeStudioError(t, err, http.StatusBadGateway, "port_refused")
		<-helpers
	})
	t.Run("refused", func(t *testing.T) {
		ln, _ := net.Listen("tcp", "127.0.0.1:0")
		port := ln.Addr().(*net.TCPAddr).Port
		_ = ln.Close()
		_, err := b.DialPort(t.Context(), port, "127.0.0.1")
		requireCodeStudioError(t, err, http.StatusBadGateway, "port_refused")
		<-helpers
	})
	t.Run("close ends both sides", func(t *testing.T) {
		served := make(chan struct{})
		conn, err := b.DialPort(t.Context(), tunnelTestServer(t, func(c *net.TCPConn) { _, _ = io.Copy(io.Discard, c); close(served) }), "127.0.0.1")
		if err != nil {
			t.Fatal(err)
		}
		<-helpers
		waiting := make(chan error, 1)
		go func() { _, err := conn.Read(make([]byte, 1)); waiting <- err }()
		time.Sleep(20 * time.Millisecond)
		if err := conn.Close(); err != nil {
			t.Fatal(err)
		}
		if err := <-waiting; !errors.Is(err, net.ErrClosed) {
			t.Errorf("a waiting read ended with %v", err)
		}
		if _, err := conn.Write([]byte("x")); !errors.Is(err, net.ErrClosed) {
			t.Errorf("write after Close = %v", err)
		}
		if err := conn.Close(); !errors.Is(err, net.ErrClosed) {
			t.Errorf("second Close = %v", err)
		}
		for name, end := range map[string]<-chan struct{}{"server": served, "tunnel": conn.(*codeStudioTunnelConn).gone} {
			select {
			case <-end:
			case <-time.After(3 * time.Second):
				t.Errorf("the %s did not end", name)
			}
		}
	})
}

// scriptedTunnel is a tunnel whose helper says exactly what the test wants.
func scriptedTunnel(t *testing.T) (conn *codeStudioTunnelConn, helper net.Conn, killed chan struct{}) {
	t.Helper()
	near, far := net.Pipe()
	killed = make(chan struct{})
	conn = newCodeStudioTunnelConn(&tunnelTestProcess{Conn: near}, 80, func(context.Context) error { close(killed); return far.Close() })
	t.Cleanup(func() { _ = conn.Close(); _ = far.Close() })
	return conn, far, killed
}

type tunnelTestProcess struct{ net.Conn }

func (*tunnelTestProcess) CloseWrite() error                           { return errors.New("no half-close") }
func (*tunnelTestProcess) Resize(context.Context, int, int) error      { return nil }
func (*tunnelTestProcess) Stderr() io.Reader                           { return nil }
func (*tunnelTestProcess) Wait(context.Context) (code *int, err error) { return nil, nil }

func TestCodeStudioTunnelTellsAnEndFromACut(t *testing.T) {
	for _, test := range []struct {
		name, output string
		want         error
	}{
		{"complete", "+\x00\x00\x00\x02ok\x00\x00\x00\x00", nil},
		{"cut between frames", "+\x00\x00\x00\x02ok", io.ErrUnexpectedEOF},
		{"cut inside a frame", "+\x00\x00\x00\x05ok", io.ErrUnexpectedEOF},
		{"cut inside a length", "+\x00\x00\x00\x02ok\x00\x00", io.ErrUnexpectedEOF},
	} {
		t.Run(test.name, func(t *testing.T) {
			conn, helper, _ := scriptedTunnel(t)
			go func() { _, _ = io.WriteString(helper, test.output); _ = helper.Close() }()
			if err := conn.await(t.Context()); err != nil {
				t.Fatal(err)
			}
			data, err := io.ReadAll(conn)
			if string(data) != "ok" || !errors.Is(err, test.want) {
				t.Errorf("read %q, %v, want %v", data, err, test.want)
			}
		})
	}
	conn, helper, _ := scriptedTunnel(t)
	_ = helper.Close()
	requireCodeStudioError(t, conn.await(t.Context()), http.StatusConflict, "tunnel_unavailable")
}

func TestCodeStudioTunnelEndsAHelperThatStays(t *testing.T) {
	conn, helper, killed := scriptedTunnel(t)
	go func() { _, _ = helper.Write([]byte("+")) }()
	if err := conn.await(t.Context()); err != nil {
		t.Fatal(err)
	}
	blocked := make(chan error, 1)
	go func() { _, err := conn.Write(make([]byte, 1<<20)); blocked <- err }() // nobody reads it
	time.Sleep(20 * time.Millisecond)
	_ = conn.Close()
	select {
	case <-killed:
	case <-time.After(3 * time.Second):
		t.Fatal("the helper was not ended")
	}
	if err := <-blocked; !errors.Is(err, net.ErrClosed) {
		t.Errorf("the blocked write ended with %v", err)
	}
	<-conn.gone
}

func TestCodeStudioTunnelChecksItsTarget(t *testing.T) {
	b := &codeStudioLocalBackend{h: codeStudioHandlers{docker: fakeCodeStudioDockerAPI{}}, containerID: "code-1"}
	for _, port := range []int{0, -1, 65536} {
		if _, err := b.DialPort(t.Context(), port); err == nil {
			t.Errorf("port %d was accepted", port)
		}
	}
	for _, host := range []string{"10.0.0.1", "localhost", "example.com", "0.0.0.0", ""} {
		if _, err := b.DialPort(t.Context(), 80, host); err == nil || !strings.Contains(err.Error(), "no loopback address") {
			t.Errorf("host %q: %v", host, err)
		}
	}
	for _, path := range []string{"", "s", "../s", "/tmp/a\x00b", "/" + strings.Repeat("x", codeStudioSocketPath)} {
		if _, err := b.DialSocket(t.Context(), path); err == nil || !strings.Contains(err.Error(), "no absolute path") {
			t.Errorf("socket %q: %v", path, err)
		}
	}
}

func TestCodeStudioSSHTunnel(t *testing.T) {
	f := startCodeStudioSSHFixture(t)
	var asked []string
	var refusal ssh.RejectionReason
	f.forward = func(host string, port int) (net.Conn, ssh.RejectionReason) {
		f.mu.Lock()
		asked = append(asked, host)
		reason := refusal
		f.mu.Unlock()
		if reason != 0 {
			return nil, reason
		}
		conn, err := net.Dial("tcp", net.JoinHostPort(host, strconv.Itoa(port)))
		if err != nil {
			return nil, ssh.ConnectionFailed
		}
		return conn, 0
	}
	b, remote := newCodeStudioTestSSHBackend(t, f, "/srv/app")
	pooled, err := remote.pool.get(t.Context(), "dev1", "")
	if err != nil {
		t.Fatal(err)
	}
	conn, err := b.DialPort(t.Context(), tunnelTestServer(t, tunnelTestEcho), "127.0.0.1")
	if err != nil {
		t.Fatal(err)
	}
	remote.pool.closeIdle(time.Now().Add(time.Hour))
	if !pooled.busy() || pooled.dead() {
		t.Fatal("an open tunnel must keep the SSH connection")
	}
	tunnelTestRoundTrip(t, conn)
	_ = conn.Close()
	_ = conn.Close()
	if pooled.busy() {
		t.Fatal("a closed tunnel still counts")
	}

	ln, _ := net.Listen("tcp", "127.0.0.1:0")
	closed := ln.Addr().(*net.TCPAddr).Port
	_ = ln.Close()
	f.mu.Lock()
	asked = nil
	f.mu.Unlock()
	_, err = b.DialPort(t.Context(), closed)
	requireCodeStudioError(t, err, http.StatusBadGateway, "port_refused")
	if !slices.Equal(asked, codeStudioLoopbackHosts) {
		t.Errorf("tried %q", asked)
	}
	for reason, want := range map[ssh.RejectionReason]string{ssh.Prohibited: "port_forwarding_disabled",
		ssh.UnknownChannelType: "port_forwarding_disabled", ssh.ResourceShortage: "tunnel_unavailable"} {
		f.mu.Lock()
		refusal = reason
		f.mu.Unlock()
		_, err = b.DialPort(t.Context(), closed)
		requireCodeStudioError(t, err, http.StatusConflict, want)
	}
	if pooled.busy() {
		t.Fatal("a refused tunnel still counts")
	}

	const path = "/tmp/aurago-dap-test/s"
	_, err = b.DialSocket(t.Context(), path) // a kind of channel the server does not know
	requireCodeStudioError(t, err, http.StatusConflict, codeStudioCodeNoSockets)
	f.socket = func(asked string) (net.Conn, ssh.RejectionReason) {
		if asked != path {
			return nil, ssh.ConnectionFailed // what OpenSSH says to a forbidden one too
		}
		conn, _ := net.Dial("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(tunnelTestServer(t, tunnelTestEcho))))
		return conn, 0
	}
	_, err = b.DialSocket(t.Context(), path+"-none")
	requireCodeStudioError(t, err, http.StatusConflict, codeStudioCodeNoSockets)
	conn, err = b.DialSocket(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	tunnelTestRoundTrip(t, conn)
	_ = conn.Close()
	if pooled.busy() {
		t.Fatal("a closed or refused socket still counts")
	}

	f.mu.Lock()
	refusal = 0
	f.mu.Unlock()
	conn, err = b.DialPort(t.Context(), tunnelTestServer(t, func(c *net.TCPConn) {
		_, _ = io.WriteString(c, "part")
		_, _ = bufio.NewReader(c).ReadByte()
	}), "127.0.0.1")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := io.ReadFull(conn, make([]byte, 4)); err != nil {
		t.Fatal(err)
	}
	pooled.close()
	<-pooled.done
	if _, err := conn.Read(make([]byte, 1)); err == nil || errors.Is(err, io.EOF) {
		t.Errorf("a lost SSH connection looks like the end of the answer: %v", err)
	}
	_ = conn.Close()
}
