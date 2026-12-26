package server

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// dapTestStart is how js-debug asks for a debugger for one more process.
func dapTestStart(seq int, target string) string {
	return fmt.Sprintf(`{"seq":%d,"type":"request","command":"startDebugging","arguments":{"request":"launch","configuration":{"type":"pwa-node","name":"x [%d]","__pendingTargetId":%q}}}`, seq, seq, target)
}

// dapTestAdopt is how a page takes that process over.
func dapTestAdopt(seq int, target string) string {
	return fmt.Sprintf(`{"seq":2,"type":"request","command":"launch","arguments":{"type":"pwa-node","name":"x [%d]","__pendingTargetId":%q}}`, seq, target)
}

// dapTestTree is a node program with one process under the debugger.
func dapTestTree(t *testing.T) (env *dapTestServer, a *dapTestAdapter, root *dapTestPage, rootConn *dapTestConn, child *dapTestPage, childConn *dapTestConn) {
	t.Helper()
	env = newDAPTestServer(t)
	root = env.page(t, "node", 1)
	a = env.adapter(t)
	rootConn = a.connection(t)
	root.send(t, dapTestLaunch("node", 1))
	rootConn.next(t)
	child, childConn = env.adopt(t, a, root, rootConn, 10, "main", 2)
	return env, a, root, rootConn, child, childConn
}

// adopt lets the process behind parent start another one and gives that a page.
func (env *dapTestServer) adopt(t *testing.T, a *dapTestAdapter, parent *dapTestPage, parentConn *dapTestConn, seq int, target string, id int) (*dapTestPage, *dapTestConn) {
	t.Helper()
	parentConn.send(dapTestStart(seq, target))
	parent.requireNext(t, dapTestStart(seq, target))
	page := env.page(t, "node", id, "parent="+parent.id)
	conn := a.connection(t)
	page.send(t, dapTestInitialize, dapTestAdopt(seq, target))
	conn.requireNext(t, dapTestInitialize)
	conn.requireNext(t, dapTestAdopt(seq, target))
	return page, conn
}

func TestCodeStudioDAPProcessTree(t *testing.T) {
	env, a, root, rootConn, child, childConn := dapTestTree(t)
	grandchild, grandchildConn := env.adopt(t, a, child, childConn, 11, "worker", 3)

	// Each page has its own connection.
	childConn.send(`{"seq":12,"type":"event","event":"stopped","body":{"threadId":1}}`)
	child.requireNext(t, `{"seq":12,"type":"event","event":"stopped","body":{"threadId":1}}`)
	grandchild.send(t, `{"seq":5,"type":"request","command":"next","arguments":{"threadId":0}}`)
	grandchildConn.requireNext(t, `{"seq":5,"type":"request","command":"next","arguments":{"threadId":0}}`)

	// A page that leaves lets its process go on; the others stay.
	_ = child.Close()
	childConn.requireDisconnect(t, false)
	grandchildConn.send(`{"seq":13,"type":"event","event":"continued"}`)
	grandchild.requireNext(t, `{"seq":13,"type":"event","event":"continued"}`)

	// The end of the program is the end of all pages.
	root.send(t, `{"seq":7,"type":"request","command":"disconnect","arguments":{"terminateDebuggee":true}}`)
	rootConn.requireDisconnect(t, true)
	root.requireClose(t, websocket.CloseNormalClosure)
	grandchildConn.requireDisconnect(t, true)
	if messages, _ := grandchild.requireClose(t, websocket.CloseNormalClosure); len(messages) != 0 {
		t.Errorf("the page of the process got %q at the end", messages)
	}
	env.requireSessionOver(t, a)
}

// js-debug answers the end of a program only after the pages of its processes have left.
func TestCodeStudioDAPProgramEndsWithItsPage(t *testing.T) {
	env, a, root, rootConn, child, childConn := dapTestTree(t)
	_ = root.Close()
	childConn.requireDisconnect(t, true)
	rootConn.requireDisconnect(t, true)
	child.requireClose(t, websocket.CloseNormalClosure)
	env.requireSessionOver(t, a)
}

// A closing browser tab ends its sockets in any order. The process must not run on from its
// breakpoint in between.
func TestCodeStudioDAPTabCloses(t *testing.T) {
	env, a, root, rootConn, child, childConn := dapTestTree(t)
	_ = child.Close()
	time.Sleep(codeStudioDAPPartWait / 10)
	_ = root.Close()
	childConn.requireDisconnect(t, true)
	rootConn.requireDisconnect(t, true)
	env.requireSessionOver(t, a)
}

