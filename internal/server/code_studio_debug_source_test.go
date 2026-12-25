package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
)

type debugSourceAnswer struct {
	codeStudioDebugSource
	Error, Code string
	Size, Limit int64
}

func debugSourcePath(session int, path string) string {
	return "debug/source?session=" + dapTestID(session) + "&path=" + url.QueryEscape(path)
}

// ---- With a page and an adapter ----

func (env *dapTestServer) sources(source func(x *processTestExec, path string)) {
	env.mu.Lock()
	defer env.mu.Unlock()
	env.source = source
}

// readSource asks for a file as the page does. ws is the workspace, "" for the container.
func (env *dapTestServer) readSource(t *testing.T, header http.Header, ws string, session int, path string) (int, debugSourceAnswer) {
	t.Helper()
	r := httptest.NewRequest(http.MethodGet, "/api/code-studio/"+debugSourcePath(session, path), nil)
	for name, values := range header {
		r.Header[name] = values
	}
	r.Header.Set(codeStudioWorkspaceHeader, ws)
	rec := httptest.NewRecorder()
	codeStudioRoute(env.handler.handleDebugSource)(rec, r)
	var answer debugSourceAnswer
	if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("answer %d %s: %v", rec.Code, rec.Body, err)
	}
	return rec.Code, answer
}

// sourceRecord is what the program prints for a file.
func sourceRecord(real, content string) string {
	return fmt.Sprintf("//source\x00%d\x00%s\x00%s", len(content), real, content)
}

func TestCodeStudioDebugSourceOfAPage(t *testing.T) {
	const lib, content = "/usr/local/go/src/net/http/server.go", "package http\n\nfunc Serve() {}\n"
	a := newDAPTestAccess(t, false, time.Hour)
	read := make(chan string, 10)
	a.env.sources(func(x *processTestExec, path string) {
		read <- path
		x.send(1, sourceRecord(path, content))
		a.env.engine.finish(x, 0)
	})
	cookie := a.env.header
	refused := func(what string, header http.Header, ws string, session int, path string, status int, code string) {
		t.Helper()
		if got, answer := a.env.readSource(t, header, ws, session, path); got != status || (answer.Code != code && answer.Error != code) || answer.Error == "" || answer.Content != "" || len(read) > 0 {
			t.Errorf("%s: %d %+v, %d files were read, want %d %s", what, got, answer, len(read), status, code)
		}
	}
	refused("nobody has named it", cookie, "", 1, lib, http.StatusNotFound, "debug_source_unknown")

	// The page sets a breakpoint there, and js-debug repeats the path.
	ask := `{"seq":3,"type":"request","command":"setBreakpoints","arguments":{"source":{"path":"` + lib + `"},"breakpoints":[{"line":3}]}}`
	answer := `{"seq":20,"type":"response","request_seq":3,"command":"setBreakpoints","success":true,"body":{"breakpoints":[{"id":1,"verified":true,"source":{"path":"` + lib + `"}}]}}`
	changed := `{"seq":21,"type":"event","event":"breakpoint","body":{"reason":"changed","breakpoint":{"id":1,"verified":true,"source":{"path":"` + lib + `"}}}}`
	a.root.send(t, ask)
	a.toRoot.requireNext(t, ask)
	for _, raw := range []string{answer, changed} {
		a.toRoot.send(raw)
		a.root.requireNext(t, raw)
	}
	refused("only the page has named it", cookie, "", 1, lib, http.StatusNotFound, "debug_source_unknown")

	// The process of the program stops there. Its session adds to that of the program.
	stopped := dapTestFrames(4, lib, "/workspace/main.go")
	a.toChild.send(stopped)
	a.child.requireNext(t, stopped)
	if status, answer := a.env.readSource(t, cookie, "", 1, lib); status != http.StatusOK || answer.Path != lib || answer.Content != content || answer.Truncated {
		t.Errorf("the source of the library = %d %+v", status, answer)
	}
	if path := <-read; path != lib {
		t.Errorf("%s was read", path)
	}
	refused("in the workspace", cookie, "", 1, "/workspace/main.go", http.StatusBadRequest, "debug_source_in_workspace")
	refused("another file", cookie, "", 1, lib+"x", http.StatusNotFound, "debug_source_unknown")
	refused("the same file in other words", cookie, "", 1, "/usr/local/go/./src/net/http/server.go", http.StatusNotFound, "debug_source_unknown")

	// One answer for all three, so that nobody learns which one was wrong.
	other := &accessTest{runTestServer: a.runTestServer}
	other.login(time.Hour)
	refused("the session of the process", cookie, "", 2, lib, http.StatusNotFound, "debug_session_unknown")
	refused("another session", cookie, "", 3, lib, http.StatusNotFound, "debug_session_unknown")
	refused("another login", other.withCookie(), "", 1, lib, http.StatusNotFound, "debug_session_unknown")
	refused("another workspace", cookie, "ws-1", 1, lib, http.StatusNotFound, "debug_session_unknown")
	refused("without a login", nil, "", 1, lib, http.StatusUnauthorized, "unauthorized")

	a.configure(func(cfg *config.Config) { cfg.Docker.ReadOnly = true })
	if status, answer := a.env.readSource(t, cookie, "", 1, lib); status != http.StatusForbidden || len(read) > 0 {
		t.Errorf("with a read-only Docker: %d %+v", status, answer)
	}
}

