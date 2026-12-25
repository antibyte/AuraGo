package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/security"
)

// A setting, a logout or a revoked token takes the right away while a route works, and the page
// is still there.

// requestTest is a workspace with a login and a repository. Its program waits in the middle of
// a request.
type requestTest struct {
	*codeStudioKeepBench
	cookie         *http.Cookie
	token, tokenID string
	bearer         bool   // the page uses the token
	pid, goOn      string // files: the program has begun, and may go on
	git            func(args ...string) string
	hash           string // of a second commit
}

func newRequestTest(t *testing.T, overSSH bool) *requestTest {
	t.Helper()
	b := &requestTest{codeStudioKeepBench: newCodeStudioKeepBench(t, overSSH)}
	if docker, ok := b.handlers.docker.(realContainer); ok {
		b.handlers.docker = dockerLike{docker}
	}
	h := b.handlers
	for path, handler := range map[string]http.HandlerFunc{"exec": h.handleExec, "search": h.handleSearch, "projects": h.handleProjects, "upload": h.handleUpload,
		"directory": h.handleDirectory, "git/status": h.handleGitStatus, "git/diff": h.handleGitDiff, "git/log": h.handleGitLog, "git/graph": h.handleGitGraph,
		"git/blame": h.handleGitBlame, "git/show": h.handleGitShow, "git/checkout": h.handleGitCheckout, "git/fetch": h.handleGitFetch, "git/sync": h.handleGitSync,
		"git/operation": h.handleGitOperation, "git/commit": h.handleGitCommit, "git/stage": h.handleGitStage, "git/stash": h.handleGitStash,
		"git/branch": h.handleGitBranch, "git/tag": h.handleGitTag, "checkpoints/{id}/restore": h.handleCheckpointRestore, "debug/source": h.handleDebugSource} {
		b.route(path, handler)
	}
	b.git = studioGitStart(t, b.root)
	studioPut(t, b.root, "a", "src/b", "src/c/d")
	b.git("add", "-A")
	b.git("commit", "-q", "-m", "one")
	b.git("checkout", "-q", "-b", "other")
	studioPut(t, b.root, "e")
	b.git("add", "-A")
	b.git("commit", "-q", "-m", "two")
	b.hash = strings.TrimSpace(b.git("rev-parse", "HEAD"))
	b.git("checkout", "-q", "main")
	b.git("clone", "-q", "--bare", b.root, filepath.Join(filepath.Dir(b.root), "origin.git"))
	b.git("remote", "add", "origin", filepath.Join(filepath.Dir(b.root), "origin.git"))
	b.git("fetch", "-q", "origin")
	b.git("branch", "-q", "--set-upstream-to=origin/main", "main")

	vault, err := security.NewVault(strings.Repeat("d", 64), filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	s := b.server
	if s.TokenManager, err = security.NewTokenManager(vault, filepath.Join(t.TempDir(), "tokens.bin")); err != nil {
		t.Fatal(err)
	}
	token, meta, err := s.TokenManager.Create("studio", []string{desktopScopeAdmin}, nil)
	if err != nil {
		t.Fatal(err)
	}
	b.token, b.tokenID = token, meta.ID
	if err := os.MkdirAll(s.Cfg.Directories.DataDir, 0o700); err != nil { // for the revoked sessions
		t.Fatal(err)
	}
	configureServer(s, func(cfg *config.Config) {
		cfg.Auth.Enabled, cfg.Auth.SessionSecret = true, strings.Repeat("s", 32)
	})
	b.cookie = &http.Cookie{Name: sessionCookieName, Value: createSessionValue(s.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour))}
	return b
}

// wait lets a program wait when one of its arguments is that.
func (b *requestTest) wait(program, argument string) {
	b.t.Helper()
	folder := b.t.TempDir()
	b.pid, b.goOn = filepath.Join(folder, "pid"), filepath.Join(folder, "go")
	b.t.Setenv("WAIT_PID", b.pid)
	b.t.Setenv("WAIT_GO", b.goOn)
	standIn(b.t, program, `case " $* " in *'`+argument+`'*)
  if [ ! -e "$WAIT_PID" ]; then
    echo $$ >"$WAIT_PID"
    while [ ! -e "$WAIT_GO" ]; do sleep 0.02; done
  fi ;;
esac
exec '`+must(exec.LookPath(program))+`' "$@"`)
	b.t.Cleanup(func() {
		_ = os.WriteFile(b.goOn, nil, 0o600)
		if _, err := os.Stat(b.pid); err == nil {
			waitForStudioProgram(b.t, b.pid)
		}
	})
}

