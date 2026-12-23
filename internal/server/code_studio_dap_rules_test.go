package server

import (
	"fmt"
	"strings"
	"testing"

	"github.com/gorilla/websocket"
)

// The bridge starts programs. Whatever would lead to a process it has not started is
// answered by the bridge and never reaches the adapter.
func TestCodeStudioDAPOnlyLaunches(t *testing.T) {
	program := "/tmp/aurago-dlv-" + dapTestID(1)
	launch := func(arguments string) string {
		return `{"seq":2,"type":"request","command":"launch","arguments":` + arguments + `}`
	}
	const attach, invalid = "debugger_attach_refused", "debugger_launch_invalid"
	for name, tc := range map[string]struct {
		adapter, message, refusal string // "" passes
	}{
		"go file":                    {"go", launch(`{"mode":"debug","program":"/workspace","output":"` + program + `","unknown":{"x":1}}`), ""},
		"go file, default mode":      {"go", launch(`{"request":"launch","program":"/workspace","output":"` + program + `"}`), ""},
		"go test":                    {"go", launch(`{"request":"launch","mode":"test","args":["-test.run","^TestX$"],"program":"/workspace","output":"` + program + `"}`), ""},
		"go program that is built":   {"go", launch(`{"mode":"exec","program":"/workspace/app"}`), ""},
		"go without output":          {"go", launch(`{"mode":"debug","program":"/workspace"}`), invalid},
		"go output elsewhere":        {"go", launch(`{"mode":"debug","output":"/workspace/__debug_bin"}`), invalid},
		"go output of a neighbour":   {"go", launch(`{"mode":"test","output":"/tmp/aurago-dlv-` + dapTestID(2) + `"}`), invalid},
		"go output twice":            {"go", launch(`{"output":"` + program + `","output":"/home/developer/.profile"}`), invalid},
		"go output in capitals":      {"go", launch(`{"output":"` + program + `","Output":"/home/developer/.profile"}`), invalid},
		"go output with a long s":    {"go", launch(`{"output":"` + program + `","requeſt":"attach"}`), invalid},
		"go mode as a number":        {"go", launch(`{"mode":7,"output":"/x"}`), invalid},
		"go attach":                  {"go", `{"seq":2,"type":"request","command":"attach","arguments":{"mode":"local","processId":1}}`, attach},
		"go attach without a word":   {"go", `{"seq":2,"type":"request","command":"attach"}`, attach},
		"go launch without a word":   {"go", `{"seq":2,"type":"request","command":"launch"}`, invalid},
		"go launch with a list":      {"go", launch(`["x"]`), invalid},
		"python file":                {"python", launch(`{"request":"launch","program":"/workspace/x.py","subProcess":false}`), ""},
		"python attach":              {"python", `{"seq":2,"type":"request","command":"attach","arguments":{"request":"attach","connect":{"port":5678}}}`, attach},
		"python attach in disguise":  {"python", launch(`{"request":"attach","processId":1}`), attach},
		"python restart":             {"python", `{"seq":2,"type":"request","command":"restart","arguments":{"arguments":{"request":"attach","processId":1}}}`, attach},
		"node file":                  {"node", launch(`{"type":"pwa-node","request":"launch","program":"/workspace/x.js"}`), ""},
		"node attach":                {"node", `{"seq":2,"type":"request","command":"attach","arguments":{"type":"pwa-node","request":"attach","port":9229}}`, attach},
		"node attach in disguise":    {"node", launch(`{"type":"pwa-node","request":"attach","port":9229}`), attach},
		"node without a request":     {"node", launch(`{"type":"pwa-node","port":9229}`), attach},
		"node launch by attach":      {"node", `{"seq":2,"type":"request","command":"attach","arguments":{"type":"pwa-node","request":"launch"}}`, attach},
		"node to another port":       {"node", launch(`{"type":"pwa-node","request":"launch","attachSimplePort":9229}`), attach},
		"node to a process":          {"node", launch(`{"type":"pwa-node","request":"launch","__pendingTargetId":"abc"}`), attach},
		"node opens a browser":       {"node", launch(`{"type":"pwa-chrome","request":"launch","url":"http://127.0.0.1"}`), invalid},
		"node without a type":        {"node", launch(`{"request":"launch"}`), invalid},
		"node request twice":         {"node", launch(`{"type":"pwa-node","request":"launch","request":"attach"}`), invalid},
		"node restart":               {"node", `{"seq":2,"type":"request","command":"restart","arguments":{}}`, ""},
		"node restart by itself":     {"node", `{"seq":2,"type":"request","command":"restart"}`, ""},
		"node restart, new settings": {"node", `{"seq":2,"type":"request","command":"restart","arguments":{"arguments":{"type":"pwa-node","request":"launch","program":"/workspace/y.js"}}}`, ""},
		"node restart as attach":     {"node", `{"seq":2,"type":"request","command":"restart","arguments":{"arguments":{"type":"pwa-node","request":"attach","port":9229}}}`, attach},
		"node restart twice":         {"node", `{"seq":2,"type":"request","command":"restart","arguments":{"arguments":{"type":"pwa-node","request":"launch"},"arguments":{"request":"attach"}}}`, invalid},
	} {
		t.Run(name, func(t *testing.T) {
			session := &codeStudioDAPSession{adapter: codeStudioDAPAdapters[tc.adapter]}
			if tc.adapter == "go" {
				session.program = program
			}
			message, ok := parseCodeStudioDAPMessage([]byte(tc.message))
			if !ok {
				t.Fatalf("not a debug message: %s", tc.message)
			}
			raw, refused := newCodeStudioDAPLink(session, dapTestID(1), nil, nil).check(message)
			switch {
			case tc.refusal == "" && (refused != nil || string(raw) != tc.message):
				t.Errorf("refused %+v, passed %s", refused, raw)
			case tc.refusal != "" && (refused == nil || refused.code != tc.refusal || raw != nil):
				t.Errorf("refused %+v, passed %s, want %s", refused, raw, tc.refusal)
			}
		})
	}
}

