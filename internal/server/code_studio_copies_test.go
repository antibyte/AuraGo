package server

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"

	"aurago/internal/config"
)

// A program whose start gets no answer can run all the same, and a copy that breaks off
// leaves a hidden folder. Neither of them may stay.

func TestCodeStudioMayRun(t *testing.T) {
	coded := func(code string) error { return &codeStudioRemoteError{Code: code} }
	for err, want := range map[error]bool{
		nil:                            false,
		errors.New("anything"):         true,
		context.Canceled:               true,
		errCodeStudioSSHSilent:         true,
		coded("start_refused"):         true,
		coded("start_timeout"):         true,
		coded("canceled"):              true,
		coded("ssh_connection_lost"):   true,
		coded("command_not_found"):     false,
		coded("container_not_running"): false,
		coded("ssh_sessions_busy"):     false,
		coded("docker_readonly"):       false,
		codeStudioStrayError{io.EOF}:   true,
		codeStudioSSHSessionOpenError{errCodeStudioSSHSilent}: false,
	} {
		if got := codeStudioMayRun(err); got != want {
			t.Errorf("%v: %v", err, got)
		}
	}
}

// lostStart is a container that starts a program and does not say so: the answer comes too
// late or not at all. late is when the program begins.
type lostStart struct {
	realContainer
	lose func(argv []string) bool
	late time.Duration
	ends *atomic.Int32
}

func (c lostStart) StartProcess(ctx context.Context, id string, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	if !c.lose(spec.Argv) {
		return c.realContainer.StartProcess(ctx, id, spec)
	}
	start := func() {
		if p, err := c.realContainer.StartProcess(context.WithoutCancel(ctx), id, spec); err == nil {
			real := p.(*realProcess) // Docker reads the output of a program without a client
			go func() { _, _ = io.Copy(io.Discard, real.output) }()
			go func() { _, _ = io.Copy(io.Discard, real.complaints); _ = real.cmd.Wait() }()
		}
	}
	if c.late > 0 {
		time.AfterFunc(c.late, start)
	} else {
		start()
		time.Sleep(200 * time.Millisecond)
	}
	return nil, codeStudioRefusedStart(codeStudioCodeStartTimeout, "The program did not start in time.", "", context.DeadlineExceeded)
}

func (c lostStart) EndProcesses(ctx context.Context, id string, request codeStudioEndRequest) (codeStudioLeft, error) {
	c.ends.Add(1)
	return c.realContainer.EndProcesses(ctx, id, request)
}

// studioRest returns the first hidden folder of a copy.
func studioRest(root string) (rest string) {
	_ = filepath.WalkDir(root, func(path string, _ os.DirEntry, _ error) error {
		if rest == "" && strings.Contains(path, codeStudioCopyFolder) {
			rest = path
		}
		return nil
	})
	return rest
}

func (b *codeStudioKeepBench) noted() (count int) {
	b.t.Helper()
	store, err := b.handlers.workspaceStore(b.t.Context())
	if err == nil {
		err = store.db.QueryRow(`SELECT COUNT(*) FROM code_studio_copies`).Scan(&count)
	}
	if err != nil {
		b.t.Fatal(err)
	}
	return count
}

// allGone waits until no hidden folder and no note of one is left.
func (b *codeStudioKeepBench) allGone() {
	b.t.Helper()
	for deadline := time.Now().Add(20 * time.Second); studioRest(b.root) != "" || b.noted() != 0; time.Sleep(20 * time.Millisecond) {
		if time.Now().After(deadline) {
			b.t.Fatalf("there is still %q, and %d copies are noted", studioRest(b.root), b.noted())
		}
	}
}

// use lets the workspace do something else.
func (b *codeStudioKeepBench) use() {
	b.t.Helper()
	if answer := b.send(b.one, http.MethodGet, "files/list?path=/workspace", nil); answer.Code != http.StatusOK {
		b.t.Fatalf("the list of files: %d %s", answer.Code, answer.Body)
	}
}

