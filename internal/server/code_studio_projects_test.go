package server

import (
	"archive/tar"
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

	templates "aurago/internal/server/code_studio_templates"
)

func forBothWorkspaces(t *testing.T, test func(t *testing.T, p *projectTest)) {
	for _, name := range []string{"local", "ssh"} {
		t.Run(name, func(t *testing.T) { test(t, newProjectTest(t, name == "ssh")) })
	}
}

func TestCodeStudioProjectsFromEveryTemplate(t *testing.T) {
	forBothWorkspaces(t, func(t *testing.T, p *projectTest) {
		var changed []string
		defer registerCodeStudioWorkspaceChangeHook(func(_ string, paths []string) { changed = append(changed, paths...) })()
		for _, id := range templates.IDs() {
			name := "new-" + id
			body := map[string]any{"template": id, "name": name, "dir": "projects/" + name, "git_init": true}
			if id == templates.DesktopApp && p.query != "" {
				p.refuse(t, p.h.handleProjects, body, http.StatusConflict, "local_only")
				continue
			}
			answer := p.post(t, p.h.handleProjects, body, http.StatusCreated)
			dir := "projects/" + name
			if id == templates.DesktopApp {
				dir = "Apps/" + name // the desktop finds apps nowhere else
			}
			template, files, err := templates.Create(id, name)
			if err != nil {
				t.Fatal(err)
			}
			if answer["dir"] != "/workspace/"+dir || answer["git"] != true || !slices.Contains(changed, "/workspace/"+dir) {
				t.Fatalf("answer = %v, changed %q", answer, changed)
			}
			missing := []any{}
			for _, tool := range template.Tools {
				if !slices.ContainsFunc(codeStudioToolChecks, func(check struct{ name, command string }) bool { return check.name == tool }) {
					t.Errorf("GET /tools does not know %s, which %s needs", tool, id)
				}
				if tool == "wasbas_dev" {
					if _, err := exec.LookPath("wasbas-dev"); err != nil {
						missing = append(missing, tool)
					}
				}
			}
			if id == "wasbas" && !slices.Equal(answer["missing_tools"].([]any), missing) {
				t.Errorf("missing_tools = %v, want %v", answer["missing_tools"], missing)
			}
			for i, open := range answer["open"].([]any) {
				if open != "/workspace/"+dir+"/"+template.Open[i] {
					t.Fatalf("open = %v", answer["open"])
				}
			}
			run, test := answer["run"].(map[string]any), answer["test"].(map[string]any)
			if test["command"] != template.Test || test["cwd"] != answer["dir"] || test["kind"] != "test" ||
				(id == templates.DesktopApp && (run["kind"] != "app" || run["app_id"] != name)) ||
				(id != templates.DesktopApp && (run["kind"] != "run" || run["command"] != template.Run || run["cwd"] != answer["dir"])) {
				t.Fatalf("run %v, test %v", run, test)
			}
			for _, file := range files {
				content, err := os.ReadFile(filepath.Join(p.dir, dir, filepath.FromSlash(file.Path)))
				if err != nil || string(content) != file.Content {
					t.Fatalf("%s/%s: %v", id, file.Path, err)
				}
			}
			// The first commit is ready, but not made. No name is configured for Git here.
			root := filepath.Join(p.dir, dir)
			var want []string
			for _, file := range files {
				want = append(want, "A  "+file.Path)
			}
			status := strings.Split(strings.TrimSpace(studioGitRun(t, root, "status", "--porcelain", "--untracked-files=all", "--ignored")), "\n")
			if slices.Sort(want); !slices.Equal(slices.Sorted(slices.Values(status)), want) {
				t.Fatalf("%s: git status = %q, want %q", id, status, want)
			}
			if branch := strings.TrimSpace(studioGitRun(t, root, "symbolic-ref", "HEAD")); branch != "refs/heads/main" {
				t.Fatalf("branch = %q", branch)
			}
		}
		if tree := p.tree(t); strings.Contains(tree, codeStudioNewFolderStage) {
			t.Fatalf("left behind: %s", tree)
		}
	})
}

