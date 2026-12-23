package server

import (
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/dockerutil"
	"aurago/internal/tools"

	"github.com/gorilla/websocket"
)

// dapImagePort is where the servers in dapImageFiles listen.
const dapImagePort = 8123

// dapImageFiles are the projects of the test. The line with "stop here" gets a breakpoint.
var dapImageFiles = map[string]string{
	"/workspace/go-app/go.mod": "module example.com/app\n\ngo 1.22\n",
	"/workspace/go-app/cmd/tool/main.go": `package main

import (
	"fmt"
	"os"

	"example.com/app/calc"
)

func main() {
	fmt.Println("sum", calc.Add(2, 3), os.Args[1:], os.Getenv("DAP_TEST"))
}
`,
	"/workspace/go-app/calc/calc.go": `package calc

func Add(a, b int) int {
	total := a + b
	return total // stop here
}
`,
	"/workspace/go-app/calc/calc_test.go": `package calc

import "testing"

func TestAdd(t *testing.T) {
	if Add(2, 3) != 5 {
		t.Fatal("wrong")
	}
}

func TestOther(t *testing.T) { t.Fatal("this test was not asked for") }
`,
	"/workspace/go-app/broken/main.go": "package main\n\nfunc main() { nobodyKnowsThis() }\n",
	"/workspace/go-app/cmd/serve/main.go": `package main

import (
	"fmt"
	"net"
	"net/http"
	"os/exec"
)

func main() {
	listener, err := net.Listen("tcp", "127.0.0.1:8123")
	if err != nil {
		panic(err)
	}
	go http.Serve(listener, nil)
	if err := exec.Command("sleep", "300").Start(); err != nil {
		panic(err)
	}
	fmt.Println("serving") // stop here
	select {}
}
`,
	"/workspace/py-app/json.py": "raise SystemExit('the project was imported')\n",
	"/workspace/py-app/main.py": `import sys

def add(a, b):
    total = a + b
    return total  # stop here

print("sum", add(2, 3), sys.argv[1:], sys.prefix)
`,
	"/workspace/py-app/serve.py": `import http.server, subprocess, threading

server = http.server.ThreadingHTTPServer(("127.0.0.1", 8123), http.server.SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever, daemon=True).start()
subprocess.Popen(["sleep", "300"])
print("serving")  # stop here
threading.Event().wait()
`,
	"/workspace/ts-app/package.json": "{\"name\": \"ts-app\", \"private\": true}\n",
	"/workspace/ts-app/src/main.ts": `interface Sum { total: number }

function add(a: number, b: number): Sum {
  const total: number = a + b;
  return { total }; // stop here
}

console.log('sum', add(2, 3).total, process.argv.slice(2));
`,
	"/workspace/ts-app/serve.js": `const { spawn } = require('child_process');
const server = require('http').createServer((q, s) => s.end('hi'));
server.listen(8123, '127.0.0.1', () => {
  spawn('sleep', ['300']);
  console.log('serving'); // stop here
});
`,
	// A project with a tsx of its own; it says so and hands over to the one of the image.
	"/workspace/ts-app/node_modules/.bin/tsx": "#!/bin/sh\necho 'the tsx of the project'\nexec /usr/local/bin/tsx \"$@\"\n",
}

// dapImage is a container of a real Code Studio image with the debug bridge in front of it.
type dapImage struct {
	*Server
	name    string
	backend *codeStudioLocalBackend
	url     string
}