func lookAgainSoon(t *testing.T, after time.Duration) {
	before := codeStudioCopyAgain
	codeStudioCopyAgain = after
	t.Cleanup(func() { codeStudioCopyAgain = before })
}

func TestCodeStudioCopyWhoseStartIsLost(t *testing.T) {
	for _, tc := range []struct {
		name string
		late time.Duration
	}{{"it runs", 0}, {"it begins after the look", 1500 * time.Millisecond}} {
		t.Run(tc.name, func(t *testing.T) {
			b := newCodeStudioKeepBench(t, false)
			lookAgainSoon(t, 2500*time.Millisecond)
			studioPut(t, b.root, "src/a", "src/b/c")
			pid := filepath.Join(t.TempDir(), "pid")
			t.Setenv("PID", pid)
			standIn(t, "cp", `real "$@"; echo $$ >"$PID"; exec sleep 300`)
			h, ends := b.handlers, &atomic.Int32{}
			h.docker = lostStart{b.handlers.docker.(realContainer), func(argv []string) bool {
				return strings.Contains(strings.Join(argv, " "), "aurago-copy copy")
			}, tc.late, ends}
			mux := http.NewServeMux()
			mux.HandleFunc("/api/code-studio/file/copy", codeStudioRoute(h.handleFileCopy))
			b.mux = mux
			answer := b.copy("/workspace/src", "/workspace/new/copy", false, http.StatusConflict, codeStudioCodeStartTimeout)
			if ends.Load() == 0 || len(answer.Left) != 0 {
				t.Errorf("the end was asked for %d times, %+v", ends.Load(), answer)
			}
			if tc.late == 0 {
				waitForStudioProgram(t, pid)
				if rest := studioRest(b.root); rest != "" {
					t.Errorf("there is still %q", rest)
				}
			} else {
				waitCodeStudioLSP(t, "the late program", func() bool { _, err := os.Stat(pid); return err == nil })
			}
			b.allGone()
			waitForStudioProgram(t, pid)
			if _, err := os.Lstat(filepath.Join(b.root, "new")); err == nil {
				t.Error("there is a copy")
			}
		})
	}
}

// deafConn is a connection whose answers stop after some reads.
type deafConn struct {
	net.Conn
	left *atomic.Int32 // reads until then; negative: all
	open chan struct{}
}

func (c deafConn) Read(p []byte) (int, error) {
	n, err := c.Conn.Read(p)
	for {
		switch left := c.left.Load(); {
		case left < 0:
			return n, err
		case left == 0:
			<-c.open
			return n, err
		case c.left.CompareAndSwap(left, left-1):
			return n, err
		}
	}
}

// deafHost returns handlers whose first connection to the host can become deaf: a session
// still opens, and nothing after that arrives here.
func (b *codeStudioKeepBench) deafHost() (h codeStudioHandlers, deaf func()) {
	b.t.Helper()
	left, open, dials := &atomic.Int32{}, make(chan struct{}), &atomic.Int32{}
	left.Store(-1)
	remote := newCodeStudioRemote(func(_ context.Context, id, _ string) (*ssh.Client, codeStudioSSHTarget, error) {
		target := codeStudioSSHTarget{DeviceID: id, Name: "deaf", Host: b.fixture.host, Port: b.fixture.port, User: b.fixture.user}
		raw, err := net.Dial("tcp", b.fixture.addr)
		if err != nil {
			return nil, target, err
		}
		if dials.Add(1) == 1 {
			raw = deafConn{raw, left, open}
		}
		conn, chans, reqs, err := ssh.NewClientConn(raw, b.fixture.addr, &ssh.ClientConfig{User: b.fixture.user,
			Auth: []ssh.AuthMethod{ssh.Password(b.fixture.password)}, HostKeyCallback: ssh.FixedHostKey(b.fixture.hostKey)})
		if err != nil {
			return nil, target, err
		}
		return ssh.NewClient(conn, chans, reqs), target, nil
	}, slog.Default())
	remote.pool.patience = time.Second
	b.t.Cleanup(func() { close(open); remote.pool.closeAll() })
	h = b.handlers
	h.remote = remote
	if _, err := remote.pool.get(b.t.Context(), "dev1", ""); err != nil {
		b.t.Fatal(err)
	}
	return h, func() { left.Store(1) }
}

