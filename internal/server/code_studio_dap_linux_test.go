//go:build linux

package server

import (
	"bufio"
	"bytes"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/ssh"
)

// The start scripts of the adapters in real shells, and debugpy behind the whole bridge: an
// SSH host that runs what it is told on this computer.

func TestCodeStudioDAPScriptsOnLinux(t *testing.T) {
	const say = "#!/bin/sh\necho \"folder $(pwd) $PWD\"\necho \"path ${PYTHONPATH-none}\"\necho \"flags $GOFLAGS\"\nprintf 'args %s\\n' \"$*\"\n"
	// The folder of a socket is open for its user only.
	const listens = "[ \"$(stat -c %a \"${at%/*}\")\" = 700 ] && echo \"listening at $at\"\n"
	python, err := exec.LookPath("python3")
	if err != nil {
		t.Skip("python3 is needed")
	}
	version, err := exec.Command(python, "-c", "import sys; print('python%d.%d' % sys.version_info[:2])").Output()
	if err != nil {
		t.Fatal(err)
	}
	packages := ".local/lib/" + strings.TrimSpace(string(version)) + "/site-packages/"
	tools := map[string]string{
		"bin/go": "#!/bin/sh\n[ \"$*\" = 'env GOFLAGS' ] && echo -mod=mod\n",
		"bin/dlv": "#!/bin/sh\n[ \"$1\" = help ] && echo \"$DLV_HELP\" && exit\n" + say +
			"touch \"$DLV_PROGRAM\"\nat=${2#--listen=unix:}\ncase $at in /*) " + listens + ";; *) echo 'DAP server listening at: 127.0.0.1:40001' ;; esac\nexec /bin/sleep \"$DLV_LIFE\"\n",
		"bin/node":                               "#!/bin/sh\n[ \"$2\" = \"$START\" ] && shift 2 && set -- START \"$@\"\n" + say + "at=$3\n" + listens + "exec /bin/sleep \"$DLV_LIFE\"\n",
		"bin/uname":                              "#!/bin/sh\necho \"$SYSTEM\"\n",
		"bin/python3":                            "#!/bin/sh\n[ -f \"$2/__main__.py\" ] || exec " + python + " \"$@\"\n" + strings.TrimPrefix(say, "#!/bin/sh\n"),
		packages + "debugpy/__init__.py":         "",
		packages + "debugpy/adapter/__main__.py": "",
		".local/share/aurago/js-debug/src/dapDebugServer.js": "",
		"real/app/json.py":    "raise SystemExit('the project was imported')",
		"real/app/debugpy.py": "raise SystemExit('the project was imported')",
	}
	for name, shell := range scriptTestShells(t) {
		start := func(t *testing.T, adapter, life string, files map[string]string, more ...string) (home, program string, cmd *exec.Cmd, lines *bufio.Reader) {
			t.Helper()
			home, env := toolsTestHome(t, files)
			for _, tool := range []string{"sh", "sleep", "touch", "rm", "mktemp", "stat"} {
				path, _ := exec.LookPath(tool)
				_ = os.Symlink(path, filepath.Join(home, "bin", tool))
			}
			if err := os.Symlink(filepath.Join(home, "real"), filepath.Join(home, "link")); err != nil {
				t.Fatal(err)
			}
			program = filepath.Join(home, "program of delve")
			argv := codeStudioDAPAdapters[adapter].argv(filepath.Join(home, "link"), program, true)
			cmd = exec.Command(shell[0], append(append([]string{}, shell[1:]...), argv[1:]...)...)
			cmd.Env = append(append(env, "DLV_PROGRAM="+program, "DLV_LIFE="+life, "GOFLAGS=-mod=vendor", "SYSTEM=Linux", "START="+codeStudioDAPJSDebugStart), more...)
			cmd.Dir = filepath.Join(home, "link", "app")
			cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
			cmd.Stderr = &bytes.Buffer{}
			stdout, err := cmd.StdoutPipe()
			if err != nil {
				t.Fatal(err)
			}
			if err := cmd.Start(); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL); _ = cmd.Wait() })
			return home, program, cmd, bufio.NewReaderSize(stdout, codeStudioLSPReadBuffer)
		}
		for system, want := range map[string]string{
			"go":          "path none|flags -mod=mod -buildvcs=false|args dap --listen=127.0.0.1:0",
			"go on macOS": "path none|flags -mod=mod -buildvcs=false|args dap --listen=unix:PRIVATE/s",
			"python":      "path none|flags -mod=vendor|args -Xfrozen_modules=off HOME/" + packages + "debugpy/adapter",
			"node":        "path none|flags -mod=vendor|args START HOME/.local/share/aurago/js-debug/src/dapDebugServer.js PRIVATE/s host",
		} {
			t.Run(name+"/"+system, func(t *testing.T) {
				adapter, macOS := strings.CutSuffix(system, " on macOS")
				more := []string{"DLV_HELP=Prefix with 'unix:'"}
				if macOS {
					more = append(more, "SYSTEM=Darwin")
				}
				home, program, _, lines := start(t, adapter, "0", tools, more...)
				root, err := awaitCodeStudioDAPReady(lines)
				real, _ := filepath.EvalSymlinks(filepath.Join(home, "real"))
				if err != nil || root != real {
					t.Fatalf("ready with %q, %v, want %q", root, err, real)
				}
				rest, _ := io.ReadAll(lines)
				private := "no private folder"
				if named := strings.Index(want, "PRIVATE"); named >= 0 {
					if _, err := awaitCodeStudioDAPAddress(bufio.NewReader(bytes.NewReader(rest)), func(folder string) { private = folder }); err != nil {
						t.Fatalf("%v: %q", err, rest)
					}
					_, more, _ := strings.Cut(string(rest), "\n")
					rest = []byte(more)
				}
				got := strings.Split(strings.NewReplacer(home, "HOME", private, "PRIVATE").Replace(string(rest)), "\n")
				wanted := append([]string{"folder HOME/real/app HOME/real/app"}, strings.Split(want, "|")...)
				if len(got) < 4 || !slices.Equal(got[:4], wanted) {
					t.Errorf("the adapter started with %q, want %q", got, wanted)
				}
				for _, left := range []string{program, private} {
					if _, err := os.Stat(left); err == nil {
						t.Errorf("%s is still there after the end", left)
					}
				}
			})
		}
		t.Run(name+"/ended", func(t *testing.T) {
			_, program, cmd, lines := start(t, "go", "300", tools)
			if _, err := awaitCodeStudioDAPReady(lines); err != nil {
				t.Fatal(err)
			}
			if port, err := awaitCodeStudioDAPAddress(lines, func(string) { t.Error("Delve needs no socket on Linux") }); err != nil || port != 40001 {
				t.Fatalf("port %d, %v", port, err)
			}
			if _, err := os.Stat(program); err != nil {
				t.Fatal(err)
			}
			_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGTERM) // as the end script does
			_ = cmd.Wait()
			if _, err := os.Stat(program); err == nil {
				t.Error("the program of Delve is still there after its end")
			}
		})
		t.Run(name+"/ended with a socket", func(t *testing.T) {
			_, _, cmd, lines := start(t, "node", "300", tools)
			private := ""
			if _, err := awaitCodeStudioDAPReady(lines); err != nil {
				t.Fatal(err)
			}
			if port, err := awaitCodeStudioDAPAddress(lines, func(folder string) { private = folder }); err != nil || port != 0 {
				t.Fatalf("port %d, %v", port, err)
			}
			if _, err := os.Stat(private); err != nil {
				t.Fatal(err)
			}
			_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGTERM)
			_ = cmd.Wait()
			if _, err := os.Stat(private); err == nil {
				t.Error("the folder of the socket is still there after the end")
			}
		})
		t.Run(name+"/an old Delve on macOS", func(t *testing.T) {
			_, _, cmd, lines := start(t, "go", "0", tools, "SYSTEM=Darwin", "DLV_HELP=nothing about sockets")
			if _, err := awaitCodeStudioDAPReady(lines); err != nil {
				t.Fatal(err)
			}
			if rest, _ := io.ReadAll(lines); len(rest) > 0 {
				t.Errorf("Delve started: %q", rest)
			}
			_ = cmd.Wait()
			if text := cmd.Stderr.(*bytes.Buffer).String(); !strings.Contains(text, "Install a newer one") {
				t.Errorf("the reason is missing: %q", text)
			}
		})
		for adapter, missing := range map[string]map[string]string{
			"go":     {"dlv": "bin/dlv", "go": "bin/go"},
			"python": {"python3": "bin/python3", "debugpy": packages + "debugpy/adapter/__main__.py"},
			"node":   {"node": "bin/node", "js-debug": ".local/share/aurago/js-debug/src/dapDebugServer.js"},
		} {
			for tool, file := range missing {
				t.Run(name+"/without "+tool, func(t *testing.T) {
					files := map[string]string{}
					for path, content := range tools {
						if path != file {
							files[path] = content
						}
					}
					_, _, _, lines := start(t, adapter, "0", files)
					if _, err := awaitCodeStudioDAPReady(lines); err != (codeStudioDAPMissingTool{tool}) {
						t.Errorf("without %s: %v", tool, err)
					}
				})
			}
		}
	}
}