func newDAPImage(t *testing.T) *dapImage {
	t.Helper()
	image := strings.TrimSpace(os.Getenv("AURAGO_STUDIO_IMAGE"))
	if image == "" {
		t.Skip("set AURAGO_STUDIO_IMAGE to the tag of a Code Studio image to debug programs in a real container")
	}
	tools.ConfigureRuntimePermissions(tools.RuntimePermissions{DockerEnabled: true})
	t.Cleanup(tools.ClearRuntimePermissionsForTest)
	nonce, err := newContainerTerminalNonce()
	if err != nil {
		t.Fatal(err)
	}
	name := "aurago-dap-it-" + nonce[:12]
	// The same isolation as the managed Code Studio container.
	id := strings.TrimSpace(codeStudioLSPDockerCLI(t, nil, "run", "-d", "--name", name, "--network", "none", "--user", "developer",
		"--security-opt", "no-new-privileges:true", "--cap-drop", "ALL", "--cap-add", "CHOWN", "--cap-add", "FOWNER",
		"--memory", "4096m", "--pids-limit", "1024",
		"-e", "HOME=/home/developer", "-e", "USER=developer", "-e", "GOPATH=/home/developer/go", image, "sleep", "infinity"))
	t.Cleanup(func() { _ = exec.Command("docker", "rm", "-f", name).Run() })

	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	s.Logger = slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelDebug}))
	s.DesktopService.CodeContainer().SetDockerClient(&fakeServerCodeContainerDocker{
		containers:    []desktop.CodeDockerContainer{{ID: id, Names: []string{"/aurago-code-studio"}}},
		inspectByName: map[string]desktop.CodeDockerInspect{id: {ID: id, Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"}},
	})
	if _, err := s.DesktopService.CodeContainer().EnsureContainer(t.Context()); err != nil {
		t.Fatal(err)
	}
	docker := codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: dockerutil.NormalizeHost(os.Getenv("AURAGO_STUDIO_DOCKER_HOST"))}, logger: s.Logger}
	h := codeStudioHandlers{server: s, docker: dapTestDocker{docker}}
	aurago := httptest.NewServer(http.HandlerFunc(h.handleDAP))
	t.Cleanup(func() {
		s.shutdownCodeStudioDebuggers(codeStudioDAPCleanupWait)
		aurago.Close()
	})
	c := &dapImage{Server: s, name: name, url: aurago.URL, backend: &codeStudioLocalBackend{h: h, container: s.DesktopService.CodeContainer(), containerID: id}}
	for path, content := range dapImageFiles {
		codeStudioLSPDockerCLI(t, strings.NewReader(content), "exec", "-i", name, "sh", "-c", `mkdir -p "${1%/*}" && cat >"$1"`, "sh", path)
	}
	c.sh(t, "chmod +x /workspace/ts-app/node_modules/.bin/tsx && python3 -m venv --without-pip /workspace/py-app/.venv")
	return c
}

func (c *dapImage) sh(t *testing.T, script string) string {
	t.Helper()
	return codeStudioLSPDockerCLI(t, nil, "exec", c.name, "sh", "-c", script)
}

func (c *dapImage) dial(adapter string, id int, more ...string) (*websocket.Conn, error) {
	query := strings.Join(append([]string{"adapter=" + adapter, "session=" + dapTestID(id)}, more...), "&")
	conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(c.url, "http")+"/?"+query, http.Header{"Origin": {c.url}})
	return conn, err
}

// state lists the processes in the container and the files a debugger could leave behind.
// js-debug leaves an empty folder behind each time, nothing in it is worth a clean-up of ours.
// tsx keeps what it has compiled.
func (c *dapImage) state(t *testing.T) string {
	t.Helper()
	return c.sh(t, `find /tmp /workspace -path '/tmp/vscode-js-debug-*' -empty -prune -o -path '/tmp/tsx-*' -prune -o -name __pycache__ -prune -o -print | sort
for d in /proc/[0-9]*; do [ "${d#/proc/}" = $$ ] || tr '\0' ' ' <"$d/cmdline" 2>/dev/null; echo; done | grep -v -e '^$' -e '^sh -c find' -e '^tr ' -e '^grep ' -e '^sort' | sort`)
}

// requireState waits until the container is as it was before.
func (c *dapImage) requireState(t *testing.T, before string) {
	t.Helper()
	var after string
	for deadline := time.Now().Add(30 * time.Second); time.Now().Before(deadline); time.Sleep(200 * time.Millisecond) {
		c.codeStudioDebug.mu.Lock()
		open := len(c.codeStudioDebug.sessions) + len(c.codeStudioDebug.links) + len(c.codeStudioDebug.unfinished)
		c.codeStudioDebug.mu.Unlock()
		if after = c.state(t); open == 0 && after == before {
			return
		}
	}
	t.Errorf("the debugger left something behind:\n%s\nbefore:\n%s", after, before)
}