func TestCodeStudioCopyOnASilentHost(t *testing.T) {
	b := newCodeStudioKeepBench(t, true)
	lookAgainSoon(t, 2*time.Second)
	studioPut(t, b.root, "src/a", "src/b/c")
	pid := filepath.Join(t.TempDir(), "pid")
	t.Setenv("PID", pid)
	standIn(t, "cp", `echo $$ >"$PID"; exec sleep 100`)
	h, deaf := b.deafHost()
	backend, err := h.codeStudioBackendByID(t.Context(), b.one)
	if err != nil {
		t.Fatal(err)
	}
	deaf()
	result, err := h.copyCodeStudioFile(t.Context(), backend.(codeStudioStreamBackend), "/workspace/src", "/workspace/copy", false)
	if !errors.Is(err, errCodeStudioSSHSilent) || len(result.Left) != 0 {
		t.Fatalf("the copy has ended with %v, %+v", err, result)
	}
	waitForStudioProgram(t, pid)
	b.allGone()
	if _, err := os.Lstat(filepath.Join(b.root, "copy")); err == nil {
		t.Error("there is a copy")
	}
}

// Other programs that nobody owns when the answer to their start is missing.
func TestCodeStudioProgramsWhoseStartIsLost(t *testing.T) {
	t.Run("container", func(t *testing.T) {
		for name, start := range map[string]func(b *codeStudioLocalBackend) error{
			"download": func(b *codeStudioLocalBackend) error {
				_, err := b.OpenDownload(t.Context(), "/workspace/a")
				return err
			},
			"port": func(b *codeStudioLocalBackend) error { _, err := b.DialPort(t.Context(), 8080); return err },
		} {
			t.Run(name, func(t *testing.T) {
				b := newCodeStudioKeepBench(t, false)
				studioPut(t, b.root, "a")
				pid := filepath.Join(t.TempDir(), "pid")
				t.Setenv("PID", pid)
				standIn(t, "python3", `echo $$ >"$PID"; exec sleep 300`)
				h := b.handlers
				h.docker = lostStart{b.handlers.docker.(realContainer), func([]string) bool { return true }, 0, &atomic.Int32{}}
				backend, err := h.codeStudioBackendByID(t.Context(), codeStudioLocalWorkspaceID)
				if err != nil {
					t.Fatal(err)
				}
				if err := start(backend.(*codeStudioLocalBackend)); err == nil {
					t.Fatal("it has started")
				}
				waitForStudioProgram(t, pid)
			})
		}
	})
	t.Run("language server on a silent host", func(t *testing.T) {
		b := newCodeStudioKeepBench(t, true)
		pid := filepath.Join(t.TempDir(), "pid")
		t.Setenv("PID", pid)
		standIn(t, "sleep", `echo $$ >"$PID"; exec "$0.real" 300`)
		real, err := os.ReadFile("/bin/sleep")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(strings.Split(os.Getenv("PATH"), ":")[0], "sleep.real"), real, 0o755); err != nil {
			t.Fatal(err)
		}
		h, deaf := b.deafHost()
		backend, err := h.codeStudioBackendByID(t.Context(), b.one)
		if err != nil {
			t.Fatal(err)
		}
		host := &codeStudioRemoteLSPHost{backend: backend, info: backend.Info()}
		deaf()
		if _, _, err := host.Start(t.Context(), []string{"sleep", "300"}, strings.Repeat("a", 32), nil); !errors.Is(err, errCodeStudioSSHSilent) {
			t.Fatalf("the start has ended with %v", err)
		}
		waitCodeStudioLSP(t, "the program", func() bool { content, _ := os.ReadFile(pid); return len(content) > 0 })
		waitForStudioProgram(t, pid)
	})
}

