//go:build linux

package server

import (
	"bufio"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

// The scripts of port detection and tunnel against real processes and sockets.

func portsTestPython(t *testing.T) string {
	t.Helper()
	python, err := exec.LookPath("python3")
	if err != nil {
		t.Skip("no python3")
	}
	return python
}

// portsTestListener is a program that listens on host, forks a child which shares the
// socket, and prints its port.
func portsTestListener(t *testing.T, host, dir string, env ...string) (port, pid int) {
	t.Helper()
	const program = `import os, socket, sys
s = socket.socket(socket.AF_INET6 if ":" in sys.argv[1] else socket.AF_INET)
s.bind((sys.argv[1], 0))
s.listen()
os.set_inheritable(s.fileno(), True)
if os.fork() == 0:
    sys.stdin.read()
    os._exit(0)
print(s.getsockname()[1], flush=True)
sys.stdin.read()`
	cmd := exec.Command(portsTestPython(t), "-c", program, host)
	cmd.Dir, cmd.Env = dir, append(os.Environ(), env...)
	stdin, _ := cmd.StdinPipe()
	stdout, _ := cmd.StdoutPipe()
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = stdin.Close(); _ = cmd.Wait() })
	line, err := bufio.NewReader(stdout).ReadString('\n')
	port, _ = strconv.Atoi(strings.TrimSpace(line))
	if err != nil || port == 0 {
		t.Fatalf("no port: %q %v", line, err)
	}
	return port, cmd.Process.Pid
}

func TestCodeStudioPortsScript(t *testing.T) {
	root := filepath.Join(t.TempDir(), "it's my [app]*")
	link := root + "-link"
	inside := filepath.Join(root, "web")
	for _, dir := range []string{inside, root + "-other"} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(root, link); err != nil {
		t.Fatal(err)
	}
	run := portsTestTag(t, codeStudioProcessRun)
	const secret = "s3cr3t-value"
	const workspace = "ws-0123"
	other, _ := portsTestListener(t, "127.0.0.1", "/", codeStudioSessionEnv+"="+run.String(), codeStudioWorkspaceEnv+"="+workspace+"4")
	nobody, _ := portsTestListener(t, "127.0.0.1", "/", codeStudioSessionEnv+"="+run.String())
	tagged, taggedPID := portsTestListener(t, "127.0.0.1", "/", codeStudioSessionEnv+"="+run.String(), codeStudioWorkspaceEnv+"="+workspace, "ZZZ_SECRET="+secret, "AURAGO_STUDIO_SESSION_KEY="+secret)
	below, belowPID := portsTestListener(t, "0.0.0.0", inside, "SECRET="+secret)
	at, _ := portsTestListener(t, "127.0.0.1", root, "SECRET="+secret)
	beside, besidePID := portsTestListener(t, "127.0.0.1", root+"-other", "SECRET="+secret)
	lsp, _ := portsTestListener(t, "127.0.0.1", "/", codeStudioLSPSessionEnv+"=x")
	six := 0
	if probe, err := net.Listen("tcp", "[::1]:0"); err == nil {
		_ = probe.Close()
		six, _ = portsTestListener(t, "::1", inside)
	}

	for name, shell := range scriptTestShells(t) {
		t.Run(name, func(t *testing.T) {
			detect := func(mode, root string) (string, []codeStudioListener, int) {
				t.Helper()
				argv := append(append([]string{}, shell[1:]...), codeStudioPortsCommand(mode, root, workspace)[1:]...)
				output, err := exec.Command(shell[0], argv...).Output()
				if err != nil {
					t.Fatal(err)
				}
				listeners, uid, err := parseCodeStudioListeners(string(output))
				if err != nil {
					t.Fatalf("%v: %s", err, output)
				}
				return string(output), listeners, uid
			}
			started := time.Now()
			output, listeners, uid := detect(codeStudioPortsOwn, link)
			t.Logf("the script took %v", time.Since(started))
			if uid != os.Getuid() {
				t.Errorf("uid = %d", uid)
			}
			if strings.Contains(output, secret) {
				t.Error("the output holds a variable of a program")
			}
			ports := codeStudioPortsOf(listeners, func(l codeStudioListener) bool { return l.uid == uid && l.owner.belongsToWorkspace() })
			find := func(ports []codeStudioPort, number int) *codeStudioPort {
				if i := slices.IndexFunc(ports, func(p codeStudioPort) bool { return p.Port == number }); i >= 0 {
					return &ports[i]
				}
				return nil
			}
			if p := find(ports, tagged); p == nil || p.RunID != run.Nonce || p.PID != taggedPID || !strings.HasPrefix(p.Process, "python3") || p.Internal {
				t.Errorf("the tagged listener = %+v, want pid %d", p, taggedPID)
			}
			if find(ports, other) != nil || find(ports, nobody) != nil {
				t.Error("a program that another workspace has started is offered")
			}
			if p := find(ports, below); p == nil || p.PID != belowPID || p.RunID != "" || !slices.Equal(p.Addresses, []string{"0.0.0.0"}) || !slices.Equal(p.Hosts, []string{"127.0.0.1"}) {
				t.Errorf("the listener in the workspace = %+v, want pid %d", p, belowPID)
			}
			if find(ports, at) == nil {
				t.Error("the listener at the root of the workspace is missing")
			}
			if p := find(ports, beside); p != nil {
				t.Errorf("a listener outside the workspace is offered: %+v", p)
			}
			if p := find(ports, lsp); p == nil || !p.Internal {
				t.Errorf("the language server = %+v", p)
			}
			if p := find(ports, six); six != 0 && (p == nil || !slices.Equal(p.Hosts, []string{"::1"})) {
				t.Errorf("the IPv6 listener = %+v", p)
			}
			for _, wide := range []string{"/", root + "/missing"} {
				_, listeners, _ := detect(codeStudioPortsOwn, wide)
				ports := codeStudioPortsOf(listeners, func(l codeStudioListener) bool { return l.owner.belongsToWorkspace() })
				if find(ports, below) != nil || find(ports, tagged) == nil {
					t.Errorf("root %s: only what the studio started belongs to the workspace", wide)
				}
			}
			_, listeners, _ = detect(codeStudioPortsAll, "/workspace")
			all := codeStudioPortsOf(listeners, func(codeStudioListener) bool { return true })
			if p := find(all, beside); p == nil || p.PID != besidePID {
				t.Errorf("mode all: %+v, want pid %d", p, besidePID)
			}
			if p := find(all, nobody); p == nil || p.RunID != run.Nonce {
				t.Errorf("mode all: a run is %+v", p)
			}
		})
	}
}

