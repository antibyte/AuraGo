package server

import (
	"fmt"
	"io"
	"net"
	"net/http"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/ssh"
)

// serveRemote adds handleDAP for a workspace of the test instead of one from the store. Its
// sessions end before the host does.
func (env *dapTestServer) serveRemote(t *testing.T, b codeStudioBackend) {
	t.Cleanup(func() { env.shutdownCodeStudioDebuggers(dapTestWait) })
	env.remote = func(w http.ResponseWriter, r *http.Request) {
		request, err := codeStudioDAPRequestOf(r)
		if err != nil {
			writeCodeStudioBackendError(w, err)
			return
		}
		conn, err := codeStudioDAPUpgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		page := env.openCodeStudioDAPPage(codeStudioTestAccess(r.Context()), conn)
		if request.parent != "" {
			page.end(env.joinCodeStudioDebugger(page, b, request))
			return
		}
		page.end(env.debugCodeStudioProgram(page, b, request))
	}
}

// newDAPTestRemote returns a server whose debug route leads to an SSH host with the
// workspace in /srv/app, a link to /data/app.
func newDAPTestRemote(t *testing.T) (*dapTestServer, *codeStudioSSHFixture, *codeStudioSSHBackend, chan *sshTestProgram) {
	t.Helper()
	env := newDAPTestServer(t)
	f, b, programs := newSSHProcessTest(t, "ok 42")
	f.forward = func(host string, port int) (net.Conn, ssh.RejectionReason) {
		conn, err := net.Dial("tcp", net.JoinHostPort(host, fmt.Sprint(port)))
		if err != nil {
			return nil, ssh.ConnectionFailed
		}
		return conn, 0
	}
	f.exec = func(cmd string, _ []byte) (string, uint32) {
		if strings.Contains(cmd, "aurago-end-group") {
			return "0\n", 0
		}
		return "", 0
	}
	env.serveRemote(t, b)
	return env, f, b, programs
}

func (f *codeStudioSSHFixture) ran(part string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return slices.ContainsFunc(f.execs, func(cmd string) bool { return strings.Contains(cmd, part) })
}

// One of the two ways to js-debug on a host is forbidden there; the other needs no permission.
func TestCodeStudioDAPOverSSH(t *testing.T) {
	t.Run("forwarded socket", func(t *testing.T) { testDAPOverSSH(t, true) })
	t.Run("no sockets are forwarded", func(t *testing.T) { testDAPOverSSH(t, false) })
}

func testDAPOverSSH(t *testing.T, forwards bool) {
	env, f, _, programs := newDAPTestRemote(t)
	var ports, sockets atomic.Int32
	forward := f.forward
	f.forward = func(host string, port int) (net.Conn, ssh.RejectionReason) {
		ports.Add(1)
		return forward(host, port)
	}
	f.socket = func(path string) (net.Conn, ssh.RejectionReason) {
		sockets.Add(1)
		if forwards {
			if conn, err := tunnelTestDialSocket(path); err == nil {
				return conn, 0
			}
		}
		return nil, ssh.ConnectionFailed // as OpenSSH
	}
	root := env.page(t, "node", 1, "via=ssh", "cwd=/workspace/site")
	program := <-programs
	if !strings.Contains(program.cmd, "/srv/app/site") {
		t.Errorf("the adapter starts with %s", program.cmd)
	}
	a := &dapTestAdapter{t: t, language: "node", conns: make(chan *dapTestConn, 8)}
	a.listen()
	_, _ = io.WriteString(program, "aurago-dap ready /data/app\n"+a.hide())
	go dapTestRelay(program, a.port)
	conn := a.connection(t)

	root.send(t, `{"seq":2,"type":"request","command":"launch","arguments":{"type":"pwa-node","request":"launch","program":"/workspace/site/main.js","args":["/workspace/x"],"cwd":"/workspace/site","__workspaceFolder":"/workspace/site"}}`)
	conn.requireNext(t, `{"seq":2,"type":"request","command":"launch","arguments":{"type":"pwa-node","request":"launch","program":"/data/app/site/main.js","args":["/workspace/x"],"cwd":"/data/app/site","__workspaceFolder":"/data/app/site"}}`)
	conn.send(`{"seq":3,"type":"event","event":"output","body":{"output":"/data/app/x","source":{"path":"/data/app/site/main.js"}}}`)
	root.requireNext(t, `{"seq":3,"type":"event","event":"output","body":{"output":"/data/app/x","source":{"path":"/workspace/site/main.js"}}}`)

	// The configuration of a process comes back with the paths of the page.
	own := `{"type":"pwa-node","cwd":"/srv/app/site","__pendingTargetId":"x"}`
	shown := `{"type":"pwa-node","cwd":"/workspace/site","__pendingTargetId":"x"}`
	start := `{"seq":4,"type":"request","command":"startDebugging","arguments":{"request":"launch","configuration":%s}}`
	adopt := `{"seq":1,"type":"request","command":"launch","arguments":%s}`
	conn.send(fmt.Sprintf(start, own))
	root.requireNext(t, fmt.Sprintf(start, shown))
	child := env.page(t, "node", 2, "via=ssh", "parent="+root.id)
	childConn := a.connection(t)
	child.send(t, fmt.Sprintf(adopt, shown))
	childConn.requireNext(t, fmt.Sprintf(adopt, own))
	child.send(t, `{"seq":2,"type":"request","command":"setBreakpoints","arguments":{"source":{"path":"/workspace/site/main.js"}}}`)
	childConn.requireNext(t, `{"seq":2,"type":"request","command":"setBreakpoints","arguments":{"source":{"path":"/data/app/site/main.js"}}}`)

	_ = root.Close()
	childConn.requireDisconnect(t, true)
	conn.requireDisconnect(t, true)
	env.requireSessionOver(t, nil)
	if !f.ran("aurago-end-group") || !f.ran(a.private) {
		t.Error("the processes or the folder of the socket are still on the host")
	}
	want := int32(1) // once refused, it is not asked again
	if forwards {
		want = 2
	}
	if ports.Load() != 0 || sockets.Load() != want {
		t.Errorf("asked for %d ports and %d sockets, want none and %d", ports.Load(), sockets.Load(), want)
	}
}