// What an earlier AuraGo has left goes with the first use of the workspace, wherever it is.
// What nobody has noted stays, and so does the folder of a copy that is on its way.
func TestCodeStudioCopiesOfAnEarlierAuraGo(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		note := func(workspace, folder string) string {
			tag, err := newCodeStudioProcessTag(codeStudioProcessDAP)
			if err != nil {
				t.Fatal(err)
			}
			tag.Boot = strings.Repeat("0", 32)
			store, err := b.handlers.workspaceStore(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			place := workspace
			if workspace == codeStudioLocalWorkspaceID {
				place += " " + b.server.Cfg.VirtualDesktop.WorkspaceDir
			}
			if _, err := store.db.Exec(`INSERT INTO code_studio_copies (program, workspace, place, folder, created_at) VALUES (?, ?, ?, ?, '')`,
				tag.String(), workspace, place, folder); err != nil {
				t.Fatal(err)
			}
			return codeStudioCopyFolder + tag.Nonce
		}
		deep, none, other := note(b.one, "one/two"), note(b.one, "gone"), note("ssh_other", "one")
		studioPut(t, b.root, "one/two/"+deep+"/copy/closed/x", "one/"+other+"/copy", "one/keep", "src/a")
		if err := os.Chmod(filepath.Join(b.root, "one/two", deep, "copy/closed"), 0o555); err != nil {
			t.Fatal(err)
		}
		_ = none
		configureServer(b.server, func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })
		b.use()
		time.Sleep(200 * time.Millisecond)
		if studioRest(filepath.Join(b.root, "one/two")) == "" {
			t.Error("a read-only desktop has removed something")
		}
		configureServer(b.server, func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = false })
		for _, rest := range b.server.codeStudioCopies.open {
			rest.next = time.Time{}
		}

		begun := filepath.Join(t.TempDir(), "begun")
		t.Setenv("BEGUN", begun)
		standIn(t, "cp", `echo x >"$BEGUN"; while [ -s "$BEGUN" ]; do sleep 0.05; done; real "$@"`)
		done := make(chan *httptest.ResponseRecorder)
		go func() {
			done <- b.send(b.one, http.MethodPost, "file/copy", map[string]any{"path": "/workspace/src", "new_path": "/workspace/copy"})
		}()
		waitCodeStudioLSP(t, "the copy", func() bool { content, _ := os.ReadFile(begun); return len(content) > 0 })
		waitCodeStudioLSP(t, "the end of the old rest", func() bool { return studioRest(filepath.Join(b.root, "one/two")) == "" })
		for range 3 {
			b.use()
		}
		if err := os.WriteFile(begun, nil, 0o600); err != nil {
			t.Fatal(err)
		}
		if answer := <-done; answer.Code != http.StatusOK {
			t.Errorf("the copy: %d %s", answer.Code, answer.Body)
		}
		waitCodeStudioLSP(t, "the notes", func() bool { return b.noted() == 1 })
		sameNames(t, studioNamesBelow(t, b.root), "one", "one/two", "one/keep", "one/"+other, "one/"+other+"/copy", "src", "src/a", "copy", "copy/a")
		store, err := b.handlers.workspaceStore(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		b.server.codeStudioCopies.forgetWorkspace(t.Context(), store, "ssh_other")
		if b.noted() != 0 {
			t.Error("the note of a deleted workspace is still there")
		}
	})
}