func dapImageBreakpoint(t *testing.T, file string) int {
	t.Helper()
	for i, line := range strings.Split(dapImageFiles[file], "\n") {
		if strings.Contains(line, "stop here") {
			return i + 1
		}
	}
	t.Fatalf("no breakpoint in %s", file)
	return 0
}

// dapImageProgram returns a program with the launch configuration of the page.
func dapImageProgram(t *testing.T, adapter string, id int, project, file, stopIn string, more map[string]any) dapTestProgram {
	t.Helper()
	launch := map[string]any{"request": "launch", "name": "test", "cwd": project, "args": []string{"/workspace/x"}, "env": map[string]string{"DAP_TEST": "/workspace/y"}}
	switch adapter {
	case "go":
		launch["mode"], launch["outputMode"], launch["output"], launch["program"] = "debug", "remote", "/tmp/aurago-dlv-"+dapTestID(id), file
	case "python":
		launch["console"], launch["redirectOutput"], launch["subProcess"], launch["program"] = "internalConsole", true, false, file
	case "node":
		launch["type"], launch["console"], launch["outputCapture"], launch["sourceMaps"], launch["program"] = "pwa-node", "internalConsole", "std", true, file
		launch["skipFiles"], launch["__workspaceFolder"] = []string{"<node_internals>/**"}, project
	}
	for name, value := range more {
		launch[name] = value
	}
	program := dapTestProgram{adapter: adapter, id: id, cwd: project, launch: launch, file: stopIn}
	if stopIn != "" {
		program.breakpoints = []int{dapImageBreakpoint(t, stopIn)}
	}
	return program
}