func must(value string, err error) string {
	if err != nil {
		panic(err)
	}
	return value
}

func (b *requestTest) request(method, path string, body any, bearer bool) *http.Request {
	payload, _ := json.Marshal(body)
	r := httptest.NewRequest(method, "/api/code-studio/"+path, strings.NewReader(string(payload)))
	r.Header.Set(codeStudioWorkspaceHeader, b.one)
	if bearer {
		r.Header.Set("Authorization", "Bearer "+b.token)
	} else {
		r.AddCookie(b.cookie)
	}
	return r
}

type requestTestEvent struct {
	name, code string
	status     int
	bearer     bool
	login      bool // takes the login away, no setting
	happen     func(b *requestTest)
}

var requestTestEvents = []requestTestEvent{
	{name: "desktop read-only", status: http.StatusForbidden, code: "desktop_readonly",
		happen: func(b *requestTest) {
			configureServer(b.server, func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })
		}},
	{name: "Docker read-only", status: http.StatusForbidden, code: "docker_readonly",
		happen: func(b *requestTest) {
			configureServer(b.server, func(cfg *config.Config) { cfg.Docker.ReadOnly = true })
		}},
	{name: "Code Studio off", status: http.StatusForbidden, code: "code_studio_disabled",
		happen: func(b *requestTest) {
			configureServer(b.server, func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = false })
		}},
	{name: "logout", status: http.StatusUnauthorized, code: "unauthorized", login: true,
		happen: func(b *requestTest) {
			r := httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
			r.AddCookie(b.cookie)
			if !revokeRequestSession(b.server, r) {
				b.t.Error("the session was not revoked")
			}
		}},
	{name: "token revoked", status: http.StatusUnauthorized, code: "unauthorized", bearer: true, login: true,
		happen: func(b *requestTest) {
			if err := b.server.TokenManager.Delete(b.tokenID); err != nil {
				b.t.Error(err)
			}
		}},
}

// requestTestRoutes are the routes that can take long, with the program they wait for.
var requestTestRoutes = []struct {
	name, program, argument string
	method, path            string
	body                    func(b *requestTest) any
	reads                   bool // also in a read-only desktop
	long                    bool // beginCodeStudioReading
	finishes                bool // comes to its end without the login
	unchanged               bool // nothing can have changed yet, although it is there to change something
	before                  func(b *requestTest)
}{
	{name: "list of all files", program: "find", method: "GET", path: "files/list?path=/workspace/src", reads: true, long: true},
	{name: "folder as ZIP", program: "tar", method: "GET", path: "download?path=/workspace/src", reads: true, long: true},
	{name: "search", program: "grep", argument: " needle ", method: "GET", path: "search?q=needle", reads: true},
	{name: "status", program: "git", argument: " status ", method: "GET", path: "git/status", reads: true},
	{name: "log", program: "git", argument: " log ", method: "GET", path: "git/log", reads: true},
	{name: "graph", program: "git", argument: " log ", method: "GET", path: "git/graph", reads: true},
	{name: "blame", program: "git", argument: " blame ", method: "GET", path: "git/blame?path=/workspace/a", reads: true},
	{name: "copy", program: "cp", method: "POST", path: "file/copy", unchanged: true,
		body: func(*requestTest) any {
			return map[string]any{"path": "/workspace/src", "new_path": "/workspace/copy"}
		}},
	{name: "checkout", program: "git", argument: " switch ", method: "POST", path: "git/checkout", finishes: true,
		body: func(b *requestTest) any { return map[string]any{"hash": b.hash} }},
	{name: "fetch", program: "git", argument: " fetch ", method: "POST", path: "git/fetch", body: func(*requestTest) any { return map[string]any{} }},
	{name: "sync", program: "git", argument: " fetch ", method: "POST", path: "git/sync",
		body: func(*requestTest) any { return map[string]any{"action": "fetch", "remote": "origin"} }},
	{name: "pull", program: "git", argument: " --ff-only ", method: "POST", path: "git/sync", finishes: true,
		before: func(b *requestTest) {
			b.git("push", "-q", "origin", b.hash+":refs/heads/main")
			b.git("update-ref", "refs/remotes/origin/main", "main")
		},
		body: func(b *requestTest) any {
			return map[string]any{"action": "pull", "remote": "origin", "branch": "main", "upstream": "origin/main", "head": strings.TrimSpace(b.git("rev-parse", "main"))}
		}},
	{name: "merge", program: "git", argument: " merge ", method: "POST", path: "git/operation", finishes: true,
		body: func(b *requestTest) any {
			return map[string]any{"kind": "merge", "action": "start", "ref": "other", "head": strings.TrimSpace(b.git("rev-parse", "main"))}
		}},
	{name: "stage", program: "git", argument: " add ", method: "POST", path: "git/stage",
		before: func(b *requestTest) { studioPut(b.t, b.root, "f") },
		body:   func(*requestTest) any { return map[string]any{"paths": []string{"f"}} }},
	{name: "commit", program: "git", argument: " commit ", method: "POST", path: "git/commit",
		before: func(b *requestTest) { studioPut(b.t, b.root, "f"); b.git("add", "f") },
		body:   func(*requestTest) any { return map[string]any{"message": "three"} }},
	{name: "stash", program: "git", argument: " stash ", method: "POST", path: "git/stash",
		before: func(b *requestTest) { studioPut(b.t, b.root, "src/a"); b.git("add", "src/a") },
		body:   func(*requestTest) any { return map[string]any{"action": "save", "message": "m"} }},
	{name: "command", program: "date", argument: " +waits ", method: "POST", path: "exec",
		body: func(*requestTest) any { return map[string]any{"command": "date +waits"} }},
	{name: "project", program: "git", argument: " init ", method: "POST", path: "projects", finishes: true,
		body: func(*requestTest) any {
			return map[string]any{"template": "go-service", "name": "fresh", "dir": "fresh", "git_init": true}
		}},
	{name: "source of a library", program: "head", argument: " -c ", method: "GET", path: "debug/source?session=" + dapTestID(1) + "&path=/etc/os-release", unchanged: true,
		before: func(b *requestTest) {
			r := b.request(http.MethodGet, "debug/source", nil, b.bearer)
			b.debugs(1, b.server.codeStudioAccessOf(r, b.one), "/etc/os-release")
		}},
}

