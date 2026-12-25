package server

import (
	"context"
	"net"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// Whatever ends a debug session, nothing of it stays: no process, no program of Delve, no
// admission, no lease of the container and no goroutine.
func TestCodeStudioDAPLeavesNothing(t *testing.T) {
	type state struct {
		env  *dapTestServer
		page *dapTestPage
		a    *dapTestAdapter
		conn *dapTestConn
	}
	for name, end := range map[string]func(t *testing.T, s state){
		"the page closes": func(t *testing.T, s state) {
			_ = s.page.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseGoingAway, ""), time.Now().Add(time.Second))
			s.conn.requireDisconnect(t, true)
		},
		"the connection of the page is cut": func(t *testing.T, s state) {
			_ = s.page.NetConn().(*net.TCPConn).SetLinger(0)
			_ = s.page.Close()
			s.conn.requireDisconnect(t, true)
		},
		"the adapter does not answer": func(t *testing.T, s state) {
			_ = s.page.Close()
			s.conn.next(t)
		},
		"the page asks for the end and the adapter does not answer": func(t *testing.T, s state) {
			s.page.send(t, `{"seq":7,"type":"request","command":"disconnect"}`)
			s.page.requireClose(t, websocket.CloseNormalClosure)
		},
		"the desktop becomes read-only": func(t *testing.T, s state) {
			s.env.revokeDesktopRuns()
			s.conn.requireDisconnect(t, true)
			s.page.requireClose(t, websocket.CloseServiceRestart)
		},
		"Docker is revoked": func(t *testing.T, s state) {
			s.env.revokeDockerTerminals()
			s.conn.requireDisconnect(t, true)
			s.page.requireClose(t, websocket.CloseServiceRestart)
		},
		"the server shuts down": func(t *testing.T, s state) {
			started, down := time.Now(), make(chan struct{})
			go func() {
				defer close(down)
				s.env.shutdownCodeStudioDebuggers(codeStudioRunShutdownWait)
			}()
			s.conn.requireDisconnect(t, true)
			<-down
			if s.env.ended(s.a.tag()) == 0 {
				t.Errorf("the shutdown did not wait for the end of the program (%s)", time.Since(started))
			}
			s.page.requireNotice(t, websocket.CloseGoingAway, "server_shutdown", "The debugger was ended because AuraGo is shutting down.")
			s.env.page(t, "go", 2).requireNotice(t, websocket.CloseGoingAway, "server_shutdown", "The debugger was ended because AuraGo is shutting down.")
		},
		"the end cannot be confirmed at first": func(t *testing.T, s state) {
			s.env.engine.set(func() { s.env.engine.end = "" })
			_ = s.page.Close()
			s.conn.requireDisconnect(t, true)
			waitDAPTest(t, "the second try", func() bool { return s.env.ended(s.a.tag()) >= 2 })
			s.env.engine.set(func() { s.env.engine.end = "0\n" })
		},
	} {
		for _, adapter := range []string{"go", "python", "node"} {
			t.Run(name+"/"+adapter, func(t *testing.T) {
				env := newDAPTestServer(t)
				page := env.page(t, adapter, 1)
				page.send(t, dapTestInitialize, dapTestLaunch(adapter, 1))
				a := env.adapter(t)
				conn := a.connection(t)
				conn.requireNext(t, dapTestInitialize)
				conn.requireNext(t, dapTestLaunch(adapter, 1))
				end(t, state{env, page, a, conn})
				env.requireSessionOver(t, a)
				if left := len(env.codeStudioDebug.unfinished); left != 0 {
					t.Errorf("%d groups are kept as unfinished", left)
				}
			})
		}
	}
}