// The helper in the container connects to the socket of an adapter as well.
func TestCodeStudioTunnelScriptSocket(t *testing.T) {
	path := filepath.Join(t.TempDir(), "s")
	listener, err := net.Listen("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		_, _ = io.WriteString(conn, "hello ")
		data, _ := io.ReadAll(conn)
		_, _ = conn.Write(data)
	}()
	conn, p := startTunnelProgramTo(t, 0, path)
	if err := conn.await(t.Context()); err != nil {
		t.Fatal(err)
	}
	tunnelTestRoundTrip(t, conn)
	requireTunnelProgramEnd(t, p, 5*time.Second)
	refused, _ := startTunnelProgramTo(t, 0, path+"-none")
	refused.socket = path + "-none"
	requireCodeStudioError(t, refused.await(t.Context()), http.StatusBadGateway, "port_refused")
}

// newDAPTestHost returns a server with a workspace in folder on this computer. variables are
// those of a login on the host.
func newDAPTestHost(t *testing.T, folder string, variables ...string) (*dapTestServer, *codeStudioSSHFixture, *codeStudioSSHBackend) {
	t.Helper()
	env, f, _, _ := newDAPTestRemote(t)
	f.socket = func(path string) (net.Conn, ssh.RejectionReason) {
		conn, err := net.Dial("unix", path)
		if err != nil {
			return nil, ssh.ConnectionFailed
		}
		return conn, 0
	}
	command := func(cmd string) *exec.Cmd {
		c := exec.Command("/bin/sh", "-c", cmd)
		c.Env = append(os.Environ(), variables...)
		c.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
		return c
	}
	f.exec = func(cmd string, stdin []byte) (string, uint32) {
		c := command(cmd)
		c.Stdin = strings.NewReader(string(stdin))
		output, _ := c.CombinedOutput()
		return string(output), uint32(c.ProcessState.ExitCode())
	}
	f.launch = func(cmd, _ string, ch ssh.Channel) {
		c := command(cmd)
		stdin, _ := c.StdinPipe()
		stdout, _ := c.StdoutPipe()
		stderr, _ := c.StderrPipe()
		if err := c.Start(); err != nil {
			t.Error(err)
			return
		}
		go func() { _, _ = io.Copy(stdin, ch); _ = stdin.Close() }()
		copied := make(chan struct{}, 2)
		go func() { _, _ = io.Copy(ch, stdout); copied <- struct{}{} }()
		go func() { _, _ = io.Copy(ch.Stderr(), stderr); copied <- struct{}{} }()
		state, err := c.Process.Wait()
		if err != nil {
			return
		}
		_, _ = ch.SendRequest("exit-status", false, ssh.Marshal(struct{ Code uint32 }{uint32(state.ExitCode())}))
		<-copied
		<-copied
		_ = ch.Close()
	}
	b, _ := newCodeStudioTestSSHBackend(t, f, folder)
	env.serveRemote(t, b)
	return env, f, b
}