func TestCodeStudioRoutesNameTheRealCause(t *testing.T) {
	for _, route := range requestTestRoutes {
		for _, event := range requestTestEvents {
			for _, transport := range []string{"container", "ssh"} {
				overSSH := transport == "ssh"
				if overSSH && (event.name == "Code Studio off" || event.name == "token revoked") {
					continue // the same way as in the container
				}
				t.Run(route.name+"/"+event.name+"/"+transport, func(t *testing.T) {
					if _, err := os.Stat("code_studio_long_reading.go"); err != nil && route.long && event.login {
						t.Skip("the long readings watch the login in another package")
					}
					b := newRequestTest(t, overSSH)
					b.bearer = event.bearer
					if route.before != nil {
						route.before(b)
					}
					var body any
					if route.body != nil {
						body = route.body(b)
					}
					b.wait(route.program, route.argument)
					rec, done := httptest.NewRecorder(), make(chan struct{})
					go func() {
						defer close(done)
						b.mux.ServeHTTP(rec, b.request(route.method, route.path, body, event.bearer))
					}()
					for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(5 * time.Millisecond) {
						if content, _ := os.ReadFile(b.pid); len(content) > 0 {
							break
						}
						select {
						case <-done:
							t.Fatalf("no program has waited: %d %s", rec.Code, rec.Body)
						default:
						}
						if time.Now().After(deadline) {
							t.Fatal("no program waits")
						}
					}
					event.happen(b)
					ends := true
					switch event.name {
					case "desktop read-only":
						ends = !route.reads || route.long
					case "Docker read-only":
						ends = !overSSH
					case "logout", "token revoked":
						ends = !route.finishes
					}
					if !ends {
						select {
						case <-done:
							t.Fatalf("it has ended: %d %s", rec.Code, rec.Body)
						case <-time.After(3 * codeStudioAccessCheck / 2):
						}
						if err := os.WriteFile(b.goOn, nil, 0o600); err != nil {
							t.Fatal(err)
						}
					}
					select {
					case <-done:
					case <-time.After(15 * time.Second):
						t.Fatal("no answer")
					}
					if !ends {
						if rec.Code/100 != 2 {
							t.Errorf("the answer is %d %s", rec.Code, rec.Body)
						}
						return
					}
					var answer struct {
						Code           string `json:"code"`
						MayHaveChanged bool   `json:"may_have_changed"`
					}
					if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil {
						t.Fatalf("%v in %d %s", err, rec.Code, rec.Body)
					}
					status, code := event.status, event.code
					if event.name == "desktop read-only" && route.reads { // it can be read again at once
						status, code = http.StatusServiceUnavailable, codeStudioInterrupted
					}
					if rec.Code != status || answer.Code != code || answer.MayHaveChanged != (!route.reads && !route.unchanged) {
						t.Errorf("the answer is %d %s, want %d %s", rec.Code, rec.Body, status, code)
					}
				})
			}
		}
	}
}

