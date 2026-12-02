package tools

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"aurago/internal/unkernel"
)

type fakeBrowserLinuxCall struct {
	op      string
	args    string
	timeout time.Duration
}

type fakeBrowserLinux struct {
	status unkernel.PageStatus
	result json.RawMessage
	err    error
	calls  []fakeBrowserLinuxCall
}

func (f *fakeBrowserLinux) Status() unkernel.PageStatus { return f.status }

func (f *fakeBrowserLinux) DoForTarget(_ context.Context, _ unkernel.BridgeTarget, op string, args any, timeout time.Duration) (json.RawMessage, error) {
	raw, _ := json.Marshal(args)
	f.calls = append(f.calls, fakeBrowserLinuxCall{op, string(raw), timeout})
	return f.result, f.err
}

func publishFakeBrowserLinux(t *testing.T, f *fakeBrowserLinux) {
	t.Helper()
	SetBrowserLinuxBridge(f)
	t.Cleanup(func() { WithdrawBrowserLinuxBridge(f) })
}

func errorMessage(t *testing.T, out string) string {
	t.Helper()
	var env struct{ Status, Message string }
	if err := json.Unmarshal([]byte(out), &env); err != nil || env.Status != "error" {
		t.Fatalf("answer %q is not an error envelope: %v", out, err)
	}
	return env.Message
}

func TestBrowserLinuxAvailabilityFollowsPublication(t *testing.T) {
	SetBrowserLinuxBridge(nil)
	if BrowserLinuxAvailable() {
		t.Fatal("available without a bridge")
	}
	a, b := &fakeBrowserLinux{}, &fakeBrowserLinux{}
	SetBrowserLinuxBridge(a)
	if !BrowserLinuxAvailable() {
		t.Fatal("not available with a published bridge, although no page is open")
	}
	WithdrawBrowserLinuxBridge(b) // not the published one
	if !BrowserLinuxAvailable() {
		t.Fatal("withdrawing another bridge removed the published one")
	}
	WithdrawBrowserLinuxBridge(a)
	if BrowserLinuxAvailable() {
		t.Fatal("still available after the withdrawal")
	}
}

func TestBrowserLinuxRefusesAnOversizedPageAnswer(t *testing.T) {
	f := &fakeBrowserLinux{}
	publishFakeBrowserLinux(t, f)
	f.result = json.RawMessage(`{"status":"ok","stdout":"` + strings.Repeat("a", 8<<20) + `"}`)
	out, ok := ExecuteBrowserLinux(t.Context(), BrowserLinuxRequest{Operation: "exec", Command: "true"})
	if ok || errorMessage(t, out) != browserLinuxTooLarge {
		t.Fatalf("oversized answer: ok=%v out=%.120s", ok, out)
	}
	f.result = json.RawMessage(`{"status":"ok","stdout":"fine"}`)
	if _, ok := ExecuteBrowserLinux(t.Context(), BrowserLinuxRequest{Operation: "exec", Command: "true"}); !ok {
		t.Fatal("a small answer was refused")
	}
}

