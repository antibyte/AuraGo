package server

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestCodeStudioGitResolve(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	names := []string{"mark.txt", "ours.txt", "theirs.txt", "gone.txt", "drop.txt"}
	for _, name := range names {
		studioGitWrite(t, dir, name, "base\n")
	}
	git("add", "-A")
	studioGitCommit(t, dir, 0, "base")
	git("switch", "-q", "-c", "side")
	for _, name := range names {
		studioGitWrite(t, dir, name, "side\r\n")
	}
	studioGitCommit(t, dir, 1, "side", "-a")
	git("switch", "-q", "main")
	for _, name := range names[:3] {
		studioGitWrite(t, dir, name, "main\n")
	}
	git("rm", "-q", "gone.txt", "drop.txt")
	studioGitCommit(t, dir, 2, "main", "-a")
	fixture := studioGitFixture{dir: dir, env: []string{"GIT_TRACE=1"}}
	if result, err := fixture.Exec(t.Context(), "", codeStudioGitIn("/workspace", "merge", "side"), codeStudioGitTimeout); err != nil || result.ExitCode != 1 {
		t.Fatalf("merge: %+v %v", result, err)
	}
	h.docker = fixture
	var changed []string
	defer registerCodeStudioWorkspaceChangeHook(func(_ string, paths []string) { changed = append(changed, paths...) })()

	for ref, want := range map[string]string{":1": "base\n", ":2": "main\n", ":3": "side\r\n"} {
		var file codeStudioGitFile
		studioGitCall(t, h.handleGitFile, "file?path=mark.txt&ref="+url.QueryEscape(ref), nil, 200, &file)
		if file.Content != want || !file.Conflicted || file.IndexBlob != "" {
			t.Fatalf("stage %s = %+v", ref, file)
		}
	}
	base := git("rev-parse", ":1:mark.txt")
	studioGitCode(t, h.handleGitStageContent, "stage-content", map[string]string{"path": "mark.txt", "expected_blob": base, "content": "x"}, 409, "git_file_conflicted")

	resolve := func(path, action string, remaining int) {
		t.Helper()
		var reply struct {
			Path      string
			Remaining int
		}
		studioGitCall(t, h.handleGitResolve, "resolve", map[string]string{"path": path, "action": action}, 200, &reply)
		if reply.Path != path || reply.Remaining != remaining {
			t.Fatalf("%s %s: %+v", action, path, reply)
		}
	}
	refuse := func(path, action, code string) {
		t.Helper()
		studioGitCode(t, h.handleGitResolve, "resolve", map[string]string{"path": path, "action": action}, 409, code)
	}
	refuse("mark.txt", "mark", "git_conflict_markers")
	studioGitWrite(t, dir, "mark.txt", "main\r\n>>>>>>> side\r\n")
	refuse("mark.txt", "mark", "git_conflict_markers")
	refuse("gone.txt", "ours", "git_stage_missing")
	if err := os.Remove(filepath.Join(dir, "mark.txt")); err != nil {
		t.Fatal(err)
	}
	refuse("mark.txt", "mark", "git_file_missing")
	studioGitWrite(t, dir, "mark.txt", "Heading\n=======\nmain and side\n")
	resolve("mark.txt", "mark", 4)
	refuse("mark.txt", "mark", "git_not_conflicted")
	resolve("ours.txt", "ours", 3)
	resolve("theirs.txt", "theirs", 2)
	resolve("gone.txt", "theirs", 1)
	resolve("drop.txt", "delete", 0)
	for name, want := range map[string]string{"mark.txt": "Heading\n=======\nmain and side\n", "ours.txt": "main\n", "theirs.txt": "side\r\n", "gone.txt": "side\r\n"} {
		disk, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil || string(disk) != want || studioGitBlob(t, dir, ":"+name) != want {
			t.Fatalf("%s: disk %q, index %q, %v", name, disk, studioGitBlob(t, dir, ":"+name), err)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "drop.txt")); !os.IsNotExist(err) || git("ls-files", "--", "drop.txt") != "" {
		t.Fatalf("drop.txt is still there: %v", err)
	}
	if want := []string{"/workspace/ours.txt", "/workspace/theirs.txt", "/workspace/gone.txt", "/workspace/drop.txt"}; !slices.Equal(changed, want) {
		t.Fatalf("changed files %q, want %q", changed, want)
	}
}