// Whoever has lost the network has lost all sockets. The one that is noticed first ends the
// program, or the process would run on until the others are noticed.
func TestCodeStudioDAPSilentPage(t *testing.T) {
	options := dockerManagerTerminalServeOptions
	dockerManagerTerminalServeOptions.PongWait = 2 * time.Second
	t.Cleanup(func() { dockerManagerTerminalServeOptions = options })
	env, a, root, rootConn, child, childConn := dapTestTree(t)
	const alive = `{"seq":5,"type":"request","command":"threads"}`
	stop, stopped := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(stopped)
		for {
			select {
			case <-stop:
				return
			case <-time.After(100 * time.Millisecond):
				_ = root.WriteMessage(websocket.TextMessage, []byte(alive))
			}
		}
	}()
	childConn.requireDisconnect(t, true)
	child.requireClose(t, websocket.CloseGoingAway)
	root.requireClose(t, websocket.CloseGoingAway)
	close(stop)
	<-stopped
	for raw := alive; raw == alive; {
		if raw = rootConn.next(t); raw != alive && !strings.Contains(raw, `"terminateDebuggee":true`) {
			t.Errorf("the adapter got %s", raw)
		}
	}
	env.requireSessionOver(t, a)
}

// A process whose parent has ended in the meantime still finds its page.
func TestCodeStudioDAPOrphanedProcess(t *testing.T) {
	env, a, _, _, child, childConn := dapTestTree(t)
	childConn.send(dapTestStart(11, "service"))
	child.requireNext(t, dapTestStart(11, "service"))
	child.send(t, `{"seq":5,"type":"request","command":"disconnect","arguments":{}}`)
	childConn.requireDisconnect(t, false)
	child.requireClose(t, websocket.CloseNormalClosure)

	orphan := env.page(t, "node", 3, "parent="+child.id)
	conn := a.connection(t)
	orphan.send(t, dapTestAdopt(11, "service"))
	conn.requireNext(t, dapTestAdopt(11, "service"))
}

// A page gets exactly the process its parent was asked for, and gets it once.
func TestCodeStudioDAPAdoptsOnlyItsProcess(t *testing.T) {
	env, a, root, rootConn, child, childConn := dapTestTree(t)
	rootConn.send(dapTestStart(11, "worker"))
	root.requireNext(t, dapTestStart(11, "worker"))
	childConn.send(dapTestStart(12, "deep"))
	child.requireNext(t, dapTestStart(12, "deep"))

	page := env.page(t, "node", 3, "parent="+root.id)
	conn := a.connection(t)
	for name, message := range map[string]string{
		"taken already":         dapTestAdopt(10, "main"),
		"of another parent":     dapTestAdopt(12, "deep"),
		"made up":               dapTestAdopt(11, "guess"),
		"another command":       strings.Replace(dapTestAdopt(11, "worker"), `"command":"launch"`, `"command":"attach"`, 1),
		"one more setting":      strings.Replace(dapTestAdopt(11, "worker"), `"type":"pwa-node"`, `"attachSimplePort":9229,"type":"pwa-node"`, 1),
		"a program of its own":  dapTestLaunch("node", 3),
		"no configuration":      `{"seq":2,"type":"request","command":"launch"}`,
		"a restart as launcher": `{"seq":2,"type":"request","command":"restart","arguments":{"arguments":{"type":"pwa-node","request":"launch","program":"/x"}}}`,
	} {
		t.Log(name)
		page.send(t, message)
		page.requireRefusal(t, 2, "debugger_attach_refused")
	}
	conn.requireSilence(t)
	// Another spelling is the same configuration; the adapter gets its own.
	page.send(t, `{"seq":2,"type":"request","command":"launch","arguments":{ "__pendingTargetId":"\u0077orker", "name":"x [11]", "type":"pwa-node" }}`)
	conn.requireNext(t, dapTestAdopt(11, "worker"))
	page.send(t, dapTestAdopt(11, "worker"))
	page.requireRefusal(t, 2, "debugger_attach_refused")
}