func TestCodeStudioProjectRequests(t *testing.T) {
	p := newProjectTest(t, false)
	p.write(t, "taken/mine.txt", "keep me")
	p.write(t, "file.txt", "keep me")
	before := p.tree(t)
	for _, tc := range []struct {
		template, name, dir string
		status              int
		code                string
	}{
		{"", "app", "", http.StatusBadRequest, "template_unknown"},
		{"../go-service", "app", "", http.StatusBadRequest, "template_unknown"},
		{"python", "", "", http.StatusBadRequest, "project_name_invalid"},
		{"python", "My App", "", http.StatusBadRequest, "project_name_invalid"},
		{"python", "-rf", "", http.StatusBadRequest, "project_name_invalid"},
		{"python", "../up", "", http.StatusBadRequest, "project_name_invalid"},
		{"python", "a{{name}}", "", http.StatusBadRequest, "project_name_invalid"},
		{"python", strings.Repeat("a", 50), "", http.StatusBadRequest, "project_name_invalid"},
		{"python", "app", "../up", http.StatusBadRequest, "invalid_path"},
		{"python", "app", "/etc/app", http.StatusBadRequest, "invalid_path"},
		{"python", "app", "/workspace", http.StatusBadRequest, "invalid_path"},
		{"python", "app", ".", http.StatusBadRequest, "invalid_path"},
		{"python", "app", "a/.GIT/hooks", http.StatusBadRequest, "invalid_path"},
		{"python", "app", "a/.aurago-new", http.StatusBadRequest, "invalid_path"},
		{"python", "app", "a\nb", http.StatusBadRequest, "invalid_path"},
		{"python", "app", "taken", http.StatusConflict, "target_not_empty"},
		{"python", "app", "file.txt", http.StatusConflict, "target_not_empty"},
		{"python", "app", "file.txt/app", http.StatusConflict, "target_not_empty"},
	} {
		p.refuse(t, p.h.handleProjects, map[string]any{"template": tc.template, "name": tc.name, "dir": tc.dir}, tc.status, tc.code)
	}
	rec := httptest.NewRecorder()
	p.h.handleProjects(rec, httptest.NewRequest(http.MethodPost, "/api/code-studio/projects", strings.NewReader("{")))
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), `"invalid_request"`) {
		t.Fatalf("broken body = %d %s", rec.Code, rec.Body)
	}
	if after := p.tree(t); after != before {
		t.Fatalf("tree changed from %s to %s", before, after)
	}
	// Spaces and other characters in a folder are fine, and so is an empty one.
	if err := os.MkdirAll(filepath.Join(p.dir, "own $folder 'x'", "app"), 0o755); err != nil {
		t.Fatal(err)
	}
	p.post(t, p.h.handleProjects, map[string]any{"template": "python", "name": "app", "dir": "/workspace/own $folder 'x'/app/"}, http.StatusCreated)
	if _, err := os.Stat(filepath.Join(p.dir, "own $folder 'x'", "app", "app", "main.py")); err != nil {
		t.Fatal(err)
	}
}

func TestCodeStudioProjectFailureLeavesNothing(t *testing.T) {
	forBothWorkspaces(t, func(t *testing.T, p *projectTest) {
		bin := t.TempDir()
		t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
		tool := func(name, script string) {
			if err := os.WriteFile(filepath.Join(bin, name), []byte("#!/bin/sh\n"+script+"\n"), 0o755); err != nil {
				t.Fatal(err)
			}
		}
		if err := os.MkdirAll(filepath.Join(p.dir, "mine", "empty"), 0o755); err != nil {
			t.Fatal(err)
		}
		before := p.tree(t)
		fail := func(dir string, git bool, status int, code string) {
			t.Helper()
			p.refuse(t, p.h.handleProjects, map[string]any{"template": "python", "name": "app", "dir": dir, "git_init": git}, status, code)
			if after := p.tree(t); after != before {
				t.Fatalf("%s: tree changed from %q to %q", code, before, after)
			}
		}
		if runtime.GOOS != "windows" { // its shell prefers its own tools
			tool("tar", `echo half >"$5/a"; echo 'tar: a: Cannot write: No space left on device' >&2; exit 2`)
			for _, dir := range []string{"new", "mine/empty", "mine/deep/er"} {
				fail(dir, false, http.StatusInsufficientStorage, "disk_full")
			}
			if err := os.Remove(filepath.Join(bin, "tar")); err != nil {
				t.Fatal(err)
			}
		}
		if err := os.WriteFile(filepath.Join(p.home, ".gitconfig"), []byte("[broken"), 0o600); err != nil {
			t.Fatal(err)
		}
		fail("new", true, http.StatusBadGateway, "git_failed")
		fail("mine/empty", true, http.StatusBadGateway, "git_failed")
		if runtime.GOOS != "windows" && os.Geteuid() != 0 {
			if err := os.Mkdir(filepath.Join(p.dir, "locked"), 0o500); err != nil {
				t.Fatal(err)
			}
			before = p.tree(t)
			fail("locked/app", false, http.StatusConflict, "permission_denied")
		}
	})
}