func TestCodeStudioDAPTimeLimit(t *testing.T) {
	s := &Server{}
	ctx, cancel := context.WithTimeout(t.Context(), 0)
	defer cancel()
	if end := s.codeStudioDAPCause(ctx); end != codeStudioDAPTimeout {
		t.Errorf("end after the time limit = %+v", end)
	}
	stopped, stop := context.WithCancel(t.Context())
	stop()
	if end := s.codeStudioDAPCause(stopped); end != codeStudioDAPNoAccess {
		t.Errorf("end of the access = %+v", end)
	}
	s.integrationCtx = stopped
	if end := s.codeStudioDAPCause(stopped); end != codeStudioDAPShutdown {
		t.Errorf("end with the server = %+v", end)
	}
}

func TestCodeStudioDAPRefusedStarts(t *testing.T) {
	for name, tc := range map[string]struct {
		announce func(env *dapTestServer, a *dapTestAdapter)
		close    int
		code     string
		text     string
		output   string // "" for none
	}{
		"Delve is missing": {func(env *dapTestServer, a *dapTestAdapter) {
			a.send(1, "aurago-dap missing dlv\n")
			env.engine.finish(a.processTestExec, 127)
		}, codeStudioDAPCloseMissing, "debugger_missing", "dlv is not installed", ""},
		"others could have changed Delve": {func(env *dapTestServer, a *dapTestAdapter) {
			a.send(1, "aurago-dap unsafe dlv writable /home/developer/.local\n")
			env.engine.finish(a.processTestExec, 127)
		}, codeStudioDAPCloseMissing, "debugger_folder_unsafe", "dlv is not started, because others may have changed /home/developer/.local.", ""},
		"nobody knows what the script says about Delve": {func(env *dapTestServer, a *dapTestAdapter) {
			a.send(1, "aurago-dap unsafe dlv\n")
			env.engine.finish(a.processTestExec, 127)
		}, codeStudioDAPCloseMissing, "debugger_missing", "dlv is not installed", ""},
		"Delve ends at once": {func(env *dapTestServer, a *dapTestAdapter) {
			a.send(2, "dlv: exec format error\n")
			a.send(1, "aurago-dap ready /workspace\n")
			env.engine.finish(a.processTestExec, 126)
		}, codeStudioDAPCloseStartFailed, "debugger_start_failed", "The debugger could not be started.", "dlv: exec format error"},
		"no port in the output": {func(env *dapTestServer, a *dapTestAdapter) {
			a.send(1, "aurago-dap ready /workspace\n"+strings.Repeat("noise\n", 30))
		}, codeStudioDAPCloseStartFailed, "debugger_start_failed", "The debugger could not be started.", ""},
		"a folder of somebody else": {func(env *dapTestServer, a *dapTestAdapter) {
			a.send(1, "aurago-dap ready /workspace\naurago-dap folder /home/developer\n")
		}, codeStudioDAPCloseStartFailed, "debugger_start_failed", "The debugger could not be started.", ""},
		"nobody listens on the port": {func(env *dapTestServer, a *dapTestAdapter) {
			a.send(1, "aurago-dap ready /workspace\nDAP server listening at: 127.0.0.1:1\n")
		}, codeStudioDAPCloseStartFailed, "port_refused", "", ""},
	} {
		t.Run(name, func(t *testing.T) {
			env := newDAPTestServer(t)
			env.announce = func(a *dapTestAdapter) { tc.announce(env, a) }
			page := env.page(t, "go", 1)
			page.send(t, dapTestInitialize)
			messages, reason := page.requireClose(t, tc.close)
			if len(messages) == 0 || (tc.text != "" && reason != tc.text) || !strings.Contains(messages[len(messages)-1], `"code":"`+tc.code+`"`) {
				t.Errorf("end = %q, %q", messages, reason)
			}
			refused := `"data":{"code":"debugger_folder_unsafe","tool":"dlv","refused":{"reason":"writable","path":"/home/developer/.local","command":"chmod go-w '/home/developer/.local'"}}`
			if tc.code == "debugger_folder_unsafe" && !strings.Contains(messages[len(messages)-1], refused) {
				t.Errorf("the page does not know what to do: %s", messages[len(messages)-1])
			}
			if tc.output != "" && (len(messages) != 2 || !strings.Contains(messages[0], tc.output)) {
				t.Errorf("the page did not get the output %q: %q", tc.output, messages)
			}
			env.requireSessionOver(t, env.adapter(t))
		})
	}
	t.Run("the folder is missing", func(t *testing.T) {
		env := newDAPTestServer(t)
		env.launchStatus = "folder 0"
		page := env.page(t, "node", 1, "cwd=/workspace/none")
		page.requireNotice(t, codeStudioDAPCloseStartFailed, codeStudioCodeCwdNotFound, "The folder /workspace/none does not exist.")
		env.requireSessionOver(t, nil)
	})
	t.Run("the page leaves during the start", func(t *testing.T) {
		env := newDAPTestServer(t)
		env.announce = func(a *dapTestAdapter) { a.send(1, "aurago-dap ready /workspace\n") } // and then nothing
		page := env.page(t, "go", 1)
		page.send(t, dapTestInitialize, dapTestLaunch("go", 1))
		a := env.adapter(t)
		started := time.Now()
		_ = page.Close()
		env.requireSessionOver(t, a)
		if took := time.Since(started); took > codeStudioDAPStartWait/2 {
			t.Errorf("the start went on for %s without its page", took)
		}
	})
}