func TestCodeStudioGitSearch(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	for name, content := range map[string]string{
		".gitignore":          "node_modules\n",
		"node_modules/dep.js": "// TODO ignored\n",
		"src/a[1].go":         "package a\n\n// TODO: tracked: one\r\n// TODOS are no match\n",
		"src/b.txt":           "TODO text\n",
		"new.go":              "// FIXME(me) new\n",
		"min.js":              "/* TODO " + strings.Repeat("x", 5000) + " */\n",
		"dash.md":             "--version\n",
	} {
		studioGitWrite(t, dir, name, content)
	}
	studioGitRun(t, dir, "add", "src", "min.js", ".gitignore")
	h.docker = studioGitFixture{dir: dir, env: []string{"GIT_TRACE=1"}}
	type result struct {
		Results   []codeStudioSearchResult
		Truncated bool
	}
	call := func(query string) (reply result) {
		t.Helper()
		studioGitCall(t, h.handleSearch, "../search?source=git&"+query, nil, 200, &reply)
		return reply
	}
	const tasks = "regex=true&whole=true&case=true&q=" + "%28TODO%7CFIXME%29"
	at := func(reply result) (list []string) {
		for _, item := range reply.Results {
			list = append(list, item.Path)
		}
		slices.Sort(list)
		return list
	}
	all := call(tasks)
	if want := []string{"/workspace/min.js", "/workspace/new.go", "/workspace/src/a[1].go", "/workspace/src/b.txt"}; !slices.Equal(at(all), want) || all.Truncated {
		t.Fatalf("tasks %+v", all)
	}
	for _, item := range all.Results {
		if item.PreviewTruncated != (item.Path == "/workspace/min.js") {
			t.Fatalf("unexpected preview coverage for %s", item.Path)
		}
		if item.Path == "/workspace/src/a[1].go" && (item.Line != 3 || item.Preview != "// TODO: tracked: one") || len(item.Preview) > codeStudioGitSearchPreview {
			t.Fatalf("result %+v", item)
		}
	}
	for query, want := range map[string][]string{
		tasks + "&path=/workspace/src":              {"/workspace/src/a[1].go", "/workspace/src/b.txt"},
		tasks + "&path=/workspace/src&include=*.go": {"/workspace/src/a[1].go"},
		tasks + "&include=*.go":                     {"/workspace/new.go", "/workspace/src/a[1].go"},
		tasks + "&exclude=src":                      {"/workspace/min.js", "/workspace/new.go"},
		tasks + "&path=/workspace/src/a%5B1%5D.go":  {"/workspace/src/a[1].go"},
		"q=--version":                               {"/workspace/dash.md"},
		"q=nothing-like-this":                       nil,
	} {
		if got := at(call(query)); !slices.Equal(got, want) {
			t.Fatalf("%s = %q, want %q", query, got, want)
		}
	}
	if cut := call(tasks + "&limit=2"); len(cut.Results) != 2 || !cut.Truncated {
		t.Fatalf("limit %+v", cut)
	}
	studioGitCode(t, h.handleSearch, "../search?source=git&regex=true&q=%28", nil, 400, "search_pattern_invalid")

	// More output than one answer holds: Git is stopped and the last line dropped.
	studioGitWrite(t, dir, "big.txt", strings.Repeat("needle "+strings.Repeat("y", 500)+"\n", codeStudioGitSearchBytes/400))
	if big := call("q=needle&limit=9999"); len(big.Results) != codeStudioSearchMaxLimit || !big.Truncated {
		t.Fatalf("big search: %d results, truncated %v", len(big.Results), big.Truncated)
	}
}

// The limit of a request reaches both backends; one result more shows that there are others.
func TestCodeStudioSearchLimitReachesBothBackends(t *testing.T) {
	for raw, want := range map[string]string{"": "201", "7": "8", "9999": "2001", "-1": "201"} {
		options, err := codeStudioSearchOptionsFromRequest(httptest.NewRequest(http.MethodGet, "/api/code-studio/search?q=x&limit="+raw, nil))
		if err != nil || options.Git {
			t.Fatalf("limit %q: %+v %v", raw, options, err)
		}
		local, err := buildCodeStudioSearchCommand(options)
		if err != nil || !strings.Contains(local[len(local)-1], `"limit":`+want+"}") {
			t.Fatalf("limit %q: local command %q %v", raw, local, err)
		}
		if remote := strings.Join(codeStudioSSHGrepArgs(options, "/d"), " "); !strings.Contains(remote, " -m "+want+" ") {
			t.Fatalf("limit %q: remote command %q", raw, remote)
		}
	}
	line := codeStudioWorkspaceRoot + "/a.go\x001:x\n"
	if results, more, err := parseCodeStudioGrepRecords(strings.Repeat(line, 8), 7); err != nil || len(results) != 7 || !more {
		t.Fatalf("%d results, more %v, %v", len(results), more, err)
	}
}