func TestBrowserLinuxValidation(t *testing.T) {
	f := &fakeBrowserLinux{}
	publishFakeBrowserLinux(t, f)
	for _, tc := range []struct {
		name string
		req  BrowserLinuxRequest
		want string
	}{
		{"unknown operation", BrowserLinuxRequest{Operation: "reboot"}, "operation must be one of status, exec, read_file, write_file."},
		{"no operation", BrowserLinuxRequest{}, "operation must be one of status, exec, read_file, write_file."},
		{"exec without command", BrowserLinuxRequest{Operation: "exec", Command: "  "}, "command is required for exec."},
		{"exec command too long", BrowserLinuxRequest{Operation: "exec", Command: strings.Repeat("a", 32<<10+1)}, "command is longer than 32 KiB."},
		{"exec NUL", BrowserLinuxRequest{Operation: "exec", Command: "echo \x00"}, "command must not contain NUL bytes."},
		{"exec cwd too long", BrowserLinuxRequest{Operation: "exec", Command: "ls", Cwd: strings.Repeat("a", 4097)}, "cwd is longer than 4096 bytes."},
		{"exec stdin too large", BrowserLinuxRequest{Operation: "exec", Command: "cat", Stdin: strings.Repeat("a", 1<<20+1)}, "stdin is larger than 1 MiB."},
		{"exec negative timeout", BrowserLinuxRequest{Operation: "exec", Command: "ls", TimeoutSeconds: -1}, "timeout_seconds must be 1 to 600."},
		{"read without path", BrowserLinuxRequest{Operation: "read_file"}, "path is required for read_file."},
		{"read path NUL", BrowserLinuxRequest{Operation: "read_file", Path: "/a\x00b"}, "path must not contain NUL bytes."},
		{"write without path", BrowserLinuxRequest{Operation: "write_file", Content: "x"}, "path is required for write_file."},
		{"write without content", BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/a"}, "write_file needs exactly one of content or content_base64."},
		{"write both contents", BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/a", Content: "x", ContentBase64: "eA=="}, "write_file needs exactly one of content or content_base64."},
		{"write bad base64", BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/a", ContentBase64: "***"}, "content_base64 is not valid base64."},
		{"write too large", BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/a", Content: strings.Repeat("a", 5<<20+1)}, "The request or its answer is larger than the browser Linux allows (5 MiB per file)."},
		{"write base64 too large", BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/a", ContentBase64: base64.StdEncoding.EncodeToString([]byte(strings.Repeat("a", 5<<20+1)))}, "The request or its answer is larger than the browser Linux allows (5 MiB per file)."},
	} {
		out, ok := ExecuteBrowserLinux(context.Background(), tc.req)
		if ok || errorMessage(t, out) != tc.want {
			t.Errorf("%s: ok=%v %s, want the sentence %q", tc.name, ok, out, tc.want)
		}
	}
	if len(f.calls) != 0 {
		t.Fatalf("invalid requests reached the page: %+v", f.calls)
	}
}

func TestBrowserLinuxErrorSentences(t *testing.T) {
	notOpen := "The browser Linux is not open. Ask the user to open the app \"Linux (unkernel)\" in the AuraGo desktop."
	long := strings.Repeat("ä", 400) // 800 bytes
	for _, tc := range []struct {
		name string
		err  error
		want string
	}{
		{"no page", unkernel.ErrNoPage, notOpen},
		{"wrapped no page", fmt.Errorf("x: %w", unkernel.ErrNoPage), notOpen},
		{"agent off", unkernel.ErrAgentOff, "The switch \"Agent may control\" is off in the browser Linux. Ask the user to turn it on in the AuraGo applet of the Linux's top bar."},
		{"not running", unkernel.ErrNotRunning, "The Linux in the browser is not running (it is stopped or still starting). Ask the user to start it."},
		{"busy", unkernel.ErrBusy, "The browser Linux is already running 4 agent requests. Wait for them to finish."},
		{"replaced", unkernel.ErrPageReplaced, browserLinuxReplaced},
		{"uncertain mutation", errors.Join(unkernel.ErrOutcomeUnknown, unkernel.ErrPageReplaced), "The browser Linux may have executed the action. Check the original guest before trying again."},
		{"gone", unkernel.ErrPageGone, "The browser Linux page closed during the request."},
		{"timeout", unkernel.ErrTimeout, "The browser Linux did not answer in time; the request was cancelled."},
		{"too large", unkernel.ErrTooLarge, "The request or its answer is larger than the browser Linux allows (5 MiB per file)."},
		{"cancelled", context.Canceled, "The request was cancelled before the browser Linux answered."},
		{"page error", &unkernel.PageError{Code: "failed", Message: "cat: /x: No such file or directory"}, "The browser Linux could not do it: cat: /x: No such file or directory"},
		{"page error without message", &unkernel.PageError{Code: "bad_request"}, "The browser Linux could not do it: bad_request"},
		{"page error cut at 500 bytes", &unkernel.PageError{Code: "failed", Message: long}, "The browser Linux could not do it: " + strings.Repeat("ä", 250)},
		{"other error", errors.New("boom"), "The browser Linux could not do it: boom"},
	} {
		f := &fakeBrowserLinux{err: tc.err}
		publishFakeBrowserLinux(t, f)
		out, ok := ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "read_file", Path: "/etc/hostname"})
		if ok || errorMessage(t, out) != tc.want {
			t.Errorf("%s: ok=%v %s, want %q", tc.name, ok, out, tc.want)
		}
	}
	SetBrowserLinuxBridge(nil)
	if out, ok := ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "exec", Command: "ls"}); ok || errorMessage(t, out) != notOpen {
		t.Errorf("without a bridge: ok=%v %s", ok, out)
	}
}

func TestBrowserLinuxStatusNeedsNoRoundTrip(t *testing.T) {
	f := &fakeBrowserLinux{status: unkernel.PageStatus{Open: true, Mode: "tab", Distro: "alpine", AgentAllowed: true, Network: true, Running: false}}
	publishFakeBrowserLinux(t, f)
	out, ok := ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "status"})
	want := `{"status":"ok","page_open":true,"mode":"tab","distro":"alpine","agent_allowed":true,"network":true,"running":false}`
	if !ok || out != want || len(f.calls) != 0 {
		t.Fatalf("status = %v %s (calls %d), want %s", ok, out, len(f.calls), want)
	}
	f.status = unkernel.PageStatus{}
	out, _ = ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "status"})
	if !strings.HasPrefix(out, `{"status":"ok","page_open":false,`) {
		t.Fatalf("status without a page = %s", out)
	}
}

