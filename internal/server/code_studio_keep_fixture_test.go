package server

import (
	"archive/tar"
	"bytes"
	"context"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// realContainer runs the commands of the managed container on this computer, with folders
// of the test for /workspace and /tmp. It cuts the output where the Docker adapter does.
type realContainer struct {
	fakeCodeStudioDockerAPI
	root, tmp string
	commands  *atomic.Int32
}

func (c realContainer) Exec(ctx context.Context, id string, argv []string, timeout time.Duration) (codeStudioExecResult, error) {
	return c.ExecWithStdin(ctx, id, argv, nil, timeout)
}

func (c realContainer) ExecWithStdin(ctx context.Context, _ string, argv []string, input []byte, _ time.Duration) (codeStudioExecResult, error) {
	c.commands.Add(1)
	args := slices.Clone(argv)
	for i, arg := range args {
		if rest, ok := strings.CutPrefix(arg, codeStudioWorkspaceRoot); ok && (rest == "" || rest[0] == '/') {
			args[i] = c.root + rest
		} else if rest, ok := strings.CutPrefix(arg, "/tmp/"); ok {
			args[i] = filepath.Join(c.tmp, rest)
		}
	}
	result, err := studioGitRunCombined(ctx, exec.CommandContext(ctx, args[0], args[1:]...), nil, input)
	if limit := codeStudioExecLimit(ctx) + 1; len(result.Output) > limit {
		result.Output = result.Output[:limit]
	}
	return result, err
}

func (c realContainer) PutArchive(_ context.Context, _ string, data []byte) error {
	entries := tar.NewReader(bytes.NewReader(data))
	entry, err := entries.Next()
	if err != nil {
		return err
	}
	content, err := io.ReadAll(entries)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(c.tmp, entry.Name), content, 0o600)
}

// codeStudioKeepBench is a workspace in a real folder, behind the commands of the container
// or behind an SSH server that runs commands in a real shell and serves the real disk.
type codeStudioKeepBench struct {
	*codeStudioHistoryBench
	root string // of the workspace
	used func() int
}

// route adds a handler in the way of registerCodeStudioRoutes.
func (b *codeStudioKeepBench) route(path string, handler http.HandlerFunc) {
	if path == "files/list" || path == "download" {
		b.mux.HandleFunc("/api/code-studio/"+path, codeStudioLongReading(handler))
		return
	}
	b.mux.HandleFunc("/api/code-studio/"+path, codeStudioRoute(handler))
}

func newCodeStudioKeepBench(t *testing.T, overSSH bool) *codeStudioKeepBench {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("workspaces are POSIX systems, and so is what these tests run")
	}
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git unavailable")
	}
	for name, value := range map[string]string{"GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.DevNull, "GIT_TERMINAL_PROMPT": "0", "LC_ALL": "C"} {
		t.Setenv(name, value)
	}
	studioGitWatch(t)
	patience := codeStudioGitTimeout
	codeStudioGitTimeout = 4 * time.Minute
	t.Cleanup(func() { codeStudioGitTimeout = patience })
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	root, tmp := filepath.Join(dir, "above", "ws"), filepath.Join(dir, "tmp")
	for _, folder := range []string{root, tmp} {
		if err := os.MkdirAll(folder, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	f := startCodeStudioSSHFixture(t)
	s, _ := codeStudioRemoteTestServer(t, f)
	b := &codeStudioKeepBench{root: root, codeStudioHistoryBench: &codeStudioHistoryBench{t: t, server: s, fixture: f, mux: http.NewServeMux(), one: codeStudioLocalWorkspaceID}}
	if overSSH {
		f.files = studioDiskHandlers
		f.exec = func(line string, stdin []byte) (string, uint32) {
			result, err := studioGitRunCombined(context.Background(), exec.Command("sh", "-c", line), nil, stdin)
			if err != nil {
				t.Errorf("%s: %v", line, err)
			}
			return result.Output, uint32(result.ExitCode)
		}
		f.pipe = pipeStudioCommand
		remote := newCodeStudioRemote(f.testDial(t), slog.Default())
		t.Cleanup(remote.pool.closeAll)
		b.handlers = codeStudioHandlers{server: s, docker: &recordingCodeStudioDockerAPI{}, remote: remote}
		if _, err := remote.pool.get(t.Context(), "dev1", ""); err != nil { // so that it does not count later
			t.Fatal(err)
		}
		workspaces, err := b.handlers.workspaceStore(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		workspace, err := workspaces.Upsert(t.Context(), "dev1", root, "", nil)
		if err != nil {
			t.Fatal(err)
		}
		b.one = workspace.ID
		b.used = func() int { f.mu.Lock(); defer f.mu.Unlock(); return len(f.execs) }
	} else {
		commands := &atomic.Int32{}
		b.handlers = codeStudioHandlers{server: s, docker: realContainer{root: root, tmp: tmp, commands: commands}}
		b.used = func() int { return int(commands.Load()) }
	}
	for path, handler := range map[string]http.HandlerFunc{"file": b.handlers.handleFile, "files": b.handlers.handleFiles, "files/list": b.handlers.handleFileList,
		"file/copy": b.handlers.handleFileCopy, "download": b.handlers.handleDownload, "git/discard": b.handlers.handleGitDiscard, "git/resolve": b.handlers.handleGitResolve,
		"history": b.handlers.handleHistory, "history/{id}": b.handlers.handleHistoryVersion, "history/restore": b.handlers.handleHistoryRestore} {
		b.route(path, handler)
	}
	return b
}