// requireNoDAPProcesses looks for processes of any debug session of this test run.
func requireNoDAPProcesses(t *testing.T) {
	t.Helper()
	boot, _ := codeStudioBootID()
	var left []string
	waitDAPTest(t, "the processes of the debugger", func() bool {
		left = nil
		folders, _ := filepath.Glob("/proc/[0-9]*")
		for _, folder := range folders {
			environ, err := os.ReadFile(folder + "/environ")
			if err == nil && strings.Contains(string(environ), codeStudioSessionEnv+"="+boot+".dap.") && scriptTestAlive(filepath.Base(folder)) {
				cmdline, _ := os.ReadFile(folder + "/cmdline")
				left = append(left, strings.ReplaceAll(string(cmdline), "\x00", " "))
			}
		}
		if len(left) > 0 {
			t.Logf("still there: %q", left)
		}
		return len(left) == 0
	})
}

// dapTestDebugpy returns the login variables with which python3 finds debugpy.
func dapTestDebugpy(t *testing.T) []string {
	t.Helper()
	var variables []string
	if folder := os.Getenv("AURAGO_DEBUGPY"); folder != "" {
		variables = []string{"PYTHONPATH=" + folder}
	}
	c := exec.Command("python3", "-c", "import debugpy")
	c.Dir, c.Env = "/", append(os.Environ(), variables...)
	if err := c.Run(); err != nil {
		t.Skip("python3 with debugpy is needed; AURAGO_DEBUGPY can name the folder with the package")
	}
	return variables
}

