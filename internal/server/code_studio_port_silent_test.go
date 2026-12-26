package server

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
)

// An SSH host that keeps its connection but says nothing any more must not keep anybody's
// grant from its end.

// portTestRelay stands before an SSH server. While it is silent, no byte passes.
type portTestRelay struct {
	mu     sync.Mutex
	silent bool
	wake   *sync.Cond
	asked  atomic.Int32 // what AuraGo has sent to the silent host
}

func (r *portTestRelay) set(silent bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.silent = silent
	r.wake.Broadcast()
}

func (r *portTestRelay) copy(to, from net.Conn, asks bool) {
	defer to.Close()
	chunk := make([]byte, 32<<10)
	for {
		n, err := from.Read(chunk)
		r.mu.Lock()
		if r.silent && asks && n > 0 {
			r.asked.Add(1)
		}
		for r.silent {
			r.wake.Wait()
		}
		r.mu.Unlock()
		if n > 0 {
			if _, err := to.Write(chunk[:n]); err != nil {
				return
			}
		}
		if err != nil {
			return
		}
	}
}

// portTestSSHWorkspace adds a workspace on an SSH host to env. The host offers server.
func portTestSSHWorkspace(t *testing.T, env *portTestEnv, port int) (workspace string, relay *portTestRelay, looks *atomic.Int32) {
	t.Helper()
	const root = "/srv/app"
	f := startCodeStudioSSHFixture(t)
	relay, looks = &portTestRelay{}, &atomic.Int32{}
	relay.wake = sync.NewCond(&relay.mu)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	host := f.addr
	go func() {
		for {
			near, err := ln.Accept()
			if err != nil {
				return
			}
			far, err := net.Dial("tcp", host)
			if err != nil {
				_ = near.Close()
				return
			}
			go relay.copy(far, near, true)
			go relay.copy(near, far, false)
		}
	}()
	f.exec = func(cmd string, _ []byte) (string, uint32) {
		if !strings.Contains(cmd, "aurago-ports") {
			return "os=Linux\narch=x86_64\nshell=/bin/bash\n", 0
		}
		looks.Add(1)
		time.Sleep(100 * time.Millisecond) // time enough for others to ask, too
		return portsTestOutput(portsTestRow("127.0.0.1", port, 1000, 10), "p 10 - - in node", "f 10 10"), 0
	}
	f.forward = func(host string, port int) (net.Conn, ssh.RejectionReason) {
		conn, err := net.Dial("tcp", net.JoinHostPort(host, fmt.Sprint(port)))
		if err != nil {
			return nil, ssh.ConnectionFailed
		}
		return conn, 0
	}
	_, remote := newCodeStudioTestSSHBackend(t, f, root)
	remote.pool.closeAll()
	f.addr, f.port = ln.Addr().String(), ln.Addr().(*net.TCPAddr).Port
	remote = newCodeStudioRemote(f.testDial(t), env.Logger)
	codeStudioRemotes.Store(env.Server, remote)
	t.Cleanup(func() {
		relay.set(false)
		_ = ln.Close()
		remote.pool.closeAll()
		codeStudioRemotes.Delete(env.Server)
	})
	store, err := codeStudioHandlers{server: env.Server}.workspaceStore(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	record, err := store.Upsert(t.Context(), "dev1", root, "", nil)
	if err != nil {
		t.Fatal(err)
	}
	return record.ID, relay, looks
}

// openIn opens a port of another workspace on a host of its own below localhost. Such a
// grant is used again when the same port is opened again.
func (env *portTestEnv) openIn(t *testing.T, workspace string, port int) (portTestOpened, *codeStudioPortGrant) {
	t.Helper()
	resp := env.send(t, http.MethodPost, fmt.Sprintf("%s/api/code-studio/ports/%d/open", env.origin, port), nil, "Origin", env.origin,
		"Cookie", sessionCookieName+"="+env.session, codeStudioWorkspaceHeader, workspace)
	var o portTestOpened
	if err := json.NewDecoder(resp.Body).Decode(&o.codeStudioPortOpened); err != nil || resp.StatusCode != http.StatusOK || o.Mode != codeStudioPortLocalhost {
		t.Fatalf("open = %d %+v %v", resp.StatusCode, o, err)
	}
	o.base = strings.TrimSuffix(o.URL, "/")
	return o, env.codeStudioPorts.find(o.token())
}

func (g *codeStudioPortGrant) forget() { // what is known of the host is old
	target := *g.target.Load()
	target.checked = time.Now().Add(-time.Hour)
	g.target.Store(&target)
}

func TestCodeStudioPortSilentHostKeepsNoGrant(t *testing.T) {
	server := portTestSocketServer(t)
	env := newPortTestEnv(t, server)
	workspace, relay, looks := portTestSSHWorkspace(t, env, portTestPort(server))
	remote, grant := env.openIn(t, workspace, portTestPort(server))
	local := env.open(t, codeStudioPortPath, server)

	// Many requests share one look at the ports of the host.
	grant.forget()
	before := looks.Load()
	var wait sync.WaitGroup
	for range 8 {
		wait.Go(func() {
			conn, err := grant.dial(t.Context())
			if err != nil {
				t.Errorf("dial: %v", err)
				return
			}
			_ = conn.Close()
		})
	}
	wait.Wait()
	if n := looks.Load() - before; n != 1 {
		t.Errorf("8 connections looked %d times", n)
	}

	socket, _, err := env.socket(t, remote, "/hmr")
	if err != nil {
		t.Fatal(err)
	}
	events := env.send(t, http.MethodGet, remote.base+"/events", nil, remote.headers...)
	first := make([]byte, 9)
	if _, err := io.ReadFull(events.Body, first); err != nil {
		t.Fatal(err)
	}

	relay.set(true)
	grant.forget()
	ctx, leave := context.WithCancel(t.Context())
	defer leave()
	for range 4 { // what the browser asks for meanwhile
		go func() { _, _ = grant.dial(ctx) }()
	}
	waitCodeStudioLSP(t, "a look at the silent host", func() bool { return relay.asked.Load() > 0 })
	quick := func(what string, run func()) {
		t.Helper()
		done := make(chan struct{})
		start := time.Now()
		go func() { defer close(done); run() }()
		select {
		case <-done:
			t.Logf("%s: %v", what, time.Since(start).Round(time.Millisecond))
		case <-time.After(3 * time.Second):
			relay.set(false) // or the test would not end
			t.Fatalf("%s waits for the silent host", what)
		}
	}
	quick("a port of another workspace", func() {
		o := env.open(t, codeStudioPortPath, server)
		if resp := env.send(t, http.MethodGet, o.base+"/events", nil, o.headers...); resp.StatusCode != http.StatusOK {
			t.Errorf("page = %d", resp.StatusCode)
		}
	})
	quick("the same port again", func() {
		target := grant.target.Load()
		g := &codeStudioPortGrant{mode: grant.mode, site: grant.site, studio: grant.studio, workspace: workspace, port: grant.port}
		g.user.Store(grant.user.Load())
		again, _, err := env.issueCodeStudioPort(g, target.backend, codeStudioPort{Port: grant.port, Hosts: target.hosts})
		if err != nil || again != grant {
			t.Errorf("opened again: another grant %t, %v", again != grant, err)
		}
		grant.forget()
	})
	quick("the logout", func() {
		resp, body := env.read(t, http.MethodPost, env.origin+"/api/auth/logout", "Origin", env.origin, "Cookie", sessionCookieName+"="+env.session)
		if resp.StatusCode != http.StatusOK {
			t.Errorf("logout = %d %s", resp.StatusCode, body)
		}
	})
	quick("the end of all grants", func() {
		for len(env.codeStudioPorts.all()) > 0 {
			time.Sleep(10 * time.Millisecond)
		}
	})
	quick("the end of the events", func() { _, _ = io.Copy(io.Discard, events.Body) })
	quick("the end of the socket", func() { _, _, _ = socket.ReadMessage() })
	if resp, _ := env.get(t, local, "/"); resp.StatusCode != http.StatusForbidden {
		t.Errorf("after the logout, the other workspace answers %d", resp.StatusCode)
	}
}

// stuckPortBackend never comes back from a call, whatever its context says.
type stuckPortBackend struct {
	fakePortBackend
	end  chan struct{}
	late net.Conn
}

func (b *stuckPortBackend) DialPort(context.Context, int, ...string) (net.Conn, error) {
	<-b.end
	return b.late, nil
}

// stuckPortConn takes a while to close, as on a host that takes nothing.
type stuckPortConn struct {
	net.Conn
	end    chan struct{}
	closed atomic.Bool
}

func (c *stuckPortConn) Close() error {
	<-c.end
	c.closed.Store(true)
	return c.Conn.Close()
}

func TestCodeStudioPortStuckCalls(t *testing.T) {
	lookup, dial := codeStudioPortLookupWait, codeStudioPortDialWait
	codeStudioPortLookupWait, codeStudioPortDialWait = 100*time.Millisecond, 100*time.Millisecond
	t.Cleanup(func() { codeStudioPortLookupWait, codeStudioPortDialWait = lookup, dial })
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	near, far := net.Pipe()
	defer far.Close()
	late := &stuckPortConn{Conn: near, end: make(chan struct{})}
	b := &stuckPortBackend{end: make(chan struct{}), late: late}
	g := portTestGrant(t, s, b, "device-1", 5173)

	for range codeStudioPortTunnels + 1 { // more than there are slots
		if _, err := g.dial(t.Context()); !errors.Is(err, errCodeStudioPortHostSilent) {
			t.Fatalf("a dial without an answer = %v", err)
		}
	}
	if n := len(s.codeStudioPorts.slots); n != 0 {
		t.Errorf("%d slots are taken", n)
	}
	close(late.end)
	close(b.end)
	waitCodeStudioLSP(t, "the end of a connection that came too late", late.closed.Load)

	// A look that got stuck is the only one, and nobody waits for it twice.
	expired, cancel := context.WithCancel(t.Context())
	cancel()
	stuck := &codeStudioPortLookup{ctx: expired, done: make(chan struct{})}
	g.mu.Lock()
	g.lookup = stuck
	g.mu.Unlock()
	g.forget()
	start := time.Now()
	for range 100 {
		if _, err := g.dial(t.Context()); !errors.Is(err, errCodeStudioPortHostSilent) {
			t.Fatalf("a look without an answer = %v", err)
		}
	}
	if took := time.Since(start); took > 5*time.Second { // 10 s if each of them waits
		t.Errorf("100 dials waited %v", took)
	}

	// Closing takes as long as the host wants, but keeps nobody.
	near, far = net.Pipe()
	defer far.Close()
	slow := &stuckPortConn{Conn: near, end: make(chan struct{})}
	open := make(chan struct{})
	close(open)
	b = &stuckPortBackend{end: open, late: slow}
	g = portTestGrant(t, s, b, "device-2", 5173)
	conn, err := g.dial(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	start = time.Now()
	_ = conn.Close()
	g.revoke()
	if took := time.Since(start); took > 10*time.Second {
		t.Errorf("closing kept the caller for %v", took)
	}
	close(slow.end)
	waitCodeStudioLSP(t, "the slot", func() bool { return len(s.codeStudioPorts.slots) == 0 })
}

// Whoever reads from a silent host is free as soon as his side is closed.
func TestCodeStudioSSHTunnelOfASilentHost(t *testing.T) {
	server := portTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "part")
		w.(http.Flusher).Flush()
		<-r.Context().Done()
	})
	env := newPortTestEnv(t)
	workspace, relay, _ := portTestSSHWorkspace(t, env, portTestPort(server))
	_, grant := env.openIn(t, workspace, portTestPort(server))
	conn, err := grant.dial(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	_, _ = io.WriteString(conn, "GET / HTTP/1.1\r\nHost: x\r\n\r\n")
	if line, err := bufio.NewReader(conn).ReadString('\n'); err != nil || !strings.Contains(line, "200") {
		t.Fatalf("answer = %q %v", line, err)
	}
	relay.set(true)
	free := make(chan error, 1)
	go func() {
		_, err := io.Copy(io.Discard, conn)
		free <- err
	}()
	time.Sleep(50 * time.Millisecond)
	_ = conn.Close()
	select {
	case err := <-free:
		if !errors.Is(err, net.ErrClosed) {
			t.Errorf("the reader got %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("the reader waits for the silent host")
	}
}