// The debugger and the program have the same tag. Only the command line tells them apart.
func TestCodeStudioPortsScriptKnowsADebugger(t *testing.T) {
	python := portsTestPython(t)
	const listens = `import socket, sys
s = socket.socket()
s.bind(("127.0.0.1", 0))
s.listen()
print(s.getsockname()[1], flush=True)
sys.stdin.read()`
	folder, _ := toolsTestHome(t, map[string]string{"bin/dlv": listens, "debugpy/adapter/__main__.py": listens, "app/dlv.py": listens})
	dap, run := portsTestTag(t, codeStudioProcessDAP), portsTestTag(t, codeStudioProcessRun)
	start := func(tag codeStudioProcessTag, argv ...string) int {
		cmd := exec.Command(python, argv...)
		cmd.Dir, cmd.Env = folder, append(os.Environ(), codeStudioSessionEnv+"="+tag.String())
		stdin, _ := cmd.StdinPipe()
		stdout, _ := cmd.StdoutPipe()
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = stdin.Close(); _ = cmd.Wait() })
		line, err := bufio.NewReader(stdout).ReadString('\n')
		port, _ := strconv.Atoi(strings.TrimSpace(line))
		if err != nil || port == 0 {
			t.Fatalf("no port: %q %v", line, err)
		}
		return port
	}
	debuggers := map[int]bool{
		start(dap, folder+"/bin/dlv", "dap", "--listen=127.0.0.1:0"):                         true,
		start(dap, "-Xfrozen_modules=off", folder+"/debugpy/adapter"):                        true,
		start(dap, "-Xfrozen_modules=off", folder+"/debugpy/adapter", "--for-server", "123"): true,
		start(dap, folder+"/app/dlv.py", "dap"):                                              false,
		start(run, folder+"/bin/dlv", "dap", "--listen=127.0.0.1:0"):                         false, // the user has started it
	}
	for name, shell := range scriptTestShells(t) {
		t.Run(name, func(t *testing.T) {
			argv := append(append([]string{}, shell[1:]...), codeStudioPortsCommand(codeStudioPortsOwn, folder, "")[1:]...)
			output, err := exec.Command(shell[0], argv...).Output()
			if err != nil {
				t.Fatal(err)
			}
			listeners, _, err := parseCodeStudioListeners(string(output))
			if err != nil {
				t.Fatal(err)
			}
			seen := 0
			for _, l := range listeners {
				if want, mine := debuggers[l.port]; mine {
					seen++
					if l.owner == nil || l.owner.debugger != want {
						t.Errorf("port %d: %+v, want a debugger: %t", l.port, l.owner, want)
					}
				}
			}
			if seen != len(debuggers) {
				t.Errorf("%d of %d programs were found", seen, len(debuggers))
			}
		})
	}
}