func TestCodeStudioProjectsInOneFolderAtOnce(t *testing.T) {
	_, files, err := templates.Create("python", "app")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name    string
		folders []string // of the stage that is there before the calls
		owner   string   // its owner file, if there is a stage
		age     time.Duration
		busy    bool // the call that made the stage can still be at work
	}{
		{name: "nothing"},
		{name: "a killed call", folders: []string{"new/app/old", "moved"}, owner: "999999999 - OLD\n"},
		{name: "killed before it wrote its name", folders: []string{"."}, age: 5 * time.Minute},
		{name: "just before it writes its name", folders: []string{"."}, busy: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := newProjectTest(t, false)
			stage := filepath.Join(p.dir, "deep", "app", codeStudioNewFolderStage)
			owner := filepath.Join(stage, "owner")
			for _, folder := range tc.folders {
				if err := os.MkdirAll(filepath.Join(stage, filepath.FromSlash(folder)), 0o755); err != nil {
					t.Fatal(err)
				}
			}
			if len(tc.folders) > 0 {
				if err := os.WriteFile(owner, []byte(tc.owner), 0o600); err != nil {
					t.Fatal(err)
				}
				changed := time.Now().Add(-tc.age)
				if err := os.Chtimes(owner, changed, changed); err != nil {
					t.Fatal(err)
				}
			}
			b, err := p.h.backendFor(httptest.NewRequest(http.MethodGet, "/", nil))
			if err != nil {
				t.Fatal(err)
			}
			// Without the reservation of the server, as if several of them used the workspace.
			var wg sync.WaitGroup
			results := make([]error, 6)
			for i := range results {
				wg.Go(func() { _, results[i] = createCodeStudioFolder(t.Context(), b, "deep/app", files, false, nil) })
			}
			wg.Wait()
			if tc.busy {
				for _, err := range results {
					if err != errCodeStudioFolderBusy {
						t.Errorf("a call got %v", err)
					}
				}
				if _, err := os.Stat(owner); err != nil {
					t.Errorf("the stage is gone: %v", err)
				}
				return
			}
			made := 0
			for _, err := range results {
				if err == nil {
					made++
				} else if err != errCodeStudioFolderBusy && err != errCodeStudioFolderTaken {
					t.Errorf("a loser got %v", err)
				}
			}
			for _, file := range files {
				if _, err := os.Stat(filepath.Join(p.dir, "deep", "app", filepath.FromSlash(file.Path))); err != nil {
					t.Error(err)
				}
			}
			if made != 1 || strings.Contains(p.tree(t), codeStudioNewFolderStage) {
				t.Fatalf("%d winners: %s", made, p.tree(t))
			}
		})
	}
	p := newProjectTest(t, false)
	release, err := p.h.reserveNewFolder(codeStudioLocalWorkspaceID, "other")
	if err != nil {
		t.Fatal(err)
	}
	body := map[string]any{"template": "python", "name": "other"}
	p.refuse(t, p.h.handleProjects, body, http.StatusConflict, "target_busy")
	release()
	p.post(t, p.h.handleProjects, body, http.StatusCreated)
}

