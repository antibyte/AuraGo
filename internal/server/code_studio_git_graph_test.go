package server

import (
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// studioGitCommit makes a commit at a fixed minute, so the order of a graph is known.
func studioGitCommit(t *testing.T, dir string, minute int, message string, args ...string) string {
	t.Helper()
	at := "2026-12-20T10:" + strconv.Itoa(10+minute) + ":00+01:00"
	t.Setenv("GIT_AUTHOR_DATE", at)
	t.Setenv("GIT_COMMITTER_DATE", at)
	studioGitRun(t, dir, append([]string{"commit", "-q", "-m", message}, args...)...)
	return studioGitRun(t, dir, "rev-parse", "HEAD")
}

func TestCodeStudioGitGraph(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	call := func(query string) (graph codeStudioGitGraph) {
		t.Helper()
		studioGitCall(t, h.handleGitGraph, "graph?"+query, nil, 200, &graph)
		return graph
	}
	if empty := call(""); empty.Commits == nil || len(empty.Commits) != 0 || empty.Head != "" || empty.Branch != "main" || empty.More {
		t.Fatalf("repository without commits: %+v", empty)
	}

	studioGitWrite(t, dir, "old.txt", "one\ntwo\nthree\nfour\n")
	git("add", "-A")
	first := studioGitCommit(t, dir, 0, "first")
	git("mv", "old.txt", "new name.txt")
	second := studioGitCommit(t, dir, 1, "rename [it]")
	git("tag", "-a", "-m", "release", "v1.0")
	git("switch", "-q", "-c", "feature/x")
	studioGitWrite(t, dir, "side.txt", "side\n")
	git("add", "-A")
	side := studioGitCommit(t, dir, 2, "Added a side")
	git("switch", "-q", "main")
	studioGitWrite(t, dir, "new name.txt", "one\ntwo\nthree\nFOUR\n")
	third := studioGitCommit(t, dir, 3, "edit\n\nAdded in the body", "-a", "--author=J\u00f6rg <joerg@example.invalid>")
	t.Setenv("GIT_COMMITTER_DATE", "2026-12-20T10:20:00+01:00")
	git("merge", "-q", "--no-ff", "-m", "merge side", "feature/x")
	merge := git("rev-parse", "HEAD")
	git("update-ref", "refs/remotes/origin/main", third)
	git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main")
	git("switch", "-q", "feature/x")
	h.docker = studioGitFixture{dir: dir, env: []string{"GIT_TRACE=1"}}

	graph := call("")
	hashes := func(graph codeStudioGitGraph) (list []string) {
		for _, commit := range graph.Commits {
			list = append(list, commit.Hash)
		}
		return list
	}
	if want := []string{merge, third, side, second, first}; !slices.Equal(hashes(graph), want) || graph.More || graph.NextSkip != 5 {
		t.Fatalf("order %q, want %q: %+v", hashes(graph), want, graph)
	}
	if graph.Head != side || graph.Branch != "feature/x" || graph.DefaultHash != merge || len(graph.Revision) != 64 {
		t.Fatalf("header %+v", graph)
	}
	wantThird := codeStudioGitGraphCommit{Hash: third, Parents: []string{second}, Author: "J\u00f6rg", Email: "joerg@example.invalid",
		Date: "2026-12-20T10:13:00+01:00", Subject: "edit", Refs: []codeStudioGitGraphRef{{Type: "remote", Name: "origin/main"}}}
	if !reflect.DeepEqual(graph.Commits[1], wantThird) {
		t.Fatalf("commit %+v", graph.Commits[1])
	}
	if !slices.Equal(graph.Commits[0].Parents, []string{third, side}) || len(graph.Commits[4].Parents) != 0 || graph.Commits[4].Parents == nil {
		t.Fatalf("parents of merge and first commit: %+v", graph.Commits)
	}
	if want := []codeStudioGitGraphRef{{Type: "branch", Name: "feature/x", Current: true}}; !reflect.DeepEqual(graph.Commits[2].Refs, want) {
		t.Fatalf("current branch %+v", graph.Commits[2].Refs)
	}
	if want := []codeStudioGitGraphRef{{Type: "tag", Name: "v1.0"}}; !reflect.DeepEqual(graph.Commits[3].Refs, want) {
		t.Fatalf("annotated tag %+v", graph.Commits[3].Refs)
	}

	pages, skip := []string{}, 0
	for range 3 {
		page := call("limit=2&skip=" + strconv.Itoa(skip))
		if page.Revision != graph.Revision || page.More != (skip < 4) {
			t.Fatalf("page at %d: %+v", skip, page)
		}
		pages, skip = append(pages, hashes(page)...), page.NextSkip
	}
	if !slices.Equal(pages, hashes(graph)) {
		t.Fatalf("pages %q differ from one pass", pages)
	}

	for query, want := range map[string][]string{
		"scope=head":                             {side, second, first},
		"q=ADDED":                                {third, side},
		"q=" + url.QueryEscape("[it]"):           {second},
		"q=" + first[:10]:                        {first},
		"q=nothing+like+this":                    nil,
		"author=" + url.QueryEscape("J\u00f6rg"): {third},
		"author=studio%40&q=first":               {first},
		"path=side.txt":                          {side},
	} {
		if got := hashes(call(query)); !slices.Equal(got, want) {
			t.Fatalf("%s = %q, want %q", query, got, want)
		}
	}

	git("switch", "-q", "main")
	file := call("path=" + url.QueryEscape("new name.txt"))
	names := [][3]string{}
	for _, commit := range file.Commits {
		names = append(names, [3]string{commit.Hash, commit.Path, commit.OldPath})
	}
	if want := [][3]string{{third, "new name.txt", ""}, {second, "new name.txt", "old.txt"}, {first, "old.txt", ""}}; !reflect.DeepEqual(names, want) {
		t.Fatalf("file history %q, want %q", names, want)
	}
	if file.Revision == graph.Revision {
		t.Fatal("switching the branch must change the revision")
	}
	git("switch", "-q", "--detach", first)
	detached := call("scope=head")
	if detached.Branch != "" || !reflect.DeepEqual(detached.Commits[0].Refs, []codeStudioGitGraphRef{{Type: "head", Name: "HEAD", Current: true}}) {
		t.Fatalf("detached %+v", detached)
	}
	if err := os.Rename(filepath.Join(dir, ".git"), filepath.Join(dir, "gone")); err != nil {
		t.Fatal(err)
	}
	t.Setenv("GIT_CEILING_DIRECTORIES", filepath.ToSlash(filepath.Dir(dir)))
	studioGitCode(t, h.handleGitGraph, "graph", nil, 409, "git_not_repository")
}

// A merge compares with its first parent, a rename names both files, and the message comes
// back complete for the amend box.
func TestCodeStudioGitShowAndBlameRevision(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	studioGitWrite(t, dir, "old.txt", "one\ntwo\nthree\nfour\n")
	git("add", "-A")
	first := studioGitCommit(t, dir, 0, "first")
	git("switch", "-q", "-c", "side")
	git("mv", "old.txt", "new.txt")
	second := studioGitCommit(t, dir, 1, "rename\n\nWith a body\nof two lines")
	git("switch", "-q", "main")
	studioGitWrite(t, dir, "main.txt", "main\n")
	git("add", "-A")
	third := studioGitCommit(t, dir, 2, "main work")
	git("merge", "-q", "--no-ff", "-m", "merge side", "side")
	studioGitWrite(t, dir, "new.txt", "zero\none\ntwo\n")
	h.docker = studioGitFixture{dir: dir, env: []string{"GIT_TRACE=1"}}

	var commit codeStudioGitCommit
	studioGitCall(t, h.handleGitShow, "show?hash="+git("rev-parse", "HEAD"), nil, 200, &commit)
	if !slices.Equal(commit.Parents, []string{third, second}) || !reflect.DeepEqual(commit.Files, []codeStudioGitFileChange{{Path: "new.txt", Status: "R", OldPath: "old.txt"}}) {
		t.Fatalf("merge %+v", commit)
	}
	studioGitCall(t, h.handleGitShow, "show?hash="+second[:8], nil, 200, &commit)
	if commit.Hash != second || commit.Subject != "rename" || commit.Body != "With a body\nof two lines" || !strings.HasPrefix(commit.Diff, "diff --git a/old.txt b/new.txt\n") || commit.Truncated {
		t.Fatalf("rename %+v", commit)
	}
	studioGitCode(t, h.handleGitShow, "show?hash=deadbeef", nil, 404, "git_ref_not_found")

	var blame struct {
		Commit  string
		Missing bool
		Lines   []codeStudioGitBlameLine
	}
	studioGitCall(t, h.handleGitBlame, "blame?path=new.txt&rev=HEAD", nil, 200, &blame)
	if blame.Commit != git("rev-parse", "HEAD") || blame.Missing || len(blame.Lines) != 4 || blame.Lines[0].Hash != first || blame.Lines[3].Line != 4 {
		t.Fatalf("blame of HEAD must ignore the working file: %+v", blame)
	}
	studioGitCall(t, h.handleGitBlame, "blame?path=main.txt&rev="+second, nil, 200, &blame)
	if !blame.Missing || len(blame.Lines) != 0 {
		t.Fatalf("blame of a missing file %+v", blame)
	}
}

// With a branch the graph has its commits only, and the facts of the whole one.
func TestCodeStudioGitGraphOfBranch(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	studioGitWrite(t, dir, "a.txt", "one\n")
	git("add", "-A")
	first := studioGitCommit(t, dir, 0, "first")
	git("switch", "-q", "-c", "topic")
	git("mv", "a.txt", "b.txt")
	topic := studioGitCommit(t, dir, 1, "on topic")
	git("switch", "-q", "main")
	studioGitWrite(t, dir, "main.txt", "main\n")
	git("add", "-A")
	main := studioGitCommit(t, dir, 2, "on main")
	git("update-ref", "refs/remotes/origin/topic", first)
	git("update-ref", "refs/heads/origin/both", topic)
	git("update-ref", "refs/remotes/origin/both", first)
	h.docker = studioGitFixture{dir: dir}

	var whole codeStudioGitGraph
	studioGitCall(t, h.handleGitGraph, "graph?", nil, 200, &whole)
	for query, want := range map[string]string{
		"branch=topic":                                 topic + " " + first,
		"branch=refs/heads/topic":                      topic + " " + first,
		"branch=origin/topic":                          first,
		"branch=origin/both":                           topic + " " + first,
		"branch=refs/remotes/origin/both":              first,
		"branch=main&limit=1":                          main,
		"branch=topic&q=first":                         first,
		"branch=topic&q=" + main[:10]:                  "",
		"branch=topic&q=" + first[:10]:                 first,
		"branch=topic&author=studio%40":                topic + " " + first,
		"branch=topic&path=b.txt":                      topic + " " + first,
		"branch=main&path=main.txt":                    main,
		"branch=" + url.QueryEscape("refs/heads/main"): main + " " + first,
	} {
		var graph codeStudioGitGraph
		studioGitCall(t, h.handleGitGraph, "graph?"+query, nil, 200, &graph)
		var hashes []string
		for _, commit := range graph.Commits {
			hashes = append(hashes, commit.Hash)
			if commit.Hash == first && len(commit.Refs) == 0 {
				t.Errorf("%s: the labels of the other branches are missing", query)
			}
		}
		if got := strings.Join(hashes, " "); got != want {
			t.Errorf("%s = %s, want %s", query, got, want)
		}
		if graph.Head != whole.Head || graph.Branch != "main" || graph.Revision != whole.Revision || graph.Shallow {
			t.Errorf("%s: %+v differs from the whole graph", query, graph)
		}
		if tip, _, _ := strings.Cut(want, " "); !strings.Contains(query, "&") && graph.DefaultHash != tip {
			t.Errorf("%s: the last commit is %s", query, graph.DefaultHash)
		}
	}
	studioGitCode(t, h.handleGitGraph, "graph?branch=none", nil, 404, "git_branch_not_found")
	studioGitCode(t, h.handleGitGraph, "graph?branch=v1", nil, 404, "git_branch_not_found")
	studioGitCode(t, h.handleGitGraph, "graph?branch=topic&scope=head", nil, 400, "invalid_request")
	for _, name := range []string{"--all", "a..b", "$(id) x", "top*", "a%0Ab"} {
		if strings.Contains(name, " ") {
			name = url.QueryEscape(name)
		}
		studioGitCode(t, h.handleGitGraph, "graph?branch="+name, nil, 400, "git_invalid_ref")
	}
}