// tunnelTestProgram is codeStudioTunnelScript as a real process.
type tunnelTestProgram struct {
	*exec.Cmd
	io.WriteCloser
	io.Reader
	ended chan struct{}
}

func (p *tunnelTestProgram) CloseWrite() error                           { return p.WriteCloser.Close() }
func (p *tunnelTestProgram) Resize(context.Context, int, int) error      { return nil }
func (p *tunnelTestProgram) Stderr() io.Reader                           { return nil }
func (p *tunnelTestProgram) Wait(context.Context) (code *int, err error) { return nil, nil }

func startTunnelProgram(t *testing.T, port int, hosts ...string) (*codeStudioTunnelConn, *tunnelTestProgram) {
	t.Helper()
	return startTunnelProgramTo(t, port, append([]string{strconv.Itoa(port)}, hosts...)...)
}

func startTunnelProgramTo(t *testing.T, port int, target ...string) (*codeStudioTunnelConn, *tunnelTestProgram) {
	t.Helper()
	argv := append([]string{"-I", "-S", "-c", codeStudioTunnelScript}, target...)
	p := &tunnelTestProgram{Cmd: exec.Command(portsTestPython(t), argv...), ended: make(chan struct{})}
	p.Cmd.Dir = t.TempDir()
	p.Cmd.Stderr = os.Stderr
	stdin, stdinWrite, _ := os.Pipe()
	stdoutRead, stdout, _ := os.Pipe()
	p.Cmd.Stdin, p.Cmd.Stdout, p.WriteCloser, p.Reader = stdin, stdout, stdinWrite, stdoutRead
	// A file of the workspace must not take the place of a module.
	if err := os.WriteFile(filepath.Join(p.Cmd.Dir, "socket.py"), []byte("raise SystemExit(9)"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := p.Cmd.Start(); err != nil {
		t.Fatal(err)
	}
	_, _ = stdin.Close(), stdout.Close()
	go func() { _ = p.Cmd.Wait(); close(p.ended) }()
	conn := newCodeStudioTunnelConn(p, port, func(context.Context) error { return p.Cmd.Process.Kill() })
	t.Cleanup(func() { _ = conn.Close(); <-conn.gone; _ = p.Cmd.Process.Kill() })
	return conn, p
}

func requireTunnelProgramEnd(t *testing.T, p *tunnelTestProgram, within time.Duration) {
	t.Helper()
	select {
	case <-p.ended:
	case <-time.After(within):
		t.Fatal("the helper is still there")
	}
}

func TestCodeStudioTunnelScript(t *testing.T) {
	t.Run("bytes and half-close", func(t *testing.T) {
		conn, p := startTunnelProgram(t, tunnelTestServer(t, tunnelTestEcho), "::1", "127.0.0.1")
		started := time.Now()
		if err := conn.await(t.Context()); err != nil {
			t.Fatal(err)
		}
		t.Logf("the helper took %v to connect", time.Since(started))
		tunnelTestRoundTrip(t, conn)
		requireTunnelProgramEnd(t, p, 2*time.Second) // both directions have ended
	})
	t.Run("the server ends first", func(t *testing.T) {
		received := make(chan string, 1)
		conn, _ := startTunnelProgram(t, tunnelTestServer(t, func(c *net.TCPConn) {
			_, _ = io.WriteString(c, "bye")
			_ = c.CloseWrite()
			data, _ := io.ReadAll(c)
			received <- string(data)
		}), "127.0.0.1")
		if data, err := io.ReadAll(conn); err != nil || string(data) != "bye" {
			t.Fatalf("%q %v", data, err)
		}
		if _, err := io.WriteString(conn, "still there"); err != nil {
			t.Fatal(err)
		}
		_ = conn.CloseWrite()
		if got := <-received; got != "still there" {
			t.Fatalf("the server received %q", got)
		}
	})
	t.Run("refused", func(t *testing.T) {
		ln, _ := net.Listen("tcp", "127.0.0.1:0")
		port := ln.Addr().(*net.TCPAddr).Port
		_ = ln.Close()
		conn, p := startTunnelProgram(t, port, "127.0.0.1", "::1")
		requireCodeStudioError(t, conn.await(t.Context()), http.StatusBadGateway, "port_refused")
		requireTunnelProgramEnd(t, p, 2*time.Second)
	})
	t.Run("a reset is no end", func(t *testing.T) {
		conn, p := startTunnelProgram(t, tunnelTestServer(t, func(c *net.TCPConn) {
			_, _ = io.WriteString(c, "part")
			time.Sleep(50 * time.Millisecond)
			_ = c.SetLinger(0)
		}), "127.0.0.1")
		if data, err := io.ReadAll(conn); string(data) != "part" || !errors.Is(err, io.ErrUnexpectedEOF) {
			t.Fatalf("%q %v", data, err)
		}
		requireTunnelProgramEnd(t, p, 2*time.Second)
	})
	t.Run("an answer to a refused upload arrives", func(t *testing.T) {
		conn, _ := startTunnelProgram(t, tunnelTestServer(t, func(c *net.TCPConn) {
			_, _ = io.WriteString(c, "too large")
			_ = c.CloseWrite()
			_ = c.CloseRead()
			time.Sleep(200 * time.Millisecond)
		}), "127.0.0.1")
		go func() { _, _ = conn.Write(make([]byte, 8<<20)) }()
		if data, _ := io.ReadAll(conn); string(data) != "too large" {
			t.Fatalf("%q", data)
		}
	})
	idle := func(c *net.TCPConn) { time.Sleep(30 * time.Second) } // neither reads nor writes
	t.Run("close", func(t *testing.T) {
		conn, p := startTunnelProgram(t, tunnelTestServer(t, idle), "127.0.0.1")
		if err := conn.await(t.Context()); err != nil {
			t.Fatal(err)
		}
		_ = conn.Close()
		requireTunnelProgramEnd(t, p, 2*time.Second)
	})
	t.Run("AuraGo is gone while the server does not read", func(t *testing.T) {
		conn, p := startTunnelProgram(t, tunnelTestServer(t, idle), "127.0.0.1")
		if err := conn.await(t.Context()); err != nil {
			t.Fatal(err)
		}
		pipe := p.WriteCloser.(*os.File)
		fd := int(pipe.Fd()) // once: the call makes the file blocking again
		if err := syscall.SetNonblock(fd, true); err != nil {
			t.Fatal(err)
		}
		// One frame larger than all buffers: the helper waits for the server, not for stdin.
		sent, part := 0, append([]byte{0x40, 0, 0, 0}, make([]byte, 60<<10)...)
		for quiet := 0; quiet < 20; {
			n, err := syscall.Write(fd, part)
			if err != nil {
				quiet++
				time.Sleep(10 * time.Millisecond)
				continue
			}
			sent, part, quiet = sent+n, part[len(part)-60<<10:], 0
		}
		t.Logf("%d bytes until everything was full", sent)
		_ = pipe.Close()
		requireTunnelProgramEnd(t, p, 6*time.Second)
	})
}
