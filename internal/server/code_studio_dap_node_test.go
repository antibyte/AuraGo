package server

import (
	"bufio"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/gorilla/websocket"
)

// TestCodeStudioDAPRealJSDebug debugs a tree of Node processes with a real js-debug on this
// computer. It is opt-in: AURAGO_JS_DEBUG names its dapDebugServer.js, node must be in the
// PATH. Only the bridge between the page and js-debug is the real one; the tests on Linux and
// in the image check the start scripts.
func TestCodeStudioDAPRealJSDebug(t *testing.T) {
	server := os.Getenv("AURAGO_JS_DEBUG")
	if server == "" {
		t.Skip("set AURAGO_JS_DEBUG to the dapDebugServer.js of js-debug to check the bridge with it")
	}
	folder := t.TempDir()
	main := filepath.Join(folder, "tree.js")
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
  child.on('exit', (code) => console.log('exit of ' + (depth + 1) + ': ' + code));
}
`
	if err := os.WriteFile(main, []byte(source), 0o644); err != nil {
		t.Fatal(err)
	}
	env := newDAPTestServer(t)
	var adapters []*exec.Cmd
	env.announce = func(a *dapTestAdapter) {
		a.send(1, "aurago-dap ready /workspace\n")
		c := exec.Command("node", "-e", codeStudioDAPJSDebugStart, server, "0", "127.0.0.1")
		stdout, _ := c.StdoutPipe()
		stderr, _ := c.StderrPipe()
		if err := c.Start(); err != nil {
			t.Error(err)
			return
		}
		adapters = append(adapters, c)
		line, _ := bufio.NewReader(stdout).ReadString('\n')
		a.send(1, line)
		go func() { _, _ = io.Copy(dapTestStderr{a}, stderr) }()
	}
	t.Cleanup(func() {
		for _, c := range adapters {
			_ = c.Process.Kill()
			_ = c.Wait()
		}
	})
	dial := func(adapter string, id int, more ...string) (*websocket.Conn, error) {
		conn, _, err := env.dial(adapter, id, slices.DeleteFunc(more, func(q string) bool { return strings.HasPrefix(q, "cwd=") })...)
		return conn, err
	}
	program := dapTestProgram{adapter: "node", id: 1, file: main, breakpoints: []int{3}, launch: map[string]any{
		"type": "pwa-node", "request": "launch", "name": "tree", "program": main, "cwd": folder, "args": []string{}, "console": "internalConsole",
		"outputCapture": "std", "sourceMaps": true, "skipFiles": []string{"<node_internals>/**"}, "__workspaceFolder": folder}}
	everything := []string{"hello from 0", "hello from 1", "hello from 2", "hello from 3", "exit of 3: 0", "exit of 2: 0", "exit of 1: 0"}

	check := func(t *testing.T, report *dapTestReport, stops int) {
		t.Helper()
		if len(report.stops) != stops || report.started != 4 {
			t.Errorf("want %d stops in 4 processes: %s", stops, report)
		}
		for _, stop := range report.stops {
			if !strings.HasSuffix(stop.Name, "greet") || !strings.EqualFold(stop.File, main) || stop.Line != 3 {
				t.Errorf("stopped at %+v", stop)
			}
		}
		for _, line := range everything {
			if !strings.Contains(report.text(), line) {
				t.Errorf("%q is missing: %s", line, report)
			}
		}
		if report.closed == nil || report.closed.Code != websocket.CloseNormalClosure {
			t.Errorf("end: %s", report)
		}
		env.requireSessionOver(t, nil)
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
		program.launch = map[string]any{"type": "pwa-node", "request": "launch", "program": main, "cwd": folder, "runtimeExecutable": "tsx-is-not-here", "__workspaceFolder": folder}
		report := program.debug(t, dial)
		if report.closed == nil || report.closed.Code != codeStudioDAPCloseStartFailed || !slices.Contains(report.codes, "debugger_launch_failed") ||
			!strings.Contains(report.text(), "tsx-is-not-here") || strings.Contains(report.text(), "    at ") {
			t.Errorf("report: %s", report)
		}
		env.requireSessionOver(t, nil)
	})
}

type dapTestStderr struct{ a *dapTestAdapter }

func (w dapTestStderr) Write(p []byte) (int, error) {
	w.a.send(2, string(p))
	return len(p), nil
}
