package ui

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/tools"
	"aurago/internal/unkernel"
)

// smokeBrowserLinux runs one browser_linux request the way the agent does and decodes the JSON answer.
func smokeBrowserLinux(t *testing.T, req tools.BrowserLinuxRequest) (map[string]any, string, bool) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	out, ok := tools.ExecuteBrowserLinux(ctx, req)
	var answer map[string]any
	if err := json.Unmarshal([]byte(out), &answer); err != nil {
		t.Fatalf("browser_linux %s answered %q (not JSON: %v)", req.Operation, out, err)
	}
	return answer, out, ok
}

// TestDesktopUnkernelAgentBridgeBrowser boots Alpine in the Desktop window with the agent bridge connected to a real
// hub and drives the guest the way the agent's tool browser_linux does.
//   - exec and its output, the user the guest runs as;
//   - the agent window gets an entry for every request;
//   - write_file and read_file round trip;
//   - a timeout kills the whole process group (no `sleep` is left behind);
//   - with the page's switch "Agent may control" off the tool answers with the switch-off sentence.
//
// Needs Chrome with JSPI (137 or newer) and AURAGO_RUN_BROWSER_SMOKE=1.
func TestDesktopUnkernelAgentBridgeBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	if _, err := os.Stat(filepath.Join("unkernel", "index.html")); err != nil {
		t.Skipf("the vendored unkernel page is missing (node scripts/unkernel/vendor.mjs): %v", err)
	}
	hub := unkernel.NewHub(slog.New(slog.NewTextHandler(io.Discard, nil)))
	tools.SetBrowserLinuxBridge(hub)
	t.Cleanup(func() { tools.WithdrawBrowserLinuxBridge(hub) })

	page := desktopAuditBrowserWith(t, map[string]http.Handler{
		unkernel.Prefix: unkernel.NewHandler(unkernel.Options{Files: os.DirFS("unkernel")}),
		"/api/unkernel/status": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"network":false,"reason":"off","agent":true,"agent_reason":"","lang":"en"}`)
		}),
		"/api/unkernel/bridge": unkernel.NewBridgeHandler(hub, unkernel.BridgeOptions{
			Allowed:     func(*http.Request) error { return nil },
			Principal:   func(*http.Request) string { return "smoke" },
			CheckOrigin: desktop.SameHostWebSocketOrigin,
		}),
	}, nil).CancelTimeout().Timeout(8 * time.Minute)

	// The page reads its saved settings from this origin's localStorage: boot Alpine (small) instead of Debian.
	page.MustEval(`()=>{localStorage.setItem('kw.settings',JSON.stringify({distro:'alpine'}));auditTest.openApp('unkernel')}`)
	page.MustWait(`()=>!!document.querySelector('.uk-frame')`)
	page.MustWait(`()=>{const w=document.querySelector('.uk-frame')?.contentWindow;const s=w&&w.KW&&typeof w.KW.screenText==='function'?w.KW.screenText():'';return /⇒\s*$/m.test(s)&&w.document.getElementById('app')?.dataset.state==='running'}`)

	// The bridge connects once the Linux runs: wait until the hub knows an open, running page.
	var status unkernel.PageStatus
	for deadline := time.Now().Add(60 * time.Second); ; time.Sleep(250 * time.Millisecond) {
		if status = hub.Status(); status.Open && status.Running && status.AgentAllowed {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("the page did not report an open, running Linux with the agent allowed: %+v", status)
		}
	}
	if status.Mode != "window" || status.Distro != "alpine" || status.Network {
		t.Fatalf("page status = %+v, want the window mode, alpine, no network", status)
	}
	if got, _, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "status"}); !ok || got["page_open"] != true || got["running"] != true {
		t.Fatalf("status = %v ok=%v", got, ok)
	}

	// (a) exec: output, exit code and the user (uid 1000 is the guest's ordinary user, as on every distro image).
	started := time.Now()
	got, raw, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "exec", Command: "echo hi; id -u"})
	if !ok || got["exit_code"] != float64(0) || got["stdout"] != "hi\n1000\n" || got["timed_out"] != false {
		t.Fatalf("exec = %s", raw)
	}
	t.Logf("exec answered in %s: %s", time.Since(started).Round(time.Millisecond), strings.ReplaceAll(raw, "\n", `\n`))

	// (b) the agent window shows the request (it opened itself, without taking the focus).
	frame := `document.querySelector('.uk-frame').contentWindow`
	page.MustWait(`()=>{const w=` + frame + `;return !!w.KW.aurago&&w.KW.aurago.state().entries>=1&&!!w.document.getElementById('win-aurago-agent')}`)
	if got := page.MustEval(`()=>{const w=` + frame + `;const s=w.KW.aurago.state();const li=w.document.querySelector('#win-aurago-agent li[data-state]');return [s.connection,s.agent,s.running,li?li.dataset.state:'none',li?li.textContent.includes('echo hi'):false].join('|')}`).Str(); got != "active|true|true|ok|true" {
		t.Fatalf("agent window (connection|agent|running|first entry state|shows the command) = %s", got)
	}

	// (c) write_file, then read_file.
	const note = "AuraGo agent smoke: umlauts äöü, a tab\t and a newline\n"
	if got, raw, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/aurago-smoke.txt", Content: note}); !ok || got["bytes"] != float64(len(note)) {
		t.Fatalf("write_file = %s", raw)
	}
	if got, raw, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "read_file", Path: "/tmp/aurago-smoke.txt"}); !ok || got["content"] != note || got["size"] != float64(len(note)) {
		t.Fatalf("read_file = %s", raw)
	}
	// Deliver a short input to the guest shell after the staging file is opened.
	page.MustEval(`()=>{const vm=` + frame + `.KW.vm; const exec=vm.exec;
		vm.exec=function(file,args,opts){if(args?.[3]==='/tmp/aurago-smoke.txt'&&opts?.input){
			vm.exec=exec;opts={...opts,input:opts.input.slice(0,-1)};
		}return exec.call(this,file,args,opts);};
	}`)
	if _, raw, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/aurago-smoke.txt", Content: "replacement"}); ok || !strings.Contains(raw, "did not receive all the bytes") {
		t.Fatalf("short write = %.250s", raw)
	}
	if got, raw, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "read_file", Path: "/tmp/aurago-smoke.txt"}); !ok || got["content"] != note {
		t.Fatalf("original file after the failed write = %.250s", raw)
	}
	const link = "/tmp/aurago-smoke.link"
	if got, raw, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "exec", Command: "chmod 0640 /tmp/aurago-smoke.txt && ln -s /tmp/aurago-smoke.txt " + link}); !ok || got["exit_code"] != float64(0) {
		t.Fatalf("prepare a symlink = %.250s", raw)
	}
	if _, raw, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "write_file", Path: link, Content: "updated through link"}); !ok {
		t.Fatalf("write through a symlink = %.250s", raw)
	}
	if got, raw, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "exec", Command: "test -L " + link + " && test \"$(stat -c %a /tmp/aurago-smoke.txt)\" = 640 && cat /tmp/aurago-smoke.txt"}); !ok || got["exit_code"] != float64(0) || got["stdout"] != "updated through link" {
		t.Fatalf("replacement through the symlink kept the link and file mode: %.250s", raw)
	}
	const fileLimit = 5 << 20
	escaped := strings.Repeat("\\", fileLimit)
	if got, raw, ok := smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/aurago-escaped.txt", Content: escaped}); !ok || got["bytes"] != float64(fileLimit) {
		t.Fatalf("write the limit file = %.250s", raw)
	}
	got, raw, ok = smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "read_file", Path: "/tmp/aurago-escaped.txt"})
	encoded, _ := got["content_base64"].(string)
	if !ok || got["size"] != float64(fileLimit) || encoded != base64.StdEncoding.EncodeToString([]byte(escaped)) {
		t.Fatalf("read the limit file = %.250s (encoded length %d)", raw, len(encoded))
	}

	// (d) a timeout ends the whole pipeline: nothing of `sleep 300 | cat` stays behind. First prove that the probe
	// sees a process that does survive (a normal end kills nothing), then remove it.
	probe := tools.BrowserLinuxRequest{Operation: "exec", Command: "ps | grep -c '[s]leep 30'; true"}
	if _, raw, ok = smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "exec", Command: "(sleep 301 &)"}); !ok {
		t.Fatalf("starting the background sleep = %s", raw)
	}
	if got, raw, _ = smokeBrowserLinux(t, probe); strings.TrimSpace(got["stdout"].(string)) != "1" {
		t.Fatalf("the probe does not see a surviving background sleep: %s", raw)
	}
	if _, raw, ok = smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "exec", Command: "ps | awk '/[s]leep 301/{print $1}' | xargs kill"}); !ok {
		t.Fatalf("removing the background sleep = %s", raw)
	}
	started = time.Now()
	got, raw, _ = smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "exec", Command: "sleep 300 | cat", TimeoutSeconds: 2})
	if got["timed_out"] != true {
		t.Fatalf("exec with a 2 s timeout = %s", raw)
	}
	t.Logf("timed-out exec answered in %s: %s", time.Since(started).Round(time.Millisecond), strings.ReplaceAll(raw, "\n", `\n`))
	var left string
	for i := 0; i < 20; i++ {
		got, raw, _ = smokeBrowserLinux(t, probe)
		if left, _ = got["stdout"].(string); strings.TrimSpace(left) == "0" {
			break
		}
		time.Sleep(500 * time.Millisecond)
	}
	if strings.TrimSpace(left) != "0" {
		t.Fatalf("processes of 'sleep 300' left after the timeout: %q (%s)", left, raw)
	}

	// (e) the switch "Agent may control" off: the tool says so and nothing runs; on again, it works.
	page.MustEval(`()=>` + frame + `.KW.aurago.setAgentAllowed(false)`)
	for deadline := time.Now().Add(10 * time.Second); hub.Status().AgentAllowed; time.Sleep(100 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("the hub never saw the switch go off")
		}
	}
	got, raw, ok = smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "exec", Command: "echo must-not-run"})
	if ok || !strings.Contains(raw, `The switch \"Agent may control\" is off`) {
		t.Fatalf("exec with the switch off = %s (ok=%v)", raw, ok)
	}
	page.MustEval(`()=>` + frame + `.KW.aurago.setAgentAllowed(true)`)
	for deadline := time.Now().Add(10 * time.Second); !hub.Status().AgentAllowed; time.Sleep(100 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("the hub never saw the switch come back on")
		}
	}
	if got, raw, ok = smokeBrowserLinux(t, tools.BrowserLinuxRequest{Operation: "exec", Command: "echo back"}); !ok || got["stdout"] != "back\n" {
		t.Fatalf("exec with the switch on again = %s", raw)
	}

	if fatal := page.MustEval(`()=>` + frame + `.KW.errors.filter(e=>e.fatal).length`).Int(); fatal != 0 {
		t.Fatalf("fatal page errors: %d", fatal)
	}
	page.MustEval(`()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='unkernel');return auditTest.closeWindow(w.id)}`)
	page.MustWait(`()=>!document.querySelector('.uk-frame')`)
	for deadline := time.Now().Add(15 * time.Second); hub.Status().Open; time.Sleep(100 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("the hub still reports an open page after the window closed")
		}
	}
	if got := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); got != "[]" {
		t.Fatalf("desktop errors: %s", got)
	}
}