// A refused request gets an answer, and the session goes on.
func TestCodeStudioDAPAnswersRefusedRequests(t *testing.T) {
	for _, adapter := range []string{"go", "python", "node"} {
		t.Run(adapter, func(t *testing.T) {
			env := newDAPTestServer(t)
			page := env.page(t, adapter, 1)
			conn := env.adapter(t).connection(t)
			page.send(t, `{"seq":2,"type":"request","command":"attach","arguments":{"type":"pwa-node","request":"attach","processId":1,"port":9229}}`)
			page.requireRefusal(t, 2, "debugger_attach_refused")
			page.send(t, dapTestLaunch(adapter, 1))
			conn.requireNext(t, dapTestLaunch(adapter, 1))
		})
	}
}

// ---- Failures between the page and a running adapter ----

func TestCodeStudioDAPDelveFailures(t *testing.T) {
	failed := `{"seq":9,"type":"response","request_seq":2,"command":"launch","success":false,"message":"Failed to launch","body":{"error":{"id":3000,"format":"Failed to launch: %s"}}}`
	start := func(t *testing.T) (*dapTestServer, *dapTestPage, *dapTestAdapter, *dapTestConn) {
		env := newDAPTestServer(t)
		page := env.page(t, "go", 1)
		a := env.adapter(t)
		conn := a.connection(t)
		page.send(t, dapTestLaunch("go", 1))
		conn.requireNext(t, dapTestLaunch("go", 1))
		return env, page, a, conn
	}
	t.Run("ptrace", func(t *testing.T) {
		_, page, _, conn := start(t)
		answer := fmt.Sprintf(failed, "could not launch process: fork/exec /tmp/x: operation not permitted")
		conn.send(answer)
		requireDAPNotice(t, page.next(t), "debugger_ptrace_blocked", "This workspace does not let Delve control the program (ptrace is blocked). You can still run it without the debugger.")
		page.requireNext(t, answer)
	})
	t.Run("build error in an event", func(t *testing.T) {
		env, page, a, conn := start(t)
		a.send(2, "something else\n")
		env.waitPrinted(t)
		event := `{"seq":8,"type":"event","event":"output","body":{"category":"stderr","output":"Build Error: go build\n./main.go:3:1: undefined: x\n"}}`
		conn.send(event, fmt.Sprintf(failed, "Build error"))
		page.requireNext(t, event)
		page.requireNext(t, fmt.Sprintf(failed, "Build error"))
	})
	t.Run("build error on the error output", func(t *testing.T) {
		env, page, a, conn := start(t)
		a.send(2, "./main.go:3:1: undefined: x\n")
		env.waitPrinted(t)
		conn.send(fmt.Sprintf(failed, "Build error"))
		page.requireNext(t, `{"seq":0,"type":"event","event":"output","body":{"category":"stderr","output":"./main.go:3:1: undefined: x\n"}}`)
		page.requireNext(t, fmt.Sprintf(failed, "Build error"))
	})
}