// Whoever may only read the desktop may not debug, and so not read here either.
func TestCodeStudioDebugSourceNeedsTheRightsOfADebugger(t *testing.T) {
	const lib = "/usr/lib/x.js"
	for name, tc := range map[string]struct {
		change func(t *testing.T, a *dapTestAccess)
		status int
		code   string
	}{
		"nothing": {func(*testing.T, *dapTestAccess) {}, http.StatusOK, ""},
		"read-only": {func(_ *testing.T, a *dapTestAccess) {
			a.configure(func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })
		}, http.StatusForbidden, "desktop_readonly"},
		"Code Studio off": {func(_ *testing.T, a *dapTestAccess) {
			a.configure(func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = false })
		}, http.StatusForbidden, "code_studio_disabled"},
		"a token that only reads": {func(t *testing.T, a *dapTestAccess) {
			token, _, err := a.TokenManager.Create("reader", []string{desktopScopeRead}, nil)
			if err != nil {
				t.Fatal(err)
			}
			a.env.header = http.Header{"Authorization": {"Bearer " + token}}
		}, http.StatusForbidden, ""},
		"a revoked token": {func(t *testing.T, a *dapTestAccess) {
			if err := a.TokenManager.Delete(a.id); err != nil {
				t.Fatal(err)
			}
		}, http.StatusForbidden, ""},
	} {
		t.Run(name, func(t *testing.T) {
			a := newDAPTestAccess(t, true, time.Hour)
			a.env.sources(func(x *processTestExec, path string) {
				x.send(1, sourceRecord(path, "x"))
				a.env.engine.finish(x, 0)
			})
			stopped := dapTestFrames(4, lib)
			a.toRoot.send(stopped)
			a.root.requireNext(t, stopped)
			tc.change(t, a)
			status, answer := a.env.readSource(t, a.env.header, "", 1, lib)
			if status != tc.status || (tc.code != "" && answer.Code != tc.code) || (answer.Content != "") != (tc.status == http.StatusOK) {
				t.Errorf("answer = %d %+v, want %d %s", status, answer, tc.status, tc.code)
			}
		})
	}
}

// What was allowed at the beginning can have ended when the file is there.
func TestCodeStudioDebugSourceEndsWithTheSession(t *testing.T) {
	const lib = "/usr/lib/x.js"
	for name, tc := range map[string]struct {
		end    func(t *testing.T, a *dapTestAccess)
		status int
		code   string
	}{
		"the program ends": {func(t *testing.T, a *dapTestAccess) { _ = a.root.Close() }, http.StatusNotFound, "debug_session_unknown"},
		"logout": {func(t *testing.T, a *dapTestAccess) {
			r := httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
			r.AddCookie(a.cookie)
			if !revokeRequestSession(a.Server, r) {
				t.Error("the session was not revoked")
			}
		}, http.StatusUnauthorized, "unauthorized"},
	} {
		t.Run(name, func(t *testing.T) {
			a := newDAPTestAccess(t, false, time.Hour)
			started := make(chan struct{})
			a.env.sources(func(x *processTestExec, path string) {
				x.send(1, sourceRecord(path, "never shown"))
				close(started) // and it does not end by itself
			})
			stopped := dapTestFrames(4, lib)
			a.toRoot.send(stopped)
			a.root.requireNext(t, stopped)
			go func() { <-started; tc.end(t, a) }()
			began := time.Now()
			status, answer := a.env.readSource(t, a.env.header, "", 1, lib)
			if status != tc.status || answer.Code != tc.code || answer.Content != "" {
				t.Errorf("answer = %d %+v, want %d %s", status, answer, tc.status, tc.code)
			}
			if took := time.Since(began); took > codeStudioDebugSourceTime {
				t.Errorf("the reading ended after %s", took)
			}
		})
	}
}

