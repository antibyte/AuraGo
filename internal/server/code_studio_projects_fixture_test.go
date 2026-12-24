package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"

	"aurago/internal/desktop"
)

// projectTest is a server whose workspace is a folder of this computer. The shell, Git and
// the processes are real, only Docker and the SSH server are played.
type projectTest struct {
	*Server
	h     codeStudioHandlers
	dir   string // the folder that is /workspace
	home  string // the home folder of the user in the workspace
	query string // names the workspace
	log   *lockedLog

	mu sync.Mutex
	// after runs behind every command in the workspace.
	after func(argv []string)
	// hard ends processes with KILL at once, as a stopped container does.
	hard bool
	// starts are the command lines of the processes, as others can read them.
	starts []string
}

func newProjectTest(t *testing.T, overSSH bool) *projectTest {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("NOT CHECKED: git is not installed")
	}
	if overSSH && runtime.GOOS == "windows" {
		t.Skip("NOT CHECKED: a workspace over SSH needs a POSIX system")
	}
	p := &projectTest{Server: testCodeStudioServerWithFakeCodeContainer(t, 1), home: t.TempDir(), log: &lockedLog{}}
	t.Setenv("HOME", p.home)
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	t.Setenv("GIT_CONFIG_GLOBAL", filepath.Join(p.home, ".gitconfig"))
	p.Logger = slog.New(slog.NewTextHandler(p.log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	p.configure(t, true)
	p.dir = p.DesktopService.Config().WorkspaceDir
	if err := os.MkdirAll(p.dir, 0o755); err != nil {
		t.Fatal(err)
	}
	p.h = codeStudioHandlers{server: p.Server, docker: projectTestDocker{p: p}}
	if overSSH {
		p.connectSSH(t)
	}
	t.Cleanup(func() { p.shutdownCodeStudioRuns(20 * time.Second) })
	return p
}

// configure opens the desktop again with or without a network for the container.
func (p *projectTest) configure(t *testing.T, network bool) {
	t.Helper()
	p.Cfg.VirtualDesktop.AllowGeneratedApps = true
	p.Cfg.VirtualDesktop.CodeStudio.Enabled, p.Cfg.VirtualDesktop.CodeStudio.AllowNetwork = true, network
	_ = p.DesktopService.Close()
	svc, err := desktop.NewService(desktop.ConfigFromAuraConfig(p.Cfg))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	mode := "none"
	if network {
		mode = "bridge"
	}
	svc.CodeContainer().SetDockerClient(&fakeServerCodeContainerDocker{
		containers: []desktop.CodeDockerContainer{{ID: "code-1", Names: []string{"/aurago-code-studio"}}},
		inspectByName: map[string]desktop.CodeDockerInspect{
			"code-1": {ID: "code-1", Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: mode},
		}})
	p.DesktopService = svc
}

func (p *projectTest) connectSSH(t *testing.T) {
	fixture := startCodeStudioSSHFixture(t)
	fixture.disk = true
	fixture.exec = func(line string, stdin []byte) (string, uint32) {
		if strings.Contains(line, "uname") {
			return "os=Linux\narch=x86_64\nshell=/bin/sh\nhas=git\n", 0
		}
		result, err := p.run(context.Background(), []string{"sh", "-c", line}, stdin)
		if err != nil {
			t.Errorf("%s: %v", line, err)
		}
		return result.Output, uint32(result.ExitCode)
	}
	fixture.launch = func(line, _ string, channel ssh.Channel) {
		p.mu.Lock()
		p.starts = append(p.starts, line)
		p.mu.Unlock()
		cmd := exec.Command("/bin/sh", "-c", line)
		input, _ := cmd.StdinPipe()
		cmd.Stdout, cmd.Stderr = channel, channel
		if err := cmd.Start(); err != nil {
			t.Error(err)
		}
		go func() { _, _ = io.Copy(input, channel) }()
		_ = cmd.Wait()
		_, _ = channel.SendRequest("exit-status", false, ssh.Marshal(struct{ Status uint32 }{uint32(projectTestExit(cmd))}))
		_ = channel.Close()
	}
	_, remote := newCodeStudioTestSSHBackend(t, fixture, p.dir)
	p.h.remote, p.h.docker = remote, &recordingCodeStudioDockerAPI{}
	store, err := p.h.workspaceStore(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	workspace, err := store.Upsert(t.Context(), "dev1", p.dir, "", nil)
	if err != nil {
		t.Fatal(err)
	}
	p.query = "?ws=" + workspace.ID
}

// run runs a command of the workspace in a real shell.
func (p *projectTest) run(ctx context.Context, argv []string, stdin []byte) (codeStudioExecResult, error) {
	p.mu.Lock()
	after := p.after
	p.mu.Unlock()
	real := slices.Clone(argv)
	for i, arg := range real {
		real[i] = p.real(arg)
	}
	if real[0] == "sh" {
		real[0] = studioGitShell()
	}
	// These tests check what happens, not how fast.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Minute)
	defer cancel()
	result, err := studioGitRunCombined(ctx, exec.CommandContext(ctx, real[0], real[1:]...), nil, stdin)
	if after != nil {
		after(argv)
	}
	return result, err
}

// real turns a path of the container into one of this computer.
func (p *projectTest) real(text string) string {
	if rest, found := strings.CutPrefix(text, codeStudioWorkspaceRoot); found && (rest == "" || rest[0] == '/') {
		return filepath.ToSlash(p.dir) + rest
	}
	return text
}

// post sends a request to a handler and returns the answer, which must have the status.
func (p *projectTest) post(t *testing.T, handler http.HandlerFunc, body map[string]any, status int) map[string]any {
	t.Helper()
	data, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	handler(rec, httptest.NewRequest(http.MethodPost, "/api/code-studio/x"+p.query, bytes.NewReader(data)))
	var answer map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil || rec.Code != status {
		t.Fatalf("%v: got %d, want %d: %s", body, rec.Code, status, rec.Body)
	}
	return answer
}

// refuse expects an error with a code and a text for the user.
func (p *projectTest) refuse(t *testing.T, handler http.HandlerFunc, body map[string]any, status int, code string) string {
	t.Helper()
	answer := p.post(t, handler, body, status)
	text, _ := answer["error"].(string)
	if answer["code"] != code || !strings.HasSuffix(text, ".") {
		t.Fatalf("%v: got %v, want %s", body, answer, code)
	}
	return text
}

// tree lists everything in the workspace except what Git keeps for itself.
func (p *projectTest) tree(t *testing.T) string {
	t.Helper()
	var names []string
	err := filepath.WalkDir(p.dir, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if path == p.dir {
			return nil
		}
		rel, _ := filepath.Rel(p.dir, path)
		if rel = filepath.ToSlash(rel); entry.IsDir() {
			rel += "/"
		}
		names = append(names, rel)
		if entry.Name() == ".git" {
			return filepath.SkipDir
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return strings.Join(names, " ")
}

func (p *projectTest) write(t *testing.T, name, content string) {
	t.Helper()
	path := filepath.Join(p.dir, filepath.FromSlash(name))
	if err := errors.Join(os.MkdirAll(filepath.Dir(path), 0o755), os.WriteFile(path, []byte(content), 0o644)); err != nil {
		t.Fatal(err)
	}
}

// projectTestDocker is the container of a projectTest.
type projectTestDocker struct {
	fakeCodeStudioDockerAPI
	p *projectTest
}

func (d projectTestDocker) Exec(ctx context.Context, id string, argv []string, limit time.Duration) (codeStudioExecResult, error) {
	return d.ExecWithStdin(ctx, id, argv, nil, limit)
}

func (d projectTestDocker) ExecWithStdin(ctx context.Context, _ string, argv []string, stdin []byte, _ time.Duration) (codeStudioExecResult, error) {
	result, err := d.p.run(ctx, argv, stdin)
	result.Output = strings.ReplaceAll(result.Output, filepath.ToSlash(d.p.dir), codeStudioWorkspaceRoot)
	return result, err
}

func (d projectTestDocker) StartProcess(_ context.Context, _ string, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	output, writer, err := os.Pipe()
	if err != nil {
		return nil, err
	}
	d.p.mu.Lock()
	d.p.starts = append(d.p.starts, strings.Join(spec.Argv, " "))
	d.p.mu.Unlock()
	cmd := exec.Command(studioGitShell(), spec.Argv[1:]...)
	cmd.Dir = d.p.real(spec.Cwd)
	cmd.Env = os.Environ()
	for _, entry := range codeStudioProcessEnv(spec) {
		name, value, _ := strings.Cut(entry, "=")
		cmd.Env = append(cmd.Env, name+"="+d.p.real(value))
	}
	cmd.Stdout, cmd.Stderr = writer, writer
	if err := errors.Join(cmd.Start(), writer.Close()); err != nil {
		return nil, err
	}
	process := &projectTestProcess{Reader: output, output: output, over: make(chan struct{})}
	go func() {
		_ = cmd.Wait()
		process.code = projectTestExit(cmd)
		close(process.over)
	}()
	return process, nil
}

func (d projectTestDocker) EndProcesses(ctx context.Context, _ string, request codeStudioEndRequest) (codeStudioLeft, error) {
	if request.Mode == codeStudioEndSweep {
		return codeStudioLeft{}, nil // without a container it would end the programs of other tests
	}
	argv := request.argv()
	d.p.mu.Lock()
	if d.p.hard {
		argv[2] = strings.Replace(argv[2], "\nsend TERM\n", "\nsend KILL\n", 1)
	}
	d.p.mu.Unlock()
	output, err := exec.CommandContext(ctx, studioGitShell(), argv[1:]...).Output()
	if left, ok := parseCodeStudioEndGroup(string(output)); ok {
		return left, nil
	}
	return codeStudioLeft{}, errors.Join(err, errors.New("no count"))
}

// projectTestProcess is a program with one stream for its output, like a terminal.
type projectTestProcess struct {
	io.Reader
	output *os.File
	over   chan struct{}
	code   int
}

func (p *projectTestProcess) Write(data []byte) (int, error)         { return len(data), nil }
func (p *projectTestProcess) Close() error                           { return p.output.Close() }
func (p *projectTestProcess) CloseWrite() error                      { return nil }
func (p *projectTestProcess) Resize(context.Context, int, int) error { return nil }
func (p *projectTestProcess) Stderr() io.Reader                      { return nil }
func (p *projectTestProcess) Wait(ctx context.Context) (*int, error) {
	select {
	case <-p.over:
		return &p.code, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func projectTestExit(cmd *exec.Cmd) int {
	if code := cmd.ProcessState.ExitCode(); code >= 0 {
		return code
	}
	return codeStudioKilledExit // by a signal
}
