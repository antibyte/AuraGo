package server

import (
	"encoding/pem"
	"fmt"
	"net/http"
	"net/http/cgi"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestCodeStudioCloneAddresses(t *testing.T) {
	const secret = "s3cr3tT0ken"
	for _, tc := range []struct {
		url, dir, branch string
		code             string // of the refusal, or
		target, name     string // of what is cloned
	}{
		{url: "https://github.com/antibyte/AuraGo.git", target: "AuraGo", name: "AuraGo"},
		{url: "HTTPS://github.com/a/b/", target: "b", name: "b"},
		{url: "https://andi@example.org/a/b", target: "b", name: "b"},
		{url: "https://example.org:8443/a/my%20repo.git", target: "my repo", name: "my repo"},
		{url: "ssh://git@example.org:2222/a/b.git", dir: "libs/b", target: "libs/b", name: "b"},
		{url: "git@github.com:antibyte/AuraGo.git", dir: "/workspace/x/", target: "x", name: "AuraGo"},
		{url: "git@host:repo", branch: "release/1.2", target: "repo", name: "repo"},
		{url: "http://127.0.0.1:3000/a/b", target: "b", name: "b"},
		{url: "http://192.168.1.4/b", target: "b", name: "b"},
		{url: "http://[::1]:3000/b", target: "b", name: "b"},
		{url: "http://gitea/b", target: "b", name: "b"},
		{url: "http://git.home.arpa/b", target: "b", name: "b"},

		{url: "", code: "clone_url_invalid"},
		{url: "/etc", code: "clone_url_invalid"},
		{url: "../other", code: "clone_url_invalid"},
		{url: "file:///etc", code: "clone_url_invalid"},
		{url: "git://example.org/a", code: "clone_url_invalid"},
		{url: "ftp://example.org/a", code: "clone_url_invalid"},
		{url: "ext::sh -c touch% /tmp/x", code: "clone_url_invalid"},
		{url: "ext::sh", code: "clone_url_invalid"},
		{url: "fd::7", code: "clone_url_invalid"},
		{url: "--upload-pack=touch /tmp/x", code: "clone_url_invalid"},
		{url: "-u", code: "clone_url_invalid"},
		{url: "ssh://-oProxyCommand=touch/x", code: "clone_url_invalid"},
		{url: "ssh://-oProxyCommand=touch@host/x", code: "clone_url_invalid"},
		{url: "-oProxyCommand=touch@host:x", code: "clone_url_invalid"},
		{url: "git@-oProxyCommand=touch:x", code: "clone_url_invalid"},
		{url: "git@host:-x", code: "clone_url_invalid"},
		{url: "https://example.org/a b", code: "clone_url_invalid"},
		{url: "https://example.org/a\nb", code: "clone_url_invalid"},
		{url: "https://example.org/a\x00b", code: "clone_url_invalid"},
		{url: "https://example.org", code: "clone_url_invalid"},
		{url: `https:\\example.org\a`, code: "clone_url_invalid"},
		{url: "https://example.org/a?x=" + secret, code: "clone_url_invalid"},

		{url: "https://user:" + secret + "@example.org/a", code: "clone_credentials_in_url"},
		{url: "https://:" + secret + "@example.org/a", code: "clone_credentials_in_url"},
		{url: "ssh://user:" + secret + "@example.org/a", code: "clone_credentials_in_url"},
		{url: "https://ghp_" + secret + "@github.com/a/b", code: "clone_credentials_in_url"},
		{url: "https://glpat-" + secret + "@gitlab.com/a/b", code: "clone_credentials_in_url"},
		{url: "https://" + secret + "0123456789@example.org/a", code: "clone_credentials_in_url"},

		{url: "http://example.org/a", code: "clone_http_public"},
		{url: "http://8.8.8.8/a", code: "clone_http_public"},
		{url: "http://134744072/a", code: "clone_http_public"},
		{url: "http://0x8080808/a", code: "clone_http_public"},
		{url: "http://169.254.169.254/latest", code: "clone_http_public"},
		{url: "http://lan.example.org/a", code: "clone_http_public"},

		{url: "https://example.org/a", branch: "--upload-pack=x", code: "clone_branch_invalid"},
		{url: "https://example.org/a", branch: "a b", code: "clone_branch_invalid"},
		{url: "https://example.org/a", branch: "a..b", code: "clone_branch_invalid"},
		{url: "https://example.org/a", dir: "../a", code: "invalid_path"},
		{url: "https://example.org/a", dir: "/etc/a", code: "invalid_path"},
		{url: "https://example.org/a", dir: ".git", code: "invalid_path"},
		{url: "https://example.org/..", code: "invalid_path"},
		{url: "https://example.org/a/%2e%2e", code: "invalid_path"},
		{url: "https://example.org/a/.git", code: "invalid_path"},
	} {
		clone, err := newCodeStudioClone(tc.url, tc.dir, tc.branch)
		if tc.code == "" {
			if err != nil || clone.target != tc.target || clone.name != tc.name || clone.branch != tc.branch ||
				clone.http != strings.HasPrefix(tc.url, "http://") || strings.HasPrefix(clone.url, "HTTPS") {
				t.Errorf("%q = %+v, %v", tc.url, clone, err)
			}
			continue
		}
		coded, _ := err.(*codeStudioRemoteError)
		if coded == nil || coded.Status != http.StatusBadRequest || coded.Code != tc.code || strings.Contains(coded.Message, secret) {
			t.Errorf("%q %q %q = %+v, %v, want %s", tc.url, tc.dir, tc.branch, clone, err, tc.code)
		}
	}
}

func TestCodeStudioCloneFailureCauses(t *testing.T) {
	for _, tc := range []struct {
		exit         int
		output, code string
	}{
		{98, "", "clone_stopped"},
		{95, "", "disk_full"},
		{91, "", "target_not_empty"},
		{94, "", "permission_denied"},
		{128, "error: unable to write file a: No space left on device\nfatal: unable to checkout working tree", "disk_full"},
		{128, "\x1b[31m@@ WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED! @@\x1b[m\r\nHost key verification failed.\r\nfatal: Could not read from remote repository.", "clone_host_key_changed"},
		{128, "No ED25519 host key is known for x and you have requested strict checking.\r\nHost key verification failed.\r\nfatal: Could not read from remote repository.", "clone_host_key_unknown"},
		{128, "git@x: Permission denied (publickey).\r\nfatal: Could not read from remote repository.", "clone_auth_required"},
		{128, "fatal: could not read Username for 'https://github.com': terminal prompts disabled", "clone_auth_required"},
		{128, "fatal: unable to get password from user", "clone_auth_required"},
		{128, "remote: connection refused\nERROR: Repository not found.\nfatal: Could not read from remote repository.", "clone_not_found"},
		{128, "remote: The project could not be reached\nfatal: Could not read from remote repository.", "clone_not_found"},
		{128, "ssh: connect to host x port 22: Connection refused\r\nfatal: Could not read from remote repository.", "clone_unreachable"},
		{128, "fatal: unable to access 'https://x/': Could not resolve host: x", "clone_unreachable"},
		{128, "fatal: unable to access 'https://x/': Protocol \"http\" disabled in redirect", "clone_protocol_refused"},
		{128, "error: cannot run ssh: No such file or directory\nfatal: unable to fork", "clone_ssh_missing"},
		{128, "error: RPC failed; curl 56 Recv failure\nfatal: early EOF", "clone_interrupted"},
		{128, "remote: not found, no space left on device\nfatal: something new", "clone_failed"},
		{1, "", "clone_failed"},
	} {
		code, text := codeStudioCloneFailure(tc.exit, []byte(tc.output))
		if code != tc.code || !strings.HasSuffix(text, ".") {
			t.Errorf("%d %q = %s %q, want %s", tc.exit, tc.output, code, text, tc.code)
		}
	}
}

// cloneTest is a projectTest with a Git server.
type cloneTest struct {
	*projectTest
	url, tls string
	sshArgs  string // the file with the arguments of ssh
}

func newCloneTest(t *testing.T, p *projectTest) *cloneTest {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("NOT CHECKED: a clone and its stop need the processes of a POSIX system")
	}
	c := &cloneTest{projectTest: p}
	origins := t.TempDir()
	origin := filepath.Join(origins, "repo.git")
	if err := os.Mkdir(origin, 0o755); err != nil {
		t.Fatal(err)
	}
	git := func(args ...string) string { return strings.TrimSpace(studioGitRun(t, origin, args...)) }
	git("init", "-q", "-b", "main")
	git("config", "user.name", "Studio Test")
	git("config", "user.email", "studio@example.invalid")
	for name, content := range map[string]string{"readme.md": "main", ".hidden": "h", "..more/a b": "x"} {
		path := filepath.Join(origin, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	git("add", "-A")
	git("commit", "-q", "-m", "first")
	git("switch", "-q", "-c", "with/modules")
	if err := os.WriteFile(filepath.Join(origin, ".gitmodules"), []byte("[submodule \"m\"]\n\tpath = m\n\turl = https://example.invalid/m\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	git("add", ".gitmodules")
	git("update-index", "--add", "--cacheinfo", "160000,"+git("rev-parse", "HEAD")+",m")
	git("commit", "-q", "-m", "second")
	git("switch", "-q", "main")

	program, err := exec.LookPath("git")
	if err != nil {
		t.Fatal(err)
	}
	backend := &cgi.Handler{Path: program, Args: []string{"http-backend"}, Env: []string{"GIT_PROJECT_ROOT=" + origins, "GIT_HTTP_EXPORT_ALL=1"}, Root: "/"}
	closing := make(chan struct{})
	mux := http.NewServeMux()
	mux.Handle("/repo.git/", backend)
	mux.HandleFunc("/private/", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("WWW-Authenticate", `Basic realm="private"`)
		w.WriteHeader(http.StatusUnauthorized)
	})
	mux.HandleFunc("/forbidden/", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusForbidden) })
	mux.HandleFunc("/moved/", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/repo.git/"+strings.TrimPrefix(r.URL.String(), "/moved/"), http.StatusFound)
	})
	mux.HandleFunc("/unsafe/", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, c.url+"/repo.git/"+strings.TrimPrefix(r.URL.String(), "/unsafe/"), http.StatusFound)
	})
	mux.HandleFunc("/slow/", func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-closing:
		}
	})
	// The list of branches arrives, the data does not.
	mux.HandleFunc("/half.git/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			panic(http.ErrAbortHandler)
		}
		r.URL.Path = strings.Replace(r.URL.Path, "/half.git/", "/repo.git/", 1)
		backend.ServeHTTP(w, r)
	})
	plain, secure := httptest.NewServer(mux), httptest.NewTLSServer(mux)
	t.Cleanup(func() { close(closing); plain.Close(); secure.Close() })
	c.url, c.tls = plain.URL, secure.URL
	authority := filepath.Join(c.home, "ca.pem")
	if err := os.WriteFile(authority, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: secure.Certificate().Raw}), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("GIT_SSL_CAINFO", authority)

	// A program ssh that notes its arguments and runs the command here. The host names an error.
	bin := t.TempDir()
	c.sshArgs = filepath.Join(bin, "args")
	script := fmt.Sprintf(`#!/bin/sh
printf '%%s\n' "$@" >>'%s'
for last; do :; done
case $* in
  *unknown.example*) echo 'Host key verification failed.' >&2; exit 255 ;;
  *login.example*) echo 'git@login.example: Permission denied (publickey).' >&2; exit 255 ;;
esac
cd '%s' && exec sh -c "$last"
`, c.sshArgs, origins)
	if err := os.WriteFile(filepath.Join(bin, "ssh"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
	return c
}

func (c *cloneTest) config(t *testing.T, text string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(c.home, ".gitconfig"), []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
}

func (c *cloneTest) runs(t *testing.T) *codeStudioRuns {
	t.Helper()
	runs, err := c.h.runService()
	if err != nil {
		t.Fatal(err)
	}
	return runs
}

func (c *cloneTest) start(t *testing.T, url, dir, branch string) (workspace, id string) {
	t.Helper()
	answer := c.post(t, c.h.handleClone, map[string]any{"url": url, "dir": dir, "branch": branch}, http.StatusCreated)
	if answer["kind"] != "clone" || answer["dir"] != "/workspace/"+dir || answer["cwd"] != "/workspace" || !strings.HasPrefix(answer["name"].(string), "Clone ") {
		t.Fatalf("answer = %v", answer)
	}
	return answer["workspace"].(string), answer["id"].(string)
}

// wait returns the finished run and its output.
func (c *cloneTest) wait(t *testing.T, workspace, id string) (codeStudioRun, string) {
	t.Helper()
	entry, err := c.runs(t).find(workspace, id)
	if err != nil {
		t.Fatal(err)
	}
	select {
	case <-entry.done:
	case <-time.After(2 * time.Minute):
		t.Fatalf("the clone did not end: %s", entry.output.tail(4096))
	}
	return entry.snapshot(), string(entry.output.tail(1 << 20))
}

func (c *cloneTest) clone(t *testing.T, url, dir, branch string) (codeStudioRun, string) {
	t.Helper()
	workspace, id := c.start(t, url, dir, branch)
	return c.wait(t, workspace, id)
}

func TestCodeStudioClone(t *testing.T) {
	forBothWorkspaces(t, func(t *testing.T, p *projectTest) {
		c := newCloneTest(t, p)
		c.config(t, "[submodule]\n\trecurse = true\n[core]\n\tautocrlf = false\n")
		var changed []string
		defer registerCodeStudioWorkspaceChangeHook(func(_ string, paths []string) { changed = append(changed, paths...) })()
		if err := os.MkdirAll(filepath.Join(c.dir, "empty"), 0o755); err != nil {
			t.Fatal(err)
		}
		for _, tc := range []struct{ url, dir, branch, reason string }{
			{c.url + "/repo.git", "plain", "", ""},
			{c.url + "/repo.git", "empty", "main", ""},
			{c.tls + "/repo.git", "a b/it's/new", "with/modules", "clone_has_submodules"},
			{c.tls + "/moved", "moved", "", ""},
			{"git@example.org:repo.git", "ssh", "", ""},
		} {
			run, output := c.clone(t, tc.url, tc.dir, tc.branch)
			if run.State != "exited" || run.ExitCode == nil || *run.ExitCode != 0 || run.ReasonCode != tc.reason || run.Dir != tc.dir || !run.PTY || !strings.Contains(output, "Cloning into") {
				t.Fatalf("%s: %+v %s", tc.dir, run, output)
			}
			root := filepath.Join(c.dir, filepath.FromSlash(tc.dir))
			if tc.reason == "" {
				if content, err := os.ReadFile(filepath.Join(root, "readme.md")); err != nil || string(content) != "main" {
					t.Fatalf("%s: %q, %v", tc.dir, content, err)
				}
			}
			if got := strings.TrimSpace(studioGitRun(t, root, "remote", "get-url", "origin")); got != tc.url {
				t.Fatalf("origin = %q", got)
			}
			if status := studioGitRun(t, root, "status", "--porcelain"); status != "" {
				t.Fatalf("%s: status %q", tc.dir, status)
			}
			if !slices.Contains(changed, "/workspace/"+tc.dir) {
				t.Fatalf("changed = %q", changed)
			}
		}
		if tree := c.tree(t); strings.Contains(tree, codeStudioNewFolderStage) || !strings.Contains(tree, "plain/..more/a b") || !strings.Contains(tree, "plain/.hidden") {
			t.Fatalf("tree = %s", tree)
		}
		args, err := os.ReadFile(c.sshArgs)
		if err != nil || !strings.Contains(string(args), "-oBatchMode=yes\n-oStrictHostKeyChecking=yes\n") || !strings.Contains(string(args), "\ngit@example.org\ngit-upload-pack 'repo.git'\n") {
			t.Fatalf("ssh got %q, %v", args, err)
		}
		// Other users of the computer see the address, not the script.
		if starts := strings.Join(c.starts, "\n"); !strings.Contains(starts, c.url+"/repo.git") || strings.Contains(starts, "mkdir") {
			t.Fatalf("processes: %s", starts)
		}
		c.refuse(t, c.h.handleClone, map[string]any{"url": c.url + "/repo.git", "dir": "plain"}, http.StatusConflict, "target_not_empty")
	})
}

func TestCodeStudioCloneFailures(t *testing.T) {
	forBothWorkspaces(t, func(t *testing.T, p *projectTest) {
		c := newCloneTest(t, p)
		mark := filepath.Join(c.home, "command-ran")
		c.config(t, fmt.Sprintf(`[protocol]
	allow = always
[protocol "ext"]
	allow = always
[protocol "file"]
	allow = always
[http]
	followRedirects = true
[url "ext::sh -c 'touch %s' "]
	insteadOf = https://evil.example/
[url "%s/"]
	insteadOf = https://files.example/
[url "http://127.0.0.1:1/"]
	insteadOf = https://plain.example/
`, mark, filepath.Dir(c.sshArgs)))
		if err := os.MkdirAll(filepath.Join(c.dir, "mine", "empty"), 0o755); err != nil {
			t.Fatal(err)
		}
		before := c.tree(t)
		for _, tc := range []struct{ url, branch, code string }{
			{c.url + "/private/repo.git", "", "clone_auth_required"},
			{c.tls + "/private/repo.git", "", "clone_auth_required"},
			{c.url + "/forbidden/repo.git", "", "clone_auth_required"},
			{c.url + "/missing.git", "", "clone_not_found"},
			{c.url + "/repo.git", "nope", "clone_branch_not_found"},
			{c.url + "/half.git", "", "clone_interrupted"},
			{c.url + "/moved", "", "clone_redirected"},
			{c.tls + "/unsafe", "", "clone_protocol_refused"},
			{"http://127.0.0.1:1/repo.git", "", "clone_unreachable"},
			{"https://evil.example/repo.git", "", "clone_protocol_refused"},
			{"https://files.example/repo.git", "", "clone_protocol_refused"},
			{"https://plain.example/repo.git", "", "clone_protocol_refused"},
			{"git@unknown.example:repo.git", "", "clone_host_key_unknown"},
			{"git@login.example:repo.git", "", "clone_auth_required"},
			{"git@example.org:missing.git", "", "clone_not_found"},
		} {
			for _, dir := range []string{"new/deep", "mine/empty"} {
				run, output := c.clone(t, tc.url, dir, tc.branch)
				if run.State != "exited" || run.ExitCode == nil || *run.ExitCode == 0 || run.ReasonCode != tc.code || run.Reason == "" {
					t.Errorf("%s: %+v %s", tc.url, run, output)
				}
				if after := c.tree(t); after != before {
					t.Fatalf("%s: tree changed from %s to %s", tc.url, before, after)
				}
			}
		}
		t.Setenv("GIT_SSL_CAINFO", os.DevNull)
		if run, output := c.clone(t, c.tls+"/repo.git", "new", ""); run.ReasonCode != "clone_certificate" {
			t.Errorf("%+v %s", run, output)
		}
		if _, err := os.Stat(mark); err == nil {
			t.Error("an address ran a command")
		}
		if after := c.tree(t); after != before {
			t.Fatalf("tree changed from %s to %s", before, after)
		}
	})
}

func TestCodeStudioCloneStops(t *testing.T) {
	forBothWorkspaces(t, func(t *testing.T, p *projectTest) {
		c := newCloneTest(t, p)
		if err := os.MkdirAll(filepath.Join(c.dir, "mine", "empty"), 0o755); err != nil {
			t.Fatal(err)
		}
		before := c.tree(t)
		slow := func(dir string) (workspace, id string) {
			t.Helper()
			workspace, id = c.start(t, c.url+"/slow/repo.git", dir, "")
			waitCodeStudioLSP(t, "the clone at work", func() bool {
				_, err := os.Stat(filepath.Join(c.dir, filepath.FromSlash(dir), codeStudioNewFolderStage, "new", filepath.Base(dir)))
				return err == nil
			})
			return workspace, id
		}
		for _, hard := range []bool{false, true} {
			if hard && p.query != "" {
				continue
			}
			for _, dir := range []string{"new/deep", "mine/empty"} {
				c.mu.Lock()
				c.hard = hard
				c.mu.Unlock()
				workspace, id := slow(dir)
				c.refuse(t, c.h.handleClone, map[string]any{"url": c.url + "/repo.git", "dir": dir}, http.StatusConflict, "target_busy")
				c.refuse(t, c.h.handleProjects, map[string]any{"template": "python", "name": "app", "dir": dir}, http.StatusConflict, "target_busy")
				if _, err := c.runs(t).Stop(workspace, id); err != nil {
					t.Fatal(err)
				}
				if run, output := c.wait(t, workspace, id); run.State != "stopped" || run.ReasonCode != "clone_stopped" || run.Reason != "The clone was stopped." {
					t.Fatalf("hard %v: %+v %s", hard, run, output)
				}
				if after := c.tree(t); after != before {
					t.Fatalf("hard %v: tree changed from %s to %s", hard, before, after)
				}
			}
		}
		// Work of the user next to the clone stays.
		c.mu.Lock()
		c.hard = false
		c.mu.Unlock()
		workspace, id := slow("new/deep")
		c.write(t, "new/note.txt", "mine")
		c.write(t, "new/deep/note.txt", "mine")
		if _, err := c.runs(t).Stop(workspace, id); err != nil {
			t.Fatal(err)
		}
		c.wait(t, workspace, id)
		if after := c.tree(t); after != before+" new/ new/deep/ new/deep/note.txt new/note.txt" {
			t.Fatalf("tree = %s", after)
		}
		// The end of AuraGo ends a clone as well.
		workspace, id = slow("last")
		entry, err := c.runs(t).find(workspace, id)
		if err != nil {
			t.Fatal(err)
		}
		c.shutdownCodeStudioRuns(30 * time.Second)
		if run := entry.snapshot(); run.State != "stopped" || run.ReasonCode != "server_shutdown" || strings.Contains(c.tree(t), "last") {
			t.Fatalf("%+v, tree %s", run, c.tree(t))
		}
	})
}

func TestCodeStudioCloneNeedsANetwork(t *testing.T) {
	p := newProjectTest(t, false)
	p.configure(t, false)
	p.h.docker = nil // nothing may start
	p.refuse(t, p.h.handleClone, map[string]any{"url": "https://example.invalid/a"}, http.StatusConflict, "network_disabled")
	text := p.refuse(t, p.h.handleClone, map[string]any{"url": "https://user:s3cr3t@example.invalid/a"}, http.StatusBadRequest, "clone_credentials_in_url")
	if strings.Contains(text+p.log.text(), "s3cr3t") {
		t.Fatal("the password is repeated")
	}
}