// The other side can be a host that nobody knows, so its answer has to fit.
func TestCodeStudioDebugSourceAnswers(t *testing.T) {
	const lib = "/usr/lib/x.js"
	const limit = codeStudioDebugSourceLimit
	env := newDAPTestServer(t)
	page := env.page(t, "go", 1)
	conn := env.adapter(t).connection(t)
	page.send(t, dapTestInitialize)
	conn.next(t)
	stopped := dapTestFrames(1, lib)
	conn.send(stopped)
	page.requireNext(t, stopped)
	key := "-----BEGIN OPENSSH PRIVATE KEY-----\n" + strings.Repeat("b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW\n", 4) + "-----END OPENSSH PRIVATE KEY-----\n"
	for name, tc := range map[string]struct {
		output string
		exit   int
		status int
		code   string
		want   string
	}{
		"a file":                        {sourceRecord(lib, "a\nü\n"), 0, 200, "", "a\nü\n"},
		"an empty file":                 {sourceRecord(lib, ""), 0, 200, "", ""},
		"a greeting of the host":        {"Welcome!\n//source\n" + sourceRecord(lib, "x"), 0, 200, "", "x"},
		"as large as it may be":         {sourceRecord(lib, strings.Repeat("a", limit)), 0, 200, "", strings.Repeat("a", limit)},
		"larger":                        {fmt.Sprintf("//source\x00%d\x00%s\x00", limit+1, lib), 0, 413, "file_too_large", ""},
		"larger than it says":           {fmt.Sprintf("//source\x005\x00%s\x00%s", lib, strings.Repeat("a", limit+1)), 0, 413, "file_too_large", ""},
		"a link to a key":               {sourceRecord("/home/dev/.ssh/id_ed25519", "x"), 0, 403, "debug_source_secret", ""},
		"a link to a key without name":  {sourceRecord("/home/dev/.ssh/id_ed25519 (deleted)", "x"), 0, 403, "debug_source_secret", ""},
		"a link to a key with any name": {sourceRecord("/home/dev/notes.txt", key), 0, 403, "debug_source_secret", ""},
		"a program":                     {sourceRecord(lib, "\x7fELF\x00\x01"), 0, 415, "debug_source_binary", ""},
		"a file of the kernel":          {fmt.Sprintf("//source\x000\x00%s\x00MemTotal", lib), 0, 400, "not_a_file", ""},
		"cut while it was read":         {fmt.Sprintf("//source\x009\x00%s\x00abc", lib), 0, 409, "debug_source_changed", ""},
		"nothing":                       {"", 0, 502, "workspace_unavailable", ""},
		"half a record":                 {"//source\x003\x00" + lib, 0, 502, "workspace_unavailable", ""},
		"no size":                       {"//source\x00\x00" + lib + "\x00abc", 0, 502, "workspace_unavailable", ""},
		"gone":                          {"", codeStudioEnterMissing, 404, "file_not_found", ""},
		"locked":                        {"", codeStudioEnterDenied, 400, "permission_denied", ""},
		"a folder":                      {"", codeStudioDebugSourceNoFile, 400, "not_a_file", ""},
		"exchanged":                     {"", codeStudioDebugSourceMoved, 409, "debug_source_changed", ""},
		"it could not be opened":        {"", 2, 409, "debug_source_changed", ""},
		"no shell":                      {sourceRecord(lib, "x"), 127, 502, "workspace_unavailable", ""},
	} {
		t.Run(name, func(t *testing.T) {
			env.sources(func(x *processTestExec, _ string) {
				for rest := tc.output; rest != ""; {
					part := rest[:min(len(rest), 60_000)]
					x.send(1, part)
					rest = rest[len(part):]
				}
				env.engine.finish(x, tc.exit)
			})
			status, answer := env.readSource(t, nil, "", 1, lib)
			if status != tc.status || answer.Code != tc.code || answer.Content != tc.want || answer.Truncated {
				t.Errorf("answer = %d %.300v, want %d %s", status, answer, tc.status, tc.code)
			}
			if tc.code == "file_too_large" && (answer.Size <= limit || answer.Limit != limit) {
				t.Errorf("size %d of %d", answer.Size, answer.Limit)
			}
		})
	}
}

// ---- With the real program ----

