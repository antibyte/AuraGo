//go:build linux

package server

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"testing"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/ssh"
)

// dapTestJSDebug returns the login variables with which a host finds a real js-debug.
func dapTestJSDebug(t *testing.T) []string {
	t.Helper()
	server := os.Getenv("AURAGO_JS_DEBUG")
	if server == "" {
		t.Skip("set AURAGO_JS_DEBUG to the dapDebugServer.js of js-debug to debug real Node programs; node must be in the PATH")
	}
	home := t.TempDir()
	if err := os.MkdirAll(filepath.Join(home, ".local/share/aurago"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Dir(filepath.Dir(server)), filepath.Join(home, ".local/share/aurago/js-debug")); err != nil {
		t.Fatal(err)
	}
	return []string{"HOME=" + home}
}

func requireNoDAPFolders(t *testing.T) {
	t.Helper()
	waitDAPTest(t, "the folders of the sockets", func() bool {
		left, _ := filepath.Glob("/tmp/aurago-dap-*")
		return len(left) == 0
	})
}

// TestCodeStudioDAPRealJSDebug debugs a tree of Node processes on an SSH host with a real
// js-debug: with forwarded sockets and, where the host forbids those, through the relay.
func TestCodeStudioDAPRealJSDebug(t *testing.T) {
	variables := dapTestJSDebug(t)
	folder := t.TempDir()
	const main = "/workspace/tree.js"
	// Lines 3 and 9 run once in each process.
	source := `const { spawn } = require('child_process');
function greet(depth) {
  const text = 'hello from ' + depth;
  console.log(text);
}
const depth = Number(process.argv[2] || 0);
greet(depth);
if (depth < 3) {
  const child = spawn(process.execPath, [__filename, String(depth + 1)], { stdio: ['ignore', 'pipe', 'inherit'] });
  child.stdout.on('data', (data) => process.stdout.write(data));
  child.on('close', (code) => console.log('exit of ' + (depth + 1) + ': ' + code));
} else {
  console.log('temporary folder ' + require('os').tmpdir());
  console.log('long line ' + 'x'.repeat(300000) + ' complete');
}
`
	if err := os.WriteFile(filepath.Join(folder, "tree.js"), []byte(source), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, way := range []string{"forwarded socket", "relay"} {
		t.Run(way, func(t *testing.T) {
			env, f, _ := newDAPTestHost(t, folder, append(variables, "TMPDIR=/var/tmp")...)
			if way == "relay" {
				f.socket = func(string) (net.Conn, ssh.RejectionReason) { return nil, ssh.ConnectionFailed }
			}
			dial := func(adapter string, id int, more ...string) (*websocket.Conn, error) {
				conn, _, err := env.dial(adapter, id, append(more, "via=ssh")...)
				return conn, err
			}
			program := dapTestProgram{adapter: "node", id: 1, cwd: "/workspace", file: main, breakpoints: []int{3}, launch: map[string]any{
				"type": "pwa-node", "request": "launch", "name": "tree", "program": main, "cwd": "/workspace", "args": []string{}, "console": "internalConsole",
				"outputCapture": "std", "sourceMaps": true, "skipFiles": []string{"<node_internals>/**"}, "__workspaceFolder": "/workspace"}}

			check := func(t *testing.T, report *dapTestReport, stops int) {
				t.Helper()
				text := report.text()
				if len(report.stops) != stops || report.started != 4 {
					t.Errorf("want %d stops in 4 processes, not %d in %d", stops, len(report.stops), report.started)
				}
				for _, stop := range report.stops {
					if !strings.HasSuffix(stop.Name, "greet") || stop.File != main || stop.Line != 3 {
						t.Errorf("stopped at %+v", stop)
					}
				}
				for _, want := range []string{"hello from 0", "hello from 1", "hello from 2", "hello from 3", "exit of 3: 0", "exit of 2: 0", "exit of 1: 0",
					"temporary folder /var/tmp\n", " complete"} {
					if !strings.Contains(text, want) {
						t.Errorf("%.60q is missing: %.2000s", want, text)
					}
				}
				if count := strings.Count(text, "x"); count < 300000 { // stderr can come in between
					t.Errorf("%d of 300000 characters of the long line arrived", count)
				}
				if strings.Contains(text, "ws://") || strings.Contains(text, "nodejs.org") {
					t.Errorf("the page got the address of an inspector: %.2000s", text)
				}
				if report.closed == nil || report.closed.Code != websocket.CloseNormalClosure {
					t.Errorf("end: %v", report.closed)
				}
				env.requireSessionOver(t, nil)
				requireNoDAPProcesses(t)
				requireNoDAPFolders(t)
			}
			t.Run("every process", func(t *testing.T) { check(t, program.debug(t, dial), 4) })
			t.Run("a refused process runs on", func(t *testing.T) {
				// js-debug would hold it forever. Its child asks through the process above it.
				program := program
				program.id = 20
				program.refuse = func(n int) bool { return n == 3 }
				check(t, program.debug(t, dial), 3)
			})
			t.Run("a program that does not start", func(t *testing.T) {
				program := program
				program.id = 40
				program.launch = map[string]any{"type": "pwa-node", "request": "launch", "program": main, "cwd": "/workspace", "runtimeExecutable": "tsx-is-not-here", "__workspaceFolder": "/workspace"}
				report := program.debug(t, dial)
				if report.closed == nil || report.closed.Code != codeStudioDAPCloseStartFailed || !slices.Contains(report.codes, "debugger_launch_failed") ||
					!strings.Contains(report.text(), "tsx-is-not-here") || strings.Contains(report.text(), "    at ") {
					t.Errorf("report: %s", report)
				}
				env.requireSessionOver(t, nil)
				requireNoDAPProcesses(t)
				requireNoDAPFolders(t)
			})
		})
	}
}

// An AuraGo that stops without a word can no longer end what it has started on a host.
func TestCodeStudioDAPRealJSDebugWithoutAuraGo(t *testing.T) {
	variables := dapTestJSDebug(t)
	folder := t.TempDir()
	if err := os.WriteFile(filepath.Join(folder, "serve.js"), []byte("require('fs').writeFileSync('pid', String(process.pid)); setInterval(() => {}, 1000);\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	argv := codeStudioDAPAdapters["node"].argv(folder, "", true)
	c := exec.Command(argv[0], argv[1:]...)
	c.Dir, c.Env, c.SysProcAttr = folder, append(os.Environ(), variables...), &syscall.SysProcAttr{Setsid: true}
	stdin, _ := c.StdinPipe()
	stdout, _ := c.StdoutPipe()
	if err := c.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = syscall.Kill(-c.Process.Pid, syscall.SIGKILL) })
	private, output := "", bufio.NewReader(stdout)
	if _, err := awaitCodeStudioDAPReady(output); err != nil {
		t.Fatal(err)
	}
	if _, err := awaitCodeStudioDAPAddress(output, func(folder string) { private = folder }); err != nil {
		t.Fatal(err)
	}
	connect := func(command, arguments string) (net.Conn, *bufio.Reader) {
		conn, err := net.Dial("unix", codeStudioDAPSocketIn(private))
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = conn.Close() })
		for i, request := range []string{`"initialize","arguments":{"adapterID":"pwa-node","pathFormat":"path","supportsStartDebuggingRequest":true}`,
			fmt.Sprintf(`"%s","arguments":%s`, command, arguments), `"configurationDone"`} {
			if err := writeCodeStudioLSPMessage(conn, fmt.Appendf(nil, `{"seq":%d,"type":"request","command":%s}`, i+1, request)); err != nil {
				t.Fatal(err)
			}
		}
		return conn, bufio.NewReader(conn)
	}
	root, messages := connect("launch", `{"type":"pwa-node","request":"launch","program":"serve.js","cwd":`+strconv.Quote(folder)+`}`)
	for asked := false; !asked; {
		raw, err := readCodeStudioLSPMessage(messages)
		if err != nil {
			t.Fatal(err)
		}
		var m dapTestMessage
		_ = json.Unmarshal(raw, &m)
		if asked = m.Command == "startDebugging"; asked {
			var process struct {
				Request       string
				Configuration json.RawMessage
			}
			_ = json.Unmarshal(m.Arguments, &process)
			_, more := connect(process.Request, string(process.Configuration))
			go func() { _, _ = io.Copy(io.Discard, more) }()
			_ = writeCodeStudioLSPMessage(root, fmt.Appendf(nil, `{"seq":9,"type":"response","request_seq":%d,"command":"startDebugging","success":true}`, m.Seq))
		}
	}
	go func() { _, _ = io.Copy(io.Discard, messages) }()
	pid := ""
	waitDAPTest(t, "the program", func() bool {
		data, _ := os.ReadFile(filepath.Join(folder, "pid"))
		pid = string(data)
		return pid != ""
	})
	if _, err := os.Stat(private); err != nil || !scriptTestAlive(pid) {
		t.Fatalf("the session is not there: %v", err)
	}
	_ = stdin.Close()
	go func() { _ = c.Wait() }()
	waitDAPTest(t, "the end of the program", func() bool { return !scriptTestAlive(pid) })
	requireNoDAPFolders(t)
}