func TestBrowserLinuxExecPassesTheResultThrough(t *testing.T) {
	f := &fakeBrowserLinux{result: json.RawMessage(`{"stdout":"hi <b>\n","stderr":"","exit_code":0,"signal":null,"timed_out":false,"stdout_omitted":0,"stderr_omitted":3,"duration_ms":12,"extra":"dropped"}`)}
	publishFakeBrowserLinux(t, f)
	out, ok := ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "exec", Command: "echo hi", Cwd: "/tmp", Stdin: "in", AsRoot: true})
	want := `{"status":"ok","exit_code":0,"signal":null,"timed_out":false,"duration_ms":12,"stdout_omitted":0,"stderr_omitted":3,"stderr":"","stdout":"hi <b>\n"}`
	if !ok || out != want {
		t.Fatalf("exec = %v %s\nwant %s", ok, out, want)
	}
	call := f.calls[0]
	if call.op != "exec" || call.timeout != 60*time.Second || call.args != `{"command":"echo hi","cwd":"/tmp","stdin":"in","as_root":true,"timeout_ms":60000}` {
		t.Fatalf("call = %+v", call)
	}
	ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "exec", Command: "sleep 9000", TimeoutSeconds: 9000})
	if call := f.calls[1]; call.timeout != 600*time.Second || !strings.HasSuffix(call.args, `"timeout_ms":600000}`) {
		t.Fatalf("clamped call = %+v", call)
	}
	f.result = json.RawMessage(`{"exit_code":null,"signal":9,"timed_out":true,"stdout":"","stderr":"","duration_ms":5000}`)
	out, _ = ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "exec", Command: "sleep 9", TimeoutSeconds: 5})
	if !strings.HasPrefix(out, `{"status":"ok","exit_code":null,"signal":9,"timed_out":true,`) {
		t.Fatalf("timed out exec = %s", out)
	}
}

func TestBrowserLinuxFilesGoThroughBase64(t *testing.T) {
	f := &fakeBrowserLinux{result: json.RawMessage(`{"path":"/tmp/a.txt","bytes":6}`)}
	publishFakeBrowserLinux(t, f)
	out, ok := ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/a.txt", Content: "héllo\n", AsRoot: true})
	if !ok || out != `{"status":"ok","path":"/tmp/a.txt","bytes":6}` {
		t.Fatalf("write_file = %v %s", ok, out)
	}
	wantB64 := base64.StdEncoding.EncodeToString([]byte("héllo\n"))
	if call := f.calls[0]; call.op != "write_file" || call.timeout != 30*time.Second || call.args != `{"path":"/tmp/a.txt","content_base64":"`+wantB64+`","as_root":true}` {
		t.Fatalf("write_file call = %+v", call)
	}
	ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "write_file", Path: "/tmp/b", ContentBase64: "AAEC"})
	if call := f.calls[1]; call.args != `{"path":"/tmp/b","content_base64":"AAEC","as_root":false}` {
		t.Fatalf("binary write_file call = %+v", call)
	}

	f.result = json.RawMessage(`{"path":"/etc/hostname","size":6,"content":"alpine"}`)
	out, ok = ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "read_file", Path: "/etc/hostname"})
	if !ok || out != `{"status":"ok","path":"/etc/hostname","size":6,"content":"alpine"}` {
		t.Fatalf("read_file = %v %s", ok, out)
	}
	if call := f.calls[2]; call.op != "read_file" || call.args != `{"path":"/etc/hostname","as_root":false}` || call.timeout != 30*time.Second {
		t.Fatalf("read_file call = %+v", call)
	}
	f.result = json.RawMessage(`{"path":"/bin/ls","size":3,"content_base64":"AAEC"}`)
	if out, _ = ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "read_file", Path: "/bin/ls"}); out != `{"status":"ok","path":"/bin/ls","size":3,"content_base64":"AAEC"}` {
		t.Fatalf("binary read_file = %s", out)
	}
	f.result = json.RawMessage(`"not an object"`)
	if out, ok = ExecuteBrowserLinux(context.Background(), BrowserLinuxRequest{Operation: "read_file", Path: "/x"}); ok || errorMessage(t, out) != "The browser Linux sent an answer the tool could not read." {
		t.Fatalf("garbled answer = %v %s", ok, out)
	}
}