// A refused request never starts a command.
func TestCodeStudioGitRouteGuards(t *testing.T) {
	docker := &recordingCodeStudioDockerAPI{}
	h := codeStudioHandlers{server: testCodeStudioServerWithFakeCodeContainer(t, 1), docker: docker}
	hash := strings.Repeat("a", 40)
	type body = map[string]any
	for _, tc := range []struct {
		handler http.HandlerFunc
		query   string
		body    any
		status  int
		code    string
	}{
		{h.handleGitFile, "file?ref=HEAD&path=../x", nil, 400, "invalid_path"},
		{h.handleGitFile, "file?ref=HEAD&path=", nil, 400, "invalid_path"},
		{h.handleGitFile, "file?ref=HEAD&path=/etc/passwd", nil, 400, "invalid_path"},
		{h.handleGitFile, "file?ref=main&path=a", nil, 400, "git_invalid_ref"},
		{h.handleGitFile, "file?ref=--output=x&path=a", nil, 400, "git_invalid_ref"},
		{h.handleGitFile, "file?ref=:4&path=a", nil, 400, "git_invalid_ref"},
		{h.handleGitFile, "file?ref=HEAD%5E%5E&path=a", nil, 400, "git_invalid_ref"},
		{h.handleGitFile, "file?path=a", body{}, 405, "method_not_allowed"},
		{h.handleGitStageContent, "stage-content", body{"path": "../x", "expected_blob": hash, "content": ""}, 400, "invalid_path"},
		{h.handleGitStageContent, "stage-content", body{"path": "a", "expected_blob": "HEAD", "content": ""}, 400, "invalid_request"},
		{h.handleGitStageContent, "stage-content", body{"path": "a", "expected_blob": hash}, 400, "invalid_request"},
		{h.handleGitStageContent, "stage-content", body{"path": "a", "expected_blob": hash, "content": strings.Repeat("x", codeStudioGitFileLimit+1)}, 413, "file_too_large"},
		{h.handleGitStageContent, "stage-content", nil, 405, "method_not_allowed"},
		{h.handleGitGraph, "graph?path=../x", nil, 400, "invalid_path"},
		{h.handleGitGraph, "graph?q=a%0Ab", nil, 400, "invalid_request"},
		{h.handleGitGraph, "graph?scope=--all", nil, 400, "invalid_request"},
		{h.handleGitGraph, "graph?skip=20001", nil, 400, "git_graph_end"},
		{h.handleGitGraph, "graph", body{}, 405, "method_not_allowed"},
		{h.handleGitShow, "show?hash=-p", nil, 400, "git_invalid_ref"},
		{h.handleGitShow, "show?hash=HEAD", nil, 400, "git_invalid_ref"},
		{h.handleGitShow, "show?hash=" + hash + "0", nil, 400, "git_invalid_ref"},
		{h.handleGitBlame, "blame?path=a&rev=--contents", nil, 400, "git_invalid_ref"},
		{h.handleGitUndoCommit, "undo-commit", body{"head": "HEAD"}, 400, "git_invalid_ref"},
		{h.handleGitUndoCommit, "undo-commit", nil, 405, "method_not_allowed"},
		{h.handleGitCommit, "commit", body{"message": "x", "amend": true}, 400, "git_invalid_ref"},
		{h.handleGitCommit, "commit", body{"message": " ", "amend": true, "head": hash}, 400, "git_message_required"},
		{h.handleGitCommit, "commit", body{"message": "x", "paths": []string{"../x"}}, 400, "invalid_path"},
		{h.handleGitRemote, "remote", body{"action": "rename", "name": "a"}, 400, "invalid_request"},
		{h.handleGitRemote, "remote", body{"action": "remove", "name": "--all"}, 400, "git_remote_name_invalid"},
		{h.handleGitRemote, "remote", body{"action": "add", "name": "a", "url": "ext::sh -c id"}, 400, "git_remote_url_invalid"},
		{h.handleGitTag, "tag", body{"action": "create", "name": "-d", "hash": hash}, 400, "git_tag_name_invalid"},
		{h.handleGitTag, "tag", body{"action": "create", "name": "a:b", "hash": hash}, 400, "git_tag_name_invalid"},
		{h.handleGitTag, "tag", body{"action": "create", "name": "a", "hash": "main"}, 400, "git_invalid_ref"},
		{h.handleGitTag, "tag", body{"action": "push", "name": "a", "remote": "https://evil"}, 400, "git_remote_name_invalid"},
		{h.handleGitTag, "tag", body{"action": "force", "name": "a"}, 400, "invalid_request"},
		{h.handleGitResolve, "resolve", body{"path": "../x", "action": "mark"}, 400, "invalid_path"},
		{h.handleGitResolve, "resolve", body{"path": "a", "action": "--ours"}, 400, "invalid_request"},
		{h.handleGitResolve, "resolve", nil, 405, "method_not_allowed"},
	} {
		studioGitCode(t, tc.handler, tc.query, tc.body, tc.status, tc.code)
	}
	h.server.CfgMu.Lock()
	h.server.Cfg.VirtualDesktop.ReadOnly = true
	h.server.CfgMu.Unlock()
	for route, handler := range map[string]http.HandlerFunc{"stage-content": h.handleGitStageContent, "undo-commit": h.handleGitUndoCommit,
		"commit": h.handleGitCommit, "remote": h.handleGitRemote, "tag": h.handleGitTag, "resolve": h.handleGitResolve} {
		studioGitCode(t, handler, route, body{}, 403, "desktop_readonly")
	}
	if len(docker.commands) != 0 {
		t.Fatalf("refused requests ran %q", docker.commands)
	}
}