func TestCodeStudioDAPForeignParent(t *testing.T) {
	env, a, root, _, _, _ := dapTestTree(t)
	python := env.page(t, "python", 20)
	env.adapter(t).connection(t)
	unknown := func(t *testing.T, page *dapTestPage) {
		t.Helper()
		page.requireNotice(t, codeStudioDAPCloseStartFailed, "debugger_parent_unknown", "The program of this process is not being debugged.")
		a.requireNoConnection(t)
	}
	t.Run("no such session", func(t *testing.T) { unknown(t, env.page(t, "node", 30, "parent="+dapTestID(99))) })
	t.Run("itself", func(t *testing.T) { unknown(t, env.page(t, "node", 30, "parent="+dapTestID(30))) })
	t.Run("another adapter", func(t *testing.T) { unknown(t, env.page(t, "go", 30, "parent="+root.id)) })
	t.Run("an adapter without processes", func(t *testing.T) { unknown(t, env.page(t, "python", 30, "parent="+python.id)) })
	t.Run("the session of its parent", func(t *testing.T) {
		env.page(t, "node", 1, "parent="+root.id).requireNotice(t, codeStudioDAPCloseStartFailed, "debugger_session_open", "This debug session is already open.")
	})

	// Neither another login nor another workspace finds the program.
	request := codeStudioDAPRequest{adapter: codeStudioDAPAdapters["node"], session: dapTestID(31), parent: root.id}
	d := &env.codeStudioDebug
	for name, tc := range map[string]struct {
		workspace string
		access    codeStudioAccess
	}{
		"another workspace": {"ssh_other", codeStudioAccess{}},
		"another session":   {codeStudioLocalWorkspaceID, codeStudioAccess{session: "1893456000.bm9uY2U.c2ln"}},
		"an API token":      {codeStudioLocalWorkspaceID, codeStudioAccess{bearer: true, token: "aura_x"}},
	} {
		if link, err := d.join(dapTestPageOf(tc.access), tc.workspace, request); err == nil || link != nil || codeStudioDAPStartFailure(err).Code != "debugger_parent_unknown" {
			t.Errorf("%s: %v, %v", name, link, err)
		}
	}
	link, err := d.join(dapTestPageOf(codeStudioAccess{}), codeStudioLocalWorkspaceID, request)
	if err != nil {
		t.Fatalf("the same login and workspace: %v", err)
	}
	d.part(link)
}

func dapTestPageOf(access codeStudioAccess) *codeStudioDAPPage {
	return &codeStudioDAPPage{socket: &codeStudioSocket{access: &access}}
}

// Eight processes have a page. The ninth is refused, and the bridge lets it run.
func TestCodeStudioDAPNinthProcess(t *testing.T) {
	env, a, root, rootConn, _, _ := dapTestTree(t)
	for i := range 7 {
		env.adopt(t, a, root, rootConn, 20+i, fmt.Sprint("p", i), 3+i)
	}
	rootConn.send(dapTestStart(40, "ninth"))
	root.requireNext(t, dapTestStart(40, "ninth"))
	env.page(t, "node", 40, "parent="+root.id).requireNotice(t, codeStudioDAPCloseLimit, "debugger_processes",
		"The debugger is connected to eight processes of this program. The others run without it.")
	a.requireNoConnection(t)

	root.send(t, `{"seq":8,"type":"response","request_seq":40,"command":"startDebugging","success":false}`)
	rootConn.requireNext(t, `{"seq":8,"type":"response","request_seq":40,"command":"startDebugging","success":false}`)
	release := a.connection(t)
	release.next(t) // initialize
	release.next(t) // configurationDone
	if got := release.next(t); !strings.Contains(got, `"command":"launch"`) || !strings.Contains(got, `"__pendingTargetId":"ninth"`) {
		t.Fatalf("the bridge sent %s", got)
	}
	release.send(`{"seq":1,"type":"event","event":"initialized"}`, dapTestStart(2, "tenth"), `{"seq":3,"type":"response","request_seq":3,"command":"launch","success":true}`)
	release.requireDisconnect(t, false)
	if end := release.next(t); end != "" {
		t.Errorf("after the end the bridge sent %s", end)
	}
	// What the released process started in that moment is let go, too.
	again := a.connection(t)
	again.next(t)
	again.next(t)
	if got := again.next(t); !strings.Contains(got, `"__pendingTargetId":"tenth"`) {
		t.Fatalf("the bridge sent %s", got)
	}
	_ = root.Close() // with a release under way
	env.requireSessionOver(t, a)
}

// The page may refuse a process it does not know, or one it has got: nothing happens.
func TestCodeStudioDAPRefusalOfAnotherProcess(t *testing.T) {
	_, a, root, rootConn, _, _ := dapTestTree(t)
	for _, seq := range []int{10, 77} {
		answer := fmt.Sprintf(`{"seq":8,"type":"response","request_seq":%d,"command":"startDebugging","success":false}`, seq)
		root.send(t, answer)
		rootConn.requireNext(t, answer)
	}
	a.requireNoConnection(t)
}

func TestCodeStudioWithinReturns(t *testing.T) {
	stuck, late := make(chan struct{}), make(chan int, 1)
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancel()
	started := time.Now()
	value, err := codeStudioWithin(ctx, func(context.Context) (int, error) { <-stuck; return 7, nil }, func(v int) { late <- v })
	if took := time.Since(started); value != 0 || err == nil || took > 10*time.Second {
		t.Fatalf("%d, %v after %s", value, err, took)
	}
	close(stuck)
	if v := <-late; v != 7 {
		t.Errorf("late value = %d", v)
	}
}