// ---- Limits ----

func TestCodeStudioDAPSessionLimit(t *testing.T) {
	env := newDAPTestServer(t)
	first := env.page(t, "python", 1)
	a := env.adapter(t)
	conn := a.connection(t)
	env.page(t, "node", 2)
	env.adapter(t).connection(t)
	env.page(t, "go", 3).requireNotice(t, codeStudioDAPCloseLimit, "debugger_limit", "Two programs are being debugged in this workspace. End one and try again.")

	// A page that was loaded again comes back before its last session has ended.
	first.send(t, dapTestInitialize)
	conn.next(t)
	_ = first.Close()
	waitDAPTest(t, "the end to begin", func() bool {
		env.codeStudioDebug.mu.Lock()
		defer env.codeStudioDebug.mu.Unlock()
		session := env.codeStudioDebug.sessions[first.id]
		return session == nil || session.leaving
	})
	env.page(t, "go", 4).send(t, dapTestInitialize)
	conn.requireDisconnect(t, true)
	env.adapter(t).connection(t).requireNext(t, dapTestInitialize)
}

func TestCodeStudioDAPPlaces(t *testing.T) {
	d := &codeStudioDAPSessions{}
	add := func(id int, workspace string) (*codeStudioDAPSession, error) {
		session := &codeStudioDAPSession{id: dapTestID(id), workspace: workspace, done: make(chan struct{})}
		ctx, cancel := context.WithTimeout(t.Context(), 300*time.Millisecond)
		defer cancel()
		return session, d.reserve(ctx, session)
	}
	must := func(id int, workspace string) *codeStudioDAPSession {
		t.Helper()
		session, err := add(id, workspace)
		if err != nil {
			t.Fatal(err)
		}
		return session
	}
	refused := func(id int, workspace, code string) {
		t.Helper()
		if _, err := add(id, workspace); err == nil || codeStudioDAPStartFailure(err).Code != code {
			t.Fatalf("session %d in %s: %v, want %s", id, workspace, err, code)
		}
	}
	first := must(1, "a")
	must(2, "a")
	refused(3, "a", "debugger_limit")
	must(3, "b")
	third := must(4, "c")
	refused(5, "d", "debugger_limit")
	refused(1, "d", "debugger_session_open")

	d.leave(first)
	refused(6, "a", "debugger_limit") // its end takes longer than the page waits
	freed := make(chan error, 1)
	go func() {
		session := &codeStudioDAPSession{id: dapTestID(7), workspace: "d", done: make(chan struct{})}
		freed <- d.reserve(t.Context(), session)
	}()
	time.Sleep(50 * time.Millisecond)
	d.release(first)
	if err := <-freed; err != nil {
		t.Errorf("a place that became free: %v", err)
	}
	refused(8, "c", "debugger_limit")
	d.release(third)
	must(8, "c")
	d.closed = true
	if _, err := add(9, "e"); err != codeStudioDAPShutdown {
		t.Errorf("after the shutdown: %v", err)
	}
}