// TestCodeStudioDAPRealImage debugs Go, Python and TypeScript in a container of a real Code
// Studio image, from the socket of the page to the program. It is opt-in: AURAGO_STUDIO_IMAGE
// names the image, AURAGO_STUDIO_DOCKER_HOST overrides the Docker endpoint. The docker CLI
// creates and removes the container.
//
// Its first question is whether Delve may use ptrace in the container as it is secured today.
// The answer is the line with VERDICT; -run 'TestCodeStudioDAPRealImage/go$' asks only that.
func TestCodeStudioDAPRealImage(t *testing.T) {
	c := newDAPImage(t)
	t.Logf("security of the container:\n%skernel.yama.ptrace_scope: %s", c.sh(t, "grep -E '^(CapEff|CapBnd|NoNewPrivs|Seccomp):' /proc/self/status"),
		c.sh(t, "cat /proc/sys/kernel/yama/ptrace_scope 2>/dev/null || echo none"))
	before := c.state(t)

	stops := func(t *testing.T, report *dapTestReport, function, file string, output ...string) {
		t.Helper()
		if len(report.stops) != 1 || !strings.HasSuffix(report.stops[0].Name, function) || report.stops[0].File != file || report.stops[0].Line != dapImageBreakpoint(t, file) {
			t.Errorf("want one stop in %s: %s", function, report)
		}
		for _, text := range output {
			if !strings.Contains(report.text(), text) {
				t.Errorf("%q is missing: %s", text, report)
			}
		}
		if report.closed == nil || report.closed.Code != websocket.CloseNormalClosure {
			t.Errorf("end: %s", report)
		}
		c.requireState(t, before)
	}

	t.Run("go", func(t *testing.T) {
		const calc = "/workspace/go-app/calc/calc.go"
		report := dapImageProgram(t, "go", 1, "/workspace/go-app", "/workspace/go-app/cmd/tool", calc, nil).debug(t, c.dial)
		switch {
		case slices.Contains(report.codes, "debugger_ptrace_blocked"):
			t.Fatalf("VERDICT: Delve can NOT debug in the container as it is secured today: ptrace is refused. "+
				"Nothing was changed about the sandbox, that is for the user to decide.\n%s", report)
		case len(report.stops) == 0:
			t.Fatalf("NO VERDICT on ptrace: Delve did not stop at the breakpoint for another reason.\n%s", report)
		}
		t.Log("VERDICT: Delve can debug in the container as it is secured today: it stopped the program at a breakpoint and read its stack.")
		stops(t, report, "calc.Add", calc, "sum 5 [/workspace/x] /workspace/y")
	})
	t.Run("go test by name", func(t *testing.T) {
		const calc = "/workspace/go-app/calc/calc.go"
		report := dapImageProgram(t, "go", 5, "/workspace/go-app", "/workspace/go-app/calc", calc,
			map[string]any{"mode": "test", "args": []string{"-test.v", "-test.run", "^TestAdd$"}}).debug(t, c.dial)
		stops(t, report, "calc.Add", calc, "--- PASS: TestAdd")
		if strings.Contains(report.text(), "TestOther") {
			t.Errorf("another test ran: %s", report)
		}
	})
	t.Run("go that does not build", func(t *testing.T) {
		report := dapImageProgram(t, "go", 10, "/workspace/go-app", "/workspace/go-app/broken", "", nil).debug(t, c.dial)
		if report.failure == "" || !strings.Contains(report.text(), "nobodyKnowsThis") || slices.Contains(report.codes, "debugger_ptrace_blocked") {
			t.Errorf("the page does not see the error of the compiler: %s", report)
		}
		c.requireState(t, before)
	})
	t.Run("python", func(t *testing.T) {
		const main = "/workspace/py-app/main.py"
		report := dapImageProgram(t, "python", 15, "/workspace/py-app", main, main,
			map[string]any{"python": []string{"/workspace/py-app/.venv/bin/python"}}).debug(t, c.dial)
		stops(t, report, "add", main, "sum 5 ['/workspace/x'] /workspace/py-app/.venv")
	})
	t.Run("typescript", func(t *testing.T) {
		const main = "/workspace/ts-app/src/main.ts"
		report := dapImageProgram(t, "node", 20, "/workspace/ts-app", main, main, map[string]any{"runtimeExecutable": "tsx"}).debug(t, c.dial)
		stops(t, report, "add", main, "the tsx of the project", "sum 5", "/workspace/x")
	})

	// The page leaves while the program serves a page, has a child and is held by the debugger.
	for i, tc := range []struct{ adapter, project, program, file, process string }{
		{"go", "/workspace/go-app", "/workspace/go-app/cmd/serve", "/workspace/go-app/cmd/serve/main.go", ""},
		{"python", "/workspace/py-app", "/workspace/py-app/serve.py", "/workspace/py-app/serve.py", "python"},
		{"node", "/workspace/ts-app", "/workspace/ts-app/serve.js", "/workspace/ts-app/serve.js", "node"},
	} {
		t.Run(tc.adapter+" serves a page", func(t *testing.T) {
			program := dapImageProgram(t, tc.adapter, 40+20*i, tc.project, tc.program, tc.file, nil)
			var ports []codeStudioPort
			var problem error
			program.stopped = func(dapTestStop) bool {
				ports, problem = c.backend.ListenPorts(t.Context())
				return false
			}
			if report := program.debug(t, c.dial); len(report.stops) != 1 || problem != nil {
				t.Fatalf("the program did not get to its breakpoint, %v: %s", problem, report)
			}
			requireDAPTestPorts(t, ports, dapImagePort)
			if at := slices.IndexFunc(ports, func(p codeStudioPort) bool { return p.Port == dapImagePort }); at >= 0 && !strings.Contains(ports[at].Process, tc.process) {
				t.Errorf("the port belongs to %+v", ports[at])
			}
			c.requireState(t, before)
		})
	}
}

// requireDAPTestPorts checks that of a debugged program only its own port is offered.
func requireDAPTestPorts(t *testing.T, ports []codeStudioPort, own int) {
	t.Helper()
	var offered []int
	hidden := 0
	for _, port := range ports {
		if port.Internal {
			hidden++
		} else {
			offered = append(offered, port.Port)
		}
	}
	if !slices.Equal(offered, []int{own}) || hidden == 0 {
		t.Errorf("offered: %v, want only %d; hidden: %d, want the ones of the debugger; all: %s", offered, own, hidden, fmt.Sprintf("%+v", ports))
	}
}