// debugs adds a program that is being debugged and has stopped in these files.
func (b *codeStudioKeepBench) debugs(id int, access *codeStudioAccess, paths ...string) *codeStudioDAPSession {
	b.t.Helper()
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.Header.Set(codeStudioWorkspaceHeader, b.one)
	backend, err := b.handlers.backendFor(r)
	if err != nil {
		b.t.Fatal(err)
	}
	processes, err := codeStudioProcessesOf(backend)
	if err != nil {
		b.t.Fatal(err)
	}
	session := &codeStudioDAPSession{server: b.server, id: dapTestID(id), workspace: b.one, access: access, processes: processes}
	if b.one != codeStudioLocalWorkspaceID {
		session.paths = newCodeStudioDAPPaths(b.root)
	}
	session.ctx, session.cancel = context.WithCancelCause(b.t.Context())
	d := &b.server.codeStudioDebug
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.sessions == nil {
		d.sessions = map[string]*codeStudioDAPSession{}
	}
	d.sessions[session.id] = session
	(&dapSourcesTest{b.t, newCodeStudioDAPLink(session, session.id, nil, nil)}).adapter(dapTestFrames(1, paths...))
	b.t.Cleanup(func() {
		session.cancel(nil)
		d.mu.Lock()
		defer d.mu.Unlock()
		delete(d.sessions, session.id)
	})
	return session
}

func (b *codeStudioKeepBench) source(id int, path string) (int, debugSourceAnswer) {
	b.t.Helper()
	rec := b.send(b.one, http.MethodGet, debugSourcePath(id, path), nil)
	var answer debugSourceAnswer
	if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil {
		b.t.Fatalf("%s = %d %s: %v", path, rec.Code, rec.Body, err)
	}
	return rec.Code, answer
}

func (b *codeStudioKeepBench) debugSourceBench() (outside string, access *codeStudioAccess) {
	b.route("debug/source", b.handlers.handleDebugSource)
	outside = filepath.Join(filepath.Dir(filepath.Dir(b.root)), "home")
	return outside, b.server.codeStudioAccessOf(httptest.NewRequest(http.MethodGet, "/", nil), b.one)
}