// What could not be ended is tried again by the next session of the workspace, and what an
// earlier AuraGo process left is ended once. Neither delays the start.
func TestCodeStudioDAPLeftovers(t *testing.T) {
	env := newDAPTestServer(t)
	tag, _ := newCodeStudioProcessTag(codeStudioProcessDAP)
	other, _ := newCodeStudioProcessTag(codeStudioProcessDAP)
	env.codeStudioDebug.unfinished = []codeStudioDAPGroup{{"ssh_other", other.String(), ""}, {codeStudioLocalWorkspaceID, tag.String(), "/tmp/aurago-dap-left"}}
	sweeps := func() int { return env.ended(tag.Boot) }
	for id := range 2 {
		page := env.page(t, "python", id+1)
		a := env.adapter(t)
		page.send(t, dapTestInitialize)
		a.connection(t).requireNext(t, dapTestInitialize) // the start is over
		// A page that leaves earlier interrupts this, and the next session tries again.
		waitDAPTest(t, "the end of the leftovers", func() bool { return !strings.Contains(dapTestGoroutines(), "clearLeftovers") })
		if env.ended(tag.String()) != 1 || sweeps() != 1 {
			t.Fatalf("session %d: the leftovers were ended %d times after %d sweeps", id+1, env.ended(tag.String()), sweeps())
		}
		_ = page.Close()
		env.requireSessionOver(t, a)
	}
	if !strings.Contains(env.ran(), "rm -rf /tmp/aurago-dap-left") {
		t.Errorf("the folder of the leftovers is still there; commands: %s", env.ran())
	}
	if left := env.codeStudioDebug.unfinished; len(left) != 1 || left[0].workspace != "ssh_other" || env.ended(other.String()) != 0 {
		t.Errorf("kept %v", left)
	}
}

// Processes that survive are tried again by each session, and its page reads that something
// is still running and why.
func TestCodeStudioDAPSurvivorsAreTriedAgain(t *testing.T) {
	env := newDAPTestServer(t)
	parsed, _ := newCodeStudioProcessTag(codeStudioProcessDAP)
	tag := parsed.String()
	env.codeStudioDebug.unfinished = []codeStudioDAPGroup{{codeStudioLocalWorkspaceID, tag, "/tmp/aurago-dap-left"}}
	env.codeStudioDebug.swept = map[string]bool{"code-1": true} // only the group counts here
	kept := func() int {
		env.codeStudioDebug.mu.Lock()
		defer env.codeStudioDebug.mu.Unlock()
		return len(env.codeStudioDebug.unfinished)
	}
	for try, says := range []string{
		"2 processes of an earlier program are still running. AuraGo is not allowed to end what belongs to another user, for example after sudo.",
		"1 process of an earlier program is still running. The attempt to end it has failed.",
		"",
	} {
		env.engine.set(func() { env.engine.end = []string{"other_user 2\n", "1\n", "0\n"}[try] })
		page := env.page(t, "python", try+1)
		a := env.adapter(t)
		page.send(t, dapTestInitialize)
		a.connection(t).requireNext(t, dapTestInitialize)
		if says != "" {
			requireDAPNotice(t, page.next(t), "debugger_leftovers", says)
		}
		waitDAPTest(t, "the try", func() bool {
			return env.ended(tag) == try+1 && !strings.Contains(dapTestGoroutines(), "clearLeftovers")
		})
		if left := kept(); (left == 1) != (says != "") {
			t.Fatalf("%d groups are kept after try %d", left, try+1)
		}
		env.engine.set(func() { env.engine.end = "0\n" })
		_ = page.Close()
		env.requireSessionOver(t, a)
	}
	if !strings.Contains(env.ran(), "rm -rf /tmp/aurago-dap-left") {
		t.Errorf("the folder of the leftovers is still there; commands: %s", env.ran())
	}
}
