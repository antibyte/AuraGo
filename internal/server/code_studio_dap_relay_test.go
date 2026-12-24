package server

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// dapTestRelay plays the relay of code_studio_dap_start.js over the input and output of a
// process. port is the one that plays the socket.
func dapTestRelay(process io.ReadWriter, port int) {
	var mu sync.Mutex // of the output
	put := func(kind byte, id uint32, data []byte) {
		mu.Lock()
		defer mu.Unlock()
		_, _ = process.Write(codeStudioDAPRelayFrame(kind, id, data))
	}
	connections := map[uint32]net.Conn{}
	defer func() {
		for _, conn := range connections {
			_ = conn.Close()
		}
	}()
	input := bufio.NewReader(process)
	for {
		var head [codeStudioDAPRelayHead]byte
		if _, err := io.ReadFull(input, head[:]); err != nil {
			return
		}
		id := binary.BigEndian.Uint32(head[1:])
		data := make([]byte, binary.BigEndian.Uint32(head[5:]))
		if _, err := io.ReadFull(input, data); err != nil {
			return
		}
		switch conn := connections[id]; {
		case head[0] == 'o':
			conn, err := net.Dial("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
			if err != nil {
				put('x', id, nil)
				continue
			}
			connections[id] = conn
			put('o', id, nil)
			go func() {
				chunk := make([]byte, 40_000)
				for {
					n, err := conn.Read(chunk)
					if n > 0 {
						put('d', id, chunk[:n])
					}
					if err != nil {
						put('x', id, nil)
						return
					}
				}
			}()
		case conn == nil:
		case head[0] == 'd':
			_, _ = conn.Write(data)
		case head[0] == 'x':
			_ = conn.Close()
		}
	}
}

type dapTestStreams struct {
	io.Reader
	io.Writer
}

// newDAPTestRelay returns a relay and the input and output of its process.
func newDAPTestRelay(t *testing.T) (*codeStudioDAPRelay, dapTestStreams, *io.PipeWriter) {
	t.Helper()
	input, toProcess := io.Pipe()
	output, fromProcess := io.Pipe()
	r := newCodeStudioDAPRelay(toProcess)
	var running sync.WaitGroup
	running.Go(func() { r.receive(bufio.NewReader(output)) })
	running.Go(r.send)
	t.Cleanup(func() {
		_, _ = input.Close(), fromProcess.Close()
		running.Wait()
	})
	return r, dapTestStreams{input, fromProcess}, fromProcess
}

func TestCodeStudioDAPRelay(t *testing.T) {
	r, process, _ := newDAPTestRelay(t)
	port := tunnelTestServer(t, func(c *net.TCPConn) { _, _ = io.Copy(c, c) })
	go dapTestRelay(process, port)

	// Several connections at once lose and mix nothing.
	var all sync.WaitGroup
	for i := range 6 {
		all.Go(func() {
			conn, err := r.dial(t.Context())
			if err != nil {
				t.Error(err)
				return
			}
			data := bytes.Repeat([]byte{byte('a' + i), 0, 0xff, '\n'}, 300_000)
			go func() { _, _ = conn.Write(data) }()
			got := make([]byte, len(data))
			if _, err := io.ReadFull(conn, got); err != nil || !bytes.Equal(got, data) {
				t.Errorf("connection %d got something else back, %v", i, err)
			}
			waiting := make(chan error, 1)
			go func() { _, err := conn.Read(got); waiting <- err }()
			if err := conn.Close(); err != nil {
				t.Error(err)
			}
			if err := <-waiting; !errors.Is(err, net.ErrClosed) {
				t.Errorf("a waiting read ended with %v", err)
			}
			if _, err := conn.Write([]byte("x")); !errors.Is(err, net.ErrClosed) {
				t.Errorf("a write after Close ended with %v", err)
			}
		})
	}
	all.Wait()
	waitDAPTest(t, "the end of all connections", func() bool {
		r.mu.Lock()
		defer r.mu.Unlock()
		return len(r.connections) == 0
	})
}

// What the process says cannot be trusted to be right, and it can end or stop at any time.
func TestCodeStudioDAPRelayEnds(t *testing.T) {
	opened := func(t *testing.T) (*codeStudioDAPRelay, io.ReadWriteCloser, dapTestStreams, *io.PipeWriter) {
		r, process, output := newDAPTestRelay(t)
		go func() {
			var open [codeStudioDAPRelayHead]byte
			_, _ = io.ReadFull(process, open[:])
			_, _ = output.Write(bytes.Repeat(codeStudioDAPRelayFrame('o', 1, nil), 2)) // said twice
		}()
		conn, err := r.dial(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return r, conn, process, output
	}
	t.Run("js-debug closes the connection", func(t *testing.T) {
		_, conn, _, output := opened(t)
		go func() {
			_, _ = output.Write(codeStudioDAPRelayFrame('d', 1, []byte("last words")))
			_, _ = output.Write(codeStudioDAPRelayFrame('d', 7, []byte("for nobody")))
			_, _ = output.Write(bytes.Repeat(codeStudioDAPRelayFrame('x', 1, nil), 2))
		}()
		if data, err := io.ReadAll(conn); string(data) != "last words" || err != nil {
			t.Errorf("read %q, %v", data, err)
		}
		if _, err := conn.Write([]byte("x")); err == nil {
			t.Error("a closed connection took data")
		}
	})
	for name, says := range map[string]string{"the process ends": "", "something that is no frame": strings.Repeat("noise ", 10)} {
		t.Run(name, func(t *testing.T) {
			r, conn, _, output := opened(t)
			go func() { _, _ = io.WriteString(output, says); _ = output.Close() }()
			if _, err := io.ReadAll(conn); !errors.Is(err, io.ErrUnexpectedEOF) {
				t.Errorf("the connection ended with %v", err)
			}
			if _, err := r.dial(t.Context()); err == nil || codeStudioDAPStartFailure(err).Code != "port_refused" {
				t.Errorf("another connection: %v", err)
			}
		})
	}
	t.Run("the process takes nothing", func(t *testing.T) {
		r, conn, _, _ := opened(t)
		blocked := make(chan error, 1)
		go func() { _, err := conn.Write(make([]byte, 1<<20)); blocked <- err }()
		time.Sleep(20 * time.Millisecond)
		_ = conn.Close()
		if err := <-blocked; !errors.Is(err, net.ErrClosed) {
			t.Errorf("the blocked write ended with %v", err)
		}
		ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
		defer cancel()
		if _, err := r.dial(ctx); err == nil || codeStudioDAPStartFailure(err).Code != codeStudioCodeStartTimeout {
			t.Errorf("a connection that never opens: %v", err)
		}
	})
	t.Run("nobody listens", func(t *testing.T) {
		r, process, _ := newDAPTestRelay(t)
		go dapTestRelay(process, 1)
		if _, err := r.dial(t.Context()); err == nil || codeStudioDAPStartFailure(err).Code != "port_refused" {
			t.Errorf("err = %v", err)
		}
	})
}

func TestCodeStudioDAPAddress(t *testing.T) {
	const folder = "/tmp/aurago-dap-aB3"
	for name, tc := range map[string]struct {
		output, folder string
		port           int
		ok             bool
	}{
		"port":                      {"noise\nDAP server listening at: 127.0.0.1:4711\n", "", 4711, true},
		"no port yet":               {"listening at 127.0.0.1:0\n127.0.0.1:12\n", "", 12, true},
		"socket":                    {"aurago-dap folder " + folder + "\nDebug server listening at " + folder + "/s\n", folder, 0, true},
		"a port besides the socket": {"aurago-dap folder " + folder + "\n127.0.0.1:12\n", folder, 0, false},
		"another socket":            {"aurago-dap folder " + folder + "\nlistening at " + folder + "/s2\n", folder, 0, false},
		"another folder":            {"aurago-dap folder /home/me\nlistening at /home/me/s\n", "", 0, false},
		"a folder above":            {"aurago-dap folder /tmp/aurago-dap-1/..\nlistening at /tmp/aurago-dap-1/../s\n", "", 0, false},
		"silence":                   {"", "", 0, false},
	} {
		remembered := ""
		port, err := awaitCodeStudioDAPAddress(bufio.NewReader(strings.NewReader(tc.output)), func(folder string) { remembered = folder })
		if port != tc.port || remembered != tc.folder || (err == nil) != tc.ok {
			t.Errorf("%s: port %d, folder %q, %v", name, port, remembered, err)
		}
	}
}