func TestCodeStudioDebugSourceReadsLibraries(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		outside, access := b.debugSourceBench()
		const secret = "s3cr3t of the test"
		write := func(name, content string) string {
			path := filepath.Join(outside, name)
			if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
				t.Fatal(err)
			}
			return path
		}
		link := func(target, name string) string {
			path := filepath.Join(outside, name)
			if err := os.Symlink(target, path); err != nil {
				t.Fatal(err)
			}
			return path
		}
		run := func(name string, args ...string) {
			if output, err := exec.Command(name, args...).CombinedOutput(); err != nil {
				t.Fatalf("%s: %v %s", name, err, output)
			}
		}
		lib := write("lib/it's a *lib*/x.py", "import os\nü = 1\n")
		write(".ssh/id_ed25519", secret)
		write(".aws/credentials", secret)
		write("lib/big.js", strings.Repeat("a", 3<<20))
		write("lib/full.js", strings.Repeat("a", codeStudioDebugSourceLimit))
		write("lib/x.pyc", "\x00\x01"+secret)
		write("lib/locked.py", secret)
		studioPut(t, b.root, "own.py", ".env")
		pipe := filepath.Join(outside, "lib/pipe.py")
		run("mkfifo", pipe)

		for _, tc := range []struct {
			what, path    string
			status        int
			code, content string
		}{
			{"a library", lib, 200, "", "import os\nü = 1\n"},
			{"an empty file", write("lib/empty.py", ""), 200, "", ""},
			{"a name with a tab", write("lib/a\tb.py", "x"), 404, "debug_source_unknown", ""}, // no path that an adapter can name
			{"the largest file", filepath.Join(outside, "lib/full.js"), 200, "", strings.Repeat("a", codeStudioDebugSourceLimit)},
			{"3 MiB", filepath.Join(outside, "lib/big.js"), 413, "file_too_large", ""},
			{"a link to a library", link(lib, "lib/link.py"), 200, "", "import os\nü = 1\n"},
			{"a folder that is a link", link(filepath.Dir(lib), "lib/folder") + "/x.py", 200, "", "import os\nü = 1\n"},
			{"a secret file", filepath.Join(outside, ".ssh/id_ed25519"), 403, "debug_source_secret", ""},
			{"a link to a secret file", link("../.ssh/id_ed25519", "lib/key.py"), 403, "debug_source_secret", ""},
			{"a link to a link to a secret file", link("key.py", "lib/key2.py"), 403, "debug_source_secret", ""},
			{"a link to the folder of a secret file", link("../.aws", "lib/config") + "/credentials", 403, "debug_source_secret", ""},
			{"a link to a secret file of the workspace", link(b.root+"/.env", "lib/env.py"), 403, "debug_source_secret", ""},
			{"a folder", filepath.Join(outside, "lib"), 400, "not_a_file", ""},
			{"a link to a folder", filepath.Join(outside, "lib/folder"), 400, "not_a_file", ""},
			{"a pipe", pipe, 400, "not_a_file", ""},
			{"a binary file", filepath.Join(outside, "lib/x.pyc"), 415, "debug_source_binary", ""},
			{"a dead link", link("nowhere", "lib/dead.py"), 404, "file_not_found", ""},
			{"a link to itself", link("loop.py", "lib/loop.py"), 404, "file_not_found", ""},
			{"gone", filepath.Join(outside, "lib/gone.py"), 404, "file_not_found", ""},
			{"below a file", lib + "/x.py", 404, "file_not_found", ""},
			{"variables of the process", "/proc/self/environ", 400, "not_a_file", ""},
			{"a link to them", link("/proc/self/environ", "lib/environ.py"), 400, "not_a_file", ""},
			{"their folder in other words", outside + strings.Repeat("/..", 20) + "/proc/self/environ", 400, "not_a_file", ""},
			{"an endless device", "/dev/zero", 400, "not_a_file", ""},
			{"a link to it", link("/dev/zero", "lib/zero.py"), 400, "not_a_file", ""},
		} {
			b.debugs(1, access, tc.path)
			began := time.Now()
			status, answer := b.source(1, tc.path)
			if status != tc.status || answer.Code != tc.code || answer.Content != tc.content || strings.Contains(answer.Error, secret) {
				t.Errorf("%s: %d %.300v, want %d %s", tc.what, status, answer, tc.status, tc.code)
			}
			if status == http.StatusOK && answer.Path != tc.path {
				t.Errorf("%s: the answer is about %s", tc.what, answer.Path)
			}
			if took := time.Since(began); took > codeStudioDebugSourceTime/2 {
				t.Errorf("%s: %s", tc.what, took)
			}
		}
		if os.Getuid() != 0 {
			locked := filepath.Join(outside, "lib/locked.py")
			if err := os.Chmod(locked, 0); err != nil {
				t.Fatal(err)
			}
			b.debugs(1, access, locked)
			if status, answer := b.source(1, locked); status != http.StatusBadRequest || answer.Code != "permission_denied" {
				t.Errorf("a locked file: %d %+v", status, answer)
			}
		}

		// Its own files are read by another route, whatever the debugger calls them.
		b.debugs(1, access, b.root+"/own.py", "/workspace/own.py")
		if status, answer := b.source(1, "/workspace/own.py"); status != http.StatusBadRequest || answer.Code != "debug_source_in_workspace" {
			t.Errorf("a file of the workspace: %d %+v", status, answer)
		}
		// A debugger that has ended has shown nothing.
		b.debugs(1, access, lib).cancel(nil)
		if status, answer := b.source(1, lib); status != http.StatusNotFound || answer.Code != "debug_session_unknown" {
			t.Errorf("after the end: %d %+v", status, answer)
		}
	})
}

// What was opened is what was checked. A link that is exchanged in between changes neither.
func TestCodeStudioDebugSourceWhileTheLinkIsExchanged(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		outside, access := b.debugSourceBench()
		studioPut(t, outside, "lib/x.py", ".ssh/id_ed25519")
		path := filepath.Join(outside, "lib/link.py")
		t.Setenv("LINK", path)
		// The program asks for the path of the open file with readlink. Right before that the link changes.
		standIn(t, "readlink", `ln -sfn "$NEXT" "$LINK"; real "$@"`)
		for _, tc := range []struct {
			first, next string
			status      int
			content     string
		}{
			{"x.py", "../.ssh/id_ed25519", http.StatusOK, "lib/x.py"},
			{"../.ssh/id_ed25519", "x.py", http.StatusForbidden, ""},
		} {
			_ = os.Remove(path)
			if err := os.Symlink(tc.first, path); err != nil {
				t.Fatal(err)
			}
			t.Setenv("NEXT", tc.next)
			b.debugs(1, access, path)
			if status, answer := b.source(1, path); status != tc.status || answer.Content != tc.content {
				t.Errorf("from %s to %s: %d %+v, want %d", tc.first, tc.next, status, answer, tc.status)
			}
			if now, _ := os.Readlink(path); now != tc.next {
				t.Errorf("the link has not changed: %s", now)
			}
		}
	})
}
