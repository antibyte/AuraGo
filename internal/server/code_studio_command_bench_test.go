package server

import (
	"context"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/tools"
)

// studioCommandBench is a workspace in a real folder behind an SSH server that runs the
// commands in a real shell. The connection goes through the test, which can cut it.
type studioCommandBench struct {
	*studioUndoBench
	above string // the folder around the workspace

	mu     sync.Mutex
	links  []net.Conn
	down   bool
	cut    func() bool                      // asked before AuraGo gets an answer; true ends the connection instead
	short  bool                             // after that, a new connection is possible at once
	before func(line string) (refused bool) // sees every command first
}

func newStudioCommandBench(t *testing.T) *studioCommandBench {
	t.Helper()
	keep := newCodeStudioKeepBench(t, true)
	b := &studioCommandBench{studioUndoBench: &studioUndoBench{codeStudioHistoryBench: keep.codeStudioHistoryBench, ws: keep.one, root: keep.root},
		above: filepath.Dir(keep.root)}
	t.Setenv("TMPDIR", filepath.Join(filepath.Dir(b.above), "tmp"))
	b.relay()
	remote := newCodeStudioRemote(b.fixture.testDial(t), slog.Default())
	t.Cleanup(remote.pool.closeAll)
	b.handlers.remote = remote
	run := b.fixture.exec
	b.fixture.exec = func(line string, stdin []byte) (string, uint32) {
		b.mu.Lock()
		before := b.before
		b.mu.Unlock()
		if before != nil && before(line) {
			return "", 255
		}
		return run(line, stdin)
	}
	b.mux = http.NewServeMux() // the routes of keep have the connection of before
	b.routes()
	for path, handler := range map[string]http.HandlerFunc{"file": b.handlers.handleFile, "history": b.handlers.handleHistory, "history/{id}": b.handlers.handleHistoryVersion} {
		b.mux.HandleFunc("/api/code-studio/"+path, handler)
	}
	return b
}

// relay puts the test between AuraGo and the SSH server.
func (b *studioCommandBench) relay() {
	server := b.fixture.addr
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		b.t.Fatal(err)
	}
	b.t.Cleanup(func() { _ = listener.Close(); b.connect(false) })
	b.fixture.addr, b.fixture.port = listener.Addr().String(), listener.Addr().(*net.TCPAddr).Port
	go func() {
		for {
			client, err := listener.Accept()
			if err != nil {
				return
			}
			host, err := net.Dial("tcp", server)
			b.mu.Lock()
			down := b.down || err != nil
			if !down {
				b.links = append(b.links, client, host)
			}
			b.mu.Unlock()
			if down {
				_ = client.Close()
				if err == nil {
					_ = host.Close()
				}
				continue
			}
			go func() { _, _ = io.Copy(host, client); _ = host.Close() }()
			go func() {
				defer client.Close()
				data := make([]byte, 32<<10)
				for {
					n, err := host.Read(data)
					if err != nil {
						return
					}
					b.mu.Lock()
					cut, short := b.cut, b.short
					b.mu.Unlock()
					if cut != nil && cut() {
						b.connect(short)
						return
					}
					if _, err := client.Write(data[:n]); err != nil {
						return
					}
				}
			}()
		}
	}()
}

// onCommand lets the test see every command before it runs.
func (b *studioCommandBench) onCommand(fn func(line string) (refused bool)) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.before = fn
}

// connect ends all connections; new ones are only possible with up.
func (b *studioCommandBench) connect(up bool) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.down, b.cut = !up, nil
	for _, link := range b.links {
		_ = link.Close()
	}
	b.links = nil
}

// sh prepares files, past everything that is tested.
func (b *studioCommandBench) sh(script string) string {
	b.t.Helper()
	cmd := exec.Command("sh", "-euc", script)
	cmd.Dir = b.root
	cmd.Env = append(os.Environ(), "GIT_AUTHOR_NAME=a", "GIT_AUTHOR_EMAIL=a@example.invalid", "GIT_COMMITTER_NAME=a", "GIT_COMMITTER_EMAIL=a@example.invalid")
	out, err := cmd.CombinedOutput()
	if err != nil {
		b.t.Fatalf("%s: %v\n%s", script, err, out)
	}
	return string(out)
}

func (b *studioCommandBench) agent() codeStudioAgentWorkspace {
	b.t.Helper()
	backend, err := b.handlers.codeStudioBackendByID(b.t.Context(), b.ws)
	if err != nil {
		b.t.Fatal(err)
	}
	return codeStudioAgentWorkspace{backend: backend, info: backend.Info(), handlers: b.handlers}
}

// command runs a command the way the tool of the agent does.
func (b *studioCommandBench) command(ctx context.Context, script string) tools.CodeStudioWorkspaceExecResult {
	b.t.Helper()
	result, err := b.agent().Exec(ctx, studioGitTyped+script, codeStudioWorkspaceRoot, 10*time.Minute)
	if err != nil {
		b.t.Fatalf("%s: %v", script, err)
	}
	return result
}

func (b *studioCommandBench) write(ctx context.Context, rel, content string) {
	b.t.Helper()
	if err := b.agent().Write(ctx, codeStudioWorkspaceRoot+"/"+rel, []byte(content)); err != nil {
		b.t.Fatal(err)
	}
}

// leftovers lists what the snapshots have left among the temporary files.
func (b *studioCommandBench) leftovers() []string {
	found, _ := filepath.Glob(filepath.Join(os.Getenv("TMPDIR"), "aurago-turn.*"))
	return found
}

// gitState describes every file in the folders of the repositories, with its time.
func (b *studioCommandBench) gitState() string {
	b.t.Helper()
	var state strings.Builder
	err := filepath.WalkDir(b.above, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.Contains(path, "/.git/") {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		content, err := os.ReadFile(path)
		fmt.Fprintf(&state, "%s %s %s %s\n", path, info.Mode(), info.ModTime(), codehistory.SHA256(content))
		return err
	})
	if err != nil {
		b.t.Fatal(err)
	}
	return state.String()
}