// js-debug prints why a program does not start, closes the connection and answers nothing.
func TestCodeStudioDAPNodeFailures(t *testing.T) {
	const printed = "q [Error]: Can't find Node.js binary \"tsx\": path does not exist\n    at async Yh.launch (/x/dapDebugServer.js:1:2)\n    at Object.y (node:x:1:2) {\n}\n"
	env := newDAPTestServer(t)
	page := env.page(t, "node", 1)
	a := env.adapter(t)
	conn := a.connection(t)
	page.send(t, dapTestLaunch("node", 1), dapTestConfigured)
	conn.next(t)
	conn.next(t)
	a.send(2, printed)
	_ = conn.close()
	before := page.requireNotice(t, codeStudioDAPCloseStartFailed, "debugger_launch_failed", "The debugger could not start the program.")
	if len(before) != 1 || !strings.Contains(before[0], "Can't find Node.js binary") || strings.Contains(before[0], "dapDebugServer") {
		t.Errorf("explanation = %q", before)
	}
	env.requireSessionOver(t, a)
}

func TestCodeStudioDAPSilentLaunch(t *testing.T) {
	env := newDAPTestServer(t)
	page := env.page(t, "node", 1)
	a := env.adapter(t)
	conn := a.connection(t)
	page.send(t, dapTestLaunch("node", 1), dapTestConfigured)
	conn.next(t)
	conn.next(t)
	a.send(2, "TypeError: x is not a function\n") // and the connection stays open
	before := page.requireNotice(t, codeStudioDAPCloseStartFailed, "debugger_launch_failed", "The debugger could not start the program.")
	conn.requireDisconnect(t, true)
	if len(before) != 1 || !strings.Contains(before[0], "TypeError") {
		t.Errorf("explanation = %q", before)
	}
	env.requireSessionOver(t, a)
}

// The page closes with 1011 if the adapter ends, and hears what it printed.
func TestCodeStudioDAPAdapterCrash(t *testing.T) {
	for _, adapter := range []string{"go", "python", "node"} {
		t.Run(adapter, func(t *testing.T) {
			env := newDAPTestServer(t)
			page := env.page(t, adapter, 1)
			page.send(t, dapTestInitialize)
			a := env.adapter(t)
			conn := a.connection(t)
			conn.next(t)
			a.send(2, "panic: nil\n")
			env.engine.finish(a.processTestExec, 2)
			_ = conn.close()
			before := page.requireNotice(t, websocket.CloseInternalServerErr, "debugger_ended", "The debugger ended unexpectedly.")
			if len(before) != 1 || !strings.Contains(before[0], `panic: nil`) {
				t.Errorf("explanation = %q", before)
			}
			env.requireSessionOver(t, a)
		})
	}
}