func TestCodeStudioProjectsDoNotFollowLinks(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("NOT CHECKED: creating links needs a special right on Windows")
	}
	p := newProjectTest(t, false)
	outside := t.TempDir()
	for name, to := range map[string]string{"out": outside, "nowhere": filepath.Join(outside, "missing"), "in": filepath.Join(p.dir, "real")} {
		if err := os.Symlink(to, filepath.Join(p.dir, name)); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(p.dir, "real"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		dir    string
		status int
		code   string
	}{
		{"out", http.StatusBadRequest, "invalid_path"}, {"out/app", http.StatusBadRequest, "invalid_path"},
		{"in/app", http.StatusBadRequest, "invalid_path"}, {"nowhere", http.StatusConflict, "target_not_empty"},
	} {
		p.refuse(t, p.h.handleProjects, map[string]any{"template": "python", "name": "app", "dir": tc.dir}, tc.status, tc.code)
	}
	if entries, err := os.ReadDir(outside); err != nil || len(entries) != 0 {
		t.Fatalf("outside: %v %v", entries, err)
	}
}

func TestCodeStudioProjectNamesMissingPrograms(t *testing.T) {
	p := newProjectTest(t, false)
	b, err := p.h.backendFor(httptest.NewRequest(http.MethodGet, "/", nil))
	if err != nil {
		t.Fatal(err)
	}
	missing, err := createCodeStudioFolder(t.Context(), b, "app", []templates.File{{Path: "a b/it's", Content: "x"}, {Path: "empty"}}, false,
		[]string{"sh", "aurago-no-such-tool", "git"})
	if err != nil || !slices.Equal(missing, []string{"aurago-no-such-tool"}) {
		t.Fatalf("missing = %q, %v", missing, err)
	}
}

func TestCodeStudioFolderArchive(t *testing.T) {
	archive, err := codeStudioFolderArchive([]templates.File{{Path: "a/b", Content: "content"}})
	if err != nil {
		t.Fatal(err)
	}
	header, err := tar.NewReader(strings.NewReader(string(archive))).Next()
	if err != nil || header.Name != "a/b" || header.Mode != 0o644 || header.Size != 7 {
		t.Fatalf("header = %+v, %v", header, err)
	}
}

// Publishing signs any code for the desktop, so it needs what installing an app needs.
func TestCodeStudioProjectsForTheDesktopNeedAdmin(t *testing.T) {
	s, _, _ := testDesktopPermissionServer(t)
	t.Cleanup(s.closeCodeStudioHistory)
	s.Cfg.VirtualDesktop.CodeStudio.Enabled = true
	mux := http.NewServeMux()
	registerCodeStudioRoutes(mux, s)
	for _, tc := range []struct {
		route, body string
		scopes      []string
		off         bool
		readOnly    bool
		want        string
	}{
		{"/publish", "{", []string{desktopScopeRead, desktopScopeWrite}, false, false, "desktop_scope_required"},
		{"/publish", "{", []string{desktopScopeAdmin}, false, true, "desktop_readonly"},
		{"/publish", "{", []string{desktopScopeAdmin}, false, false, "invalid_request"},
		{"", `{"template":"desktop-app","name":"app"}`, []string{desktopScopeRead, desktopScopeWrite}, false, false, "desktop_scope_required"},
		{"", `{"template":"nothing","name":"app"}`, []string{desktopScopeRead, desktopScopeWrite}, false, false, "template_unknown"},
		{"", `{"template":"nothing","name":"app"}`, []string{desktopScopeRead, desktopScopeWrite}, true, false, "desktop_disabled"},
	} {
		s.Cfg.VirtualDesktop.Enabled, s.Cfg.VirtualDesktop.ReadOnly = !tc.off, tc.readOnly
		token, _, err := s.TokenManager.Create("studio", tc.scopes, nil)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPost, "/api/code-studio/projects"+tc.route, strings.NewReader(tc.body))
		req.Header.Set("Authorization", "Bearer "+token)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if !strings.Contains(rec.Body.String(), tc.want) {
			t.Errorf("%+v = %d %s", tc, rec.Code, rec.Body)
		}
	}
}