func TestCodeStudioDAPRealDebugpy(t *testing.T) {
	variables := dapTestDebugpy(t)
	real := t.TempDir()
	folder := filepath.Join(t.TempDir(), "link")
	if err := os.Symlink(real, folder); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{
		"app/main.py": `import os, subprocess, sys

def add(a, b):
    total = a + b
    return total

print("sum", add(2, 3), "/workspace", sys.argv[1:])
child = subprocess.run([sys.executable, "-c", "print('hi from the child')"], capture_output=True, text=True)
print("child:", child.stdout.strip())
print("prefix", sys.prefix)
`,
		"app/json.py": "raise SystemExit('the project was imported')",
		"app/loop.py": `import http.server, subprocess, sys, threading, time
subprocess.Popen(["sleep", "300"])
subprocess.Popen(["env", "-i", "sleep", "300"])
server = http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), http.server.SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever, daemon=True).start()
print("running", flush=True)
while True:
    time.sleep(0.1)
`,
	} {
		path := filepath.Join(real, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	env, _, b := newDAPTestHost(t, folder, variables...)
	dial := func(adapter string, id int, more ...string) (*websocket.Conn, error) {
		conn, _, err := env.dial(adapter, id, append(more, "via=ssh")...)
		return conn, err
	}
	program := dapTestProgram{adapter: "python", id: 1, cwd: "/workspace/app", file: "/workspace/app/main.py", breakpoints: []int{4},
		launch: map[string]any{"request": "launch", "program": "/workspace/app/main.py", "args": []string{"/workspace/x"}, "cwd": "/workspace/app",
			"console": "internalConsole", "redirectOutput": true, "subProcess": false}}

	t.Run("breakpoint", func(t *testing.T) {
		report := program.debug(t, dial)
		if len(report.stops) != 1 || report.stops[0] != (dapTestStop{"add", "/workspace/app/main.py", 4}) || !report.verified {
			t.Errorf("stops: %s", report)
		}
		if text := report.text(); !strings.Contains(text, "sum 5 /workspace ['/workspace/x']") || !strings.Contains(text, "child: hi from the child") {
			t.Errorf("output: %s", report)
		}
		if report.closed == nil || report.closed.Code != websocket.CloseNormalClosure {
			t.Errorf("end: %s", report)
		}
		env.requireSessionOver(t, nil)
		requireNoDAPProcesses(t)
	})
	t.Run("virtual environment", func(t *testing.T) {
		if output, err := exec.Command("python3", "-m", "venv", "--without-pip", filepath.Join(real, "app", ".venv")).CombinedOutput(); err != nil {
			t.Skipf("no virtual environment: %v %s", err, output)
		}
		own := program
		own.launch = map[string]any{"python": []string{"/workspace/app/.venv/bin/python"}}
		for name, value := range program.launch {
			own.launch[name] = value
		}
		own.id = 10
		report := own.debug(t, dial)
		if len(report.stops) != 1 || !strings.Contains(report.text(), "/app/.venv\n") {
			t.Errorf("the program did not use the virtual environment: %s", report)
		}
	})
	t.Run("the page leaves while the program runs", func(t *testing.T) {
		port := dapTestLowPort(t)
		page := env.page(t, "python", 20, "via=ssh", "cwd=/workspace/app")
		page.send(t, dapTestInitialize, fmt.Sprintf(`{"seq":2,"type":"request","command":"launch","arguments":{"request":"launch","program":"/workspace/app/loop.py","args":["%d"],"cwd":"/workspace/app","console":"internalConsole","redirectOutput":true,"subProcess":false}}`, port))
		for running := false; !running; {
			message := page.next(t)
			if strings.Contains(message, `"event":"initialized"`) || strings.Contains(message, `"event": "initialized"`) {
				page.send(t, dapTestConfigured)
			}
			running = strings.Contains(message, "running")
		}
		if left := dapTestSleepers(real); left != 2 {
			t.Fatalf("%d of 2 processes of the program run", left)
		}
		ports, err := b.ListenPorts(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		requireDAPTestPorts(t, slices.DeleteFunc(ports, func(p codeStudioPort) bool {
			tag, ok := parseCodeStudioProcessTag(p.Tag)
			return !ok || tag.Kind != codeStudioProcessDAP
		}), port)
		started := time.Now()
		_ = page.Close()
		env.requireSessionOver(t, nil)
		requireNoDAPProcesses(t)
		if left := dapTestSleepers(real); left != 0 {
			t.Errorf("%d processes of the program still run", left)
		}
		t.Logf("everything had ended after %s", time.Since(started).Round(time.Millisecond))
	})
}

// dapTestLowPort returns a free port below those the kernel gives out.
func dapTestLowPort(t *testing.T) int {
	t.Helper()
	for port := 20000; port < codeStudioEphemeralPort; port += 7 {
		if listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port)); err == nil {
			_ = listener.Close()
			return port
		}
	}
	t.Fatal("no free port")
	return 0
}

// dapTestSleepers counts the sleeping processes in folder, also those without the tag.
func dapTestSleepers(folder string) int {
	count := 0
	folders, _ := filepath.Glob("/proc/[0-9]*")
	for _, process := range folders {
		cwd, _ := os.Readlink(process + "/cwd")
		cmdline, _ := os.ReadFile(process + "/cmdline")
		if strings.HasPrefix(cwd, folder) && strings.HasPrefix(string(cmdline), "sleep\x00") && scriptTestAlive(filepath.Base(process)) {
			count++
		}
	}
	return count
}