// A setting ends a copy and forbids to look behind it. The answer names the setting and the
// folder that nobody could look for, and that happens as soon as it is allowed again.
func TestCodeStudioCopyWhenDockerBecomesReadOnly(t *testing.T) {
	b := newCodeStudioKeepBench(t, false)
	lookAgainSoon(t, 10*time.Millisecond)
	studioPut(t, b.root, "src/a")
	pid := filepath.Join(t.TempDir(), "pid")
	t.Setenv("PID", pid)
	standIn(t, "cp", `real "$@"; echo $$ >"$PID"; exec sleep 300`)
	go func() {
		for content := []byte(nil); len(content) == 0; time.Sleep(20 * time.Millisecond) {
			content, _ = os.ReadFile(pid)
		}
		configureServer(b.server, func(cfg *config.Config) { cfg.Docker.ReadOnly = true })
	}()
	answer := b.copy("/workspace/src", "/workspace/copy", false, http.StatusForbidden, "docker_readonly")
	waitForStudioProgram(t, pid)
	if len(answer.Left) != 1 || !strings.HasPrefix(answer.Left[0], "/workspace/"+codeStudioCopyFolder) || b.noted() != 1 {
		t.Errorf("the answer names %q, and %d are noted", answer.Left, b.noted())
	}
	configureServer(b.server, func(cfg *config.Config) { cfg.Docker.ReadOnly = false })
	time.Sleep(50 * time.Millisecond)
	b.use()
	b.allGone()
}

// dockerLike does what Docker does with a command whose request ends: the command goes on.
type dockerLike struct{ realContainer }

func (c dockerLike) Exec(ctx context.Context, id string, argv []string, limit time.Duration) (codeStudioExecResult, error) {
	return c.ExecWithStdin(ctx, id, argv, nil, limit)
}

func (c dockerLike) ExecWithStdin(ctx context.Context, id string, argv []string, input []byte, limit time.Duration) (codeStudioExecResult, error) {
	type answer struct {
		result codeStudioExecResult
		err    error
	}
	done := make(chan answer, 1)
	go func() {
		result, err := c.realContainer.ExecWithStdin(context.WithoutCancel(ctx), id, argv, input, limit)
		done <- answer{result, err}
	}()
	select {
	case a := <-done:
		return a.result, a.err
	case <-ctx.Done():
		return codeStudioExecResult{ExitCode: -1}, ctx.Err()
	}
}

// A command of the page ends with its request, also when Docker or the SSH server lets it go on.
func TestCodeStudioExecEndsWithItsRequest(t *testing.T) {
	const body = `{"command":"echo $$ >\"$PID\"; exec sleep 300"}`
	pidFile := func(t *testing.T) string {
		pid := filepath.Join(t.TempDir(), "pid")
		t.Setenv("PID", pid)
		return pid
	}
	begun := func(t *testing.T, pid string) {
		waitCodeStudioLSP(t, "the command", func() bool { content, _ := os.ReadFile(pid); return len(content) > 0 })
	}
	t.Run("container", func(t *testing.T) {
		b, pid := newCodeStudioKeepBench(t, false), pidFile(t)
		h := b.handlers
		h.docker = dockerLike{b.handlers.docker.(realContainer)}
		ctx, leave := context.WithCancel(t.Context())
		done := make(chan struct{})
		go func() {
			defer close(done)
			h.handleExec(httptest.NewRecorder(), httptest.NewRequestWithContext(ctx, http.MethodPost, "/api/code-studio/exec", strings.NewReader(body)))
		}()
		begun(t, pid)
		leave()
		<-done
		waitForStudioProgram(t, pid)
	})
	t.Run("silent host", func(t *testing.T) {
		b, pid := newCodeStudioKeepBench(t, true), pidFile(t)
		h, deaf := b.deafHost()
		deaf()
		answer := httptest.NewRecorder()
		h.handleExec(answer, httptest.NewRequest(http.MethodPost, "/api/code-studio/exec?ws="+b.one, strings.NewReader(body)))
		if answer.Code == http.StatusOK {
			t.Errorf("the answer is %s", answer.Body)
		}
		begun(t, pid)
		waitForStudioProgram(t, pid)
	})
}