// A new route cannot be forgotten: whatever is no socket and no page behind a token has to know
// its request.
func TestCodeStudioRoutesKnowTheirRequest(t *testing.T) {
	sockets := []string{"terminal", "lsp", "dap", "runs/{id}/stream"}
	files, err := filepath.Glob("code_studio_*.go")
	if err != nil {
		t.Fatal(err)
	}
	line, count := regexp.MustCompile(`HandleFunc\("/api/code-studio/([^"]+)", *([\w.]+)`), 0
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") || file == "code_studio_preview.go" {
			continue
		}
		source, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		for _, match := range line.FindAllStringSubmatch(string(source), -1) {
			count++
			if known := match[2] == "codeStudioRoute" || match[2] == "codeStudioLongReading"; known == slices.Contains(sockets, match[1]) {
				t.Errorf("%s: %s is registered with %s", file, match[1], match[2])
			}
		}
	}
	if count < 60 {
		t.Errorf("only %d routes were found", count)
	}
}

// An undo goes on without the page and its login. A setting ends it: the file it is at has that
// cause, and nobody tries the others.
func TestCodeStudioUndoEndsWithASetting(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	configureServer(b.server, func(cfg *config.Config) {
		cfg.Auth.Enabled, cfg.Auth.SessionSecret = true, strings.Repeat("s", 32)
	})
	studioMust(t, os.MkdirAll(b.server.Cfg.Directories.DataDir, 0o700))
	undo := &codeStudioUndo{h: b.handlers}
	first, second := &codeStudioUndoRow{}, &codeStudioUndoRow{}
	b.mux.HandleFunc("/api/code-studio/undo-test", codeStudioRoute(func(w http.ResponseWriter, r *http.Request) {
		if !b.handlers.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
			return
		}
		ctx, done, err := b.handlers.toTheEnd(r)
		if err != nil {
			t.Error(err)
			return
		}
		defer done()
		logout := httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
		logout.Header = r.Header
		if !revokeRequestSession(b.server, logout) {
			t.Error("the session was not revoked")
		}
		select {
		case <-r.Context().Done():
		case <-time.After(10 * time.Second):
			t.Error("the request goes on without its login")
		}
		undo.step(ctx, first, func(ctx context.Context, _ *codeStudioUndoRow) error {
			select {
			case <-ctx.Done():
				t.Error("the logout has ended it")
			case <-time.After(3 * codeStudioAccessCheck / 2):
			}
			configureServer(b.server, func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })
			select {
			case <-ctx.Done():
			case <-time.After(10 * time.Second):
				t.Error("it goes on in a read-only desktop")
			}
			return ctx.Err()
		})
		undo.step(ctx, second, func(context.Context, *codeStudioUndoRow) error { t.Error("another step"); return nil })
	}))
	r := httptest.NewRequest(http.MethodPost, "/api/code-studio/undo-test", nil)
	r.Header.Set("Origin", "http://"+r.Host)
	r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: createSessionValue(strings.Repeat("s", 32), time.Now().Add(time.Hour))})
	b.mux.ServeHTTP(httptest.NewRecorder(), r)
	if first.code != "desktop_readonly" || second.code != "skipped" {
		t.Errorf("the files have the codes %q and %q", first.code, second.code)
	}
}

// The gate does not note an access while the desktop is off, because the handler says that itself.
// When the desktop comes back before that, a step to the end has nothing to watch and must not begin.
func TestCodeStudioStepNeedsAnAdmittedRequest(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	configureServer(b.server, func(cfg *config.Config) { cfg.VirtualDesktop.Enabled = false })
	codeStudioRoute(func(_ http.ResponseWriter, r *http.Request) {
		b.server.admitCodeStudioRequest(r, desktopWrite)
		configureServer(b.server, func(cfg *config.Config) { cfg.VirtualDesktop.Enabled = true })
		ctx, done, err := b.handlers.toTheEnd(r)
		if done != nil {
			defer done()
			<-time.After(2 * codeStudioAccessCheck) // the watcher asks for the access
		}
		if coded := codeStudioAnswerTo(err); ctx != nil || coded.Code != codeStudioInterrupted {
			t.Errorf("the step began, or its error is %v", err)
		}
	})(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/api/code-studio/undo-test", nil))
}