func TestCodeStudioDesktopAppProject(t *testing.T) {
	if _, err := exec.LookPath("python3"); err != nil {
		t.Skip("NOT CHECKED: python3 removes files in the workspace")
	}
	p := newProjectTest(t, false)
	health := func(id string) string {
		t.Helper()
		bootstrap, err := p.DesktopService.Bootstrap(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		for _, app := range bootstrap.InstalledApps {
			if app.ID == id {
				return "health:" + app.HealthReason
			}
		}
		return "missing"
	}
	body := map[string]any{"template": "desktop-app", "name": "list"}
	p.post(t, p.h.handleProjects, body, http.StatusCreated)
	if got := health("list"); got != "health:" {
		t.Fatalf("new app: %s", got)
	}
	before := p.tree(t)
	p.refuse(t, p.h.handleProjects, body, http.StatusConflict, "app_exists")
	p.refuse(t, p.h.handleProjects, map[string]any{"template": "desktop-app", "name": "calculator"}, http.StatusConflict, "app_exists")
	p.refuse(t, p.h.handleProjects, map[string]any{"template": "desktop-app", "name": "x"}, http.StatusUnprocessableEntity, "app_invalid")
	if after := p.tree(t); after != before {
		t.Fatalf("tree changed from %s to %s", before, after)
	}

	// Notes and tests can change at any time, the page only by publishing it.
	p.write(t, "Apps/list/README.md", "changed")
	p.write(t, "Apps/list/test/more.test.js", "changed")
	p.DesktopService.InvalidateApps()
	if got := health("list"); got != "health:" {
		t.Fatalf("after a change of the notes: %s", got)
	}
	p.write(t, "Apps/list/app.js", "document.title = 'changed'")
	p.DesktopService.InvalidateApps()
	if got := health("list"); got != "health:integrity_hash_mismatch" {
		t.Fatalf("after a change of the page: %s", got)
	}
	publish := map[string]any{"dir": "/workspace/Apps/list"}
	if answer := p.post(t, p.h.handlePublishProject, publish, http.StatusOK); answer["app_id"] != "list" {
		t.Fatalf("answer = %v", answer)
	}
	if got := health("list"); got != "health:" {
		t.Fatalf("published: %s", got)
	}
	p.write(t, "Apps/list/manifest.json", `{"id":"list"}`)
	if text := p.refuse(t, p.h.handlePublishProject, publish, http.StatusUnprocessableEntity, "app_invalid"); !strings.Contains(text, "name is required") {
		t.Fatalf("text = %q", text)
	}
	p.write(t, "Apps/list/manifest.json", `{"id":"list","name":"List","entry":"no.html"}`)
	answer := p.post(t, p.h.handlePublishProject, publish, http.StatusUnprocessableEntity)
	if answer["reason"] != "entry_missing" || answer["name"] != "no.html" || answer["count"] != nil || answer["size"] != nil {
		t.Fatalf("a page in the language of its user needs the facts: %v", answer)
	}
	for _, dir := range []string{"", "Apps", "Apps/list/test", "projects/list", "Apps/../list", "/etc/Apps/list"} {
		p.refuse(t, p.h.handlePublishProject, map[string]any{"dir": dir}, http.StatusBadRequest, "invalid_path")
	}
	p.refuse(t, p.h.handlePublishProject, map[string]any{"dir": "Apps/nothing"}, http.StatusUnprocessableEntity, "app_invalid")

	// An app that cannot be added leaves no folder.
	before = p.tree(t)
	p.mu.Lock()
	p.after = func(argv []string) {
		if slices.Contains(argv, "create") {
			p.write(t, "Apps/second/manifest.json", "{")
		}
	}
	p.mu.Unlock()
	p.refuse(t, p.h.handleProjects, map[string]any{"template": "desktop-app", "name": "second", "git_init": true}, http.StatusUnprocessableEntity, "app_invalid")
	if after := p.tree(t); after != before || health("second") != "missing" {
		t.Fatalf("%s: tree changed from %s to %s", health("second"), before, after)
	}

	p.Cfg.VirtualDesktop.AllowGeneratedApps = false
	p.refuse(t, p.h.handleProjects, map[string]any{"template": "desktop-app", "name": "third"}, http.StatusConflict, "apps_disabled")
	p.refuse(t, p.h.handlePublishProject, publish, http.StatusConflict, "apps_disabled")
}