// Delve has a socket only where it lets everybody in, for example on macOS. Without the
// forwarding of sockets there is no safe way to it.
func TestCodeStudioDAPDelveNeedsASocket(t *testing.T) {
	env, f, _, programs := newDAPTestRemote(t)
	f.forward = func(string, int) (net.Conn, ssh.RejectionReason) {
		t.Error("the bridge asked for a port")
		return nil, ssh.Prohibited
	}
	page := env.page(t, "go", 1, "via=ssh")
	program := <-programs
	_, _ = io.WriteString(program, "aurago-dap ready /srv/app\naurago-dap folder /tmp/aurago-dap-1\nDAP server listening at: /tmp/aurago-dap-1/s\n")
	page.requireNotice(t, codeStudioDAPCloseStartFailed, codeStudioCodeNoSockets, "The SSH server does not forward Unix sockets (AllowStreamLocalForwarding).")
	env.requireSessionOver(t, nil)
}

func TestCodeStudioDAPMissingToolOnHost(t *testing.T) {
	env, _, _, programs := newDAPTestRemote(t)
	page := env.page(t, "go", 1, "via=ssh")
	program := <-programs
	_, _ = io.WriteString(program, "aurago-dap missing dlv\n")
	program.exit(127)
	_ = program.Close()
	page.requireNotice(t, codeStudioDAPCloseMissing, "debugger_missing", "dlv is not installed on dev@127.0.0.1")
	env.requireSessionOver(t, nil)
}

// The processes on the host do not end with the connection. The bridge opens another one to
// end them.
func TestCodeStudioDAPLostConnection(t *testing.T) {
	env, f, b, programs := newDAPTestRemote(t)
	page := env.page(t, "python", 1, "via=ssh")
	program := <-programs
	_, _ = io.WriteString(program, "aurago-dap ready /srv/app\n")
	page.send(t, dapTestInitialize)
	newDAPTestConn(t, program, nil, nil).requireNext(t, dapTestInitialize) // the bridge works
	conn, err := b.pool.get(t.Context(), "dev1", "")
	if err != nil {
		t.Fatal(err)
	}
	conn.close() // the next one works again
	page.requireNotice(t, websocket.CloseInternalServerErr, "connection_lost", "The connection to the workspace was lost.")
	env.requireSessionOver(t, nil)
	if !f.ran("aurago-end-group") {
		t.Error("the processes on the host were not ended")
	}
}

// A host that answers nothing any more delays neither other workspaces nor, forever, the
// session itself.
func TestCodeStudioDAPSilentHost(t *testing.T) {
	env, f, b, programs := newDAPTestRemote(t)
	b.pool.patience = 2 * time.Second
	page := env.page(t, "python", 1, "via=ssh")
	program := <-programs
	_, _ = io.WriteString(program, "aurago-dap ready /srv/app\n")
	page.send(t, dapTestInitialize)
	f.mute.Store(true)
	_ = page.Close()
	starting := env.page(t, "python", 2, "via=ssh") // on the silent host

	started := time.Now()
	local := env.page(t, "python", 3)
	conn := env.adapter(t).connection(t)
	local.send(t, dapTestInitialize)
	conn.requireNext(t, dapTestInitialize)
	if took := time.Since(started); took > 5*time.Second {
		t.Errorf("the local workspace waited %s for the silent host", took)
	}
	_ = local.Close()

	starting.requireNotice(t, codeStudioDAPCloseStartFailed, "ssh_unreachable", "The SSH host does not answer.")
	for deadline := time.Now().Add(codeStudioDAPStartWait + codeStudioDAPCleanupWait); ; time.Sleep(100 * time.Millisecond) {
		env.codeStudioDebug.mu.Lock()
		left, kept := len(env.codeStudioDebug.sessions), len(env.codeStudioDebug.unfinished)
		env.codeStudioDebug.mu.Unlock()
		if left == 0 {
			if kept != 2 {
				t.Errorf("%d groups are kept for another try, want both", kept)
			}
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("%d sessions wait for the silent host", left)
		}
	}
}
