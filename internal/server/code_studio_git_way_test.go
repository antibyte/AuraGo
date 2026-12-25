package server

import (
	"encoding/json"
	"maps"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// studioGitChange is one of the ways to bring files of a commit into the workspace. prepare
// makes the history for it. HEAD has only shared.txt of the files afterwards, and the disk too.
type studioGitChange struct {
	name    string
	prepare func(g *studioGitBench, files map[string]string)
	request func(g *studioGitBench) (path string, body map[string]any)
	clean   bool // refuses every file that Git does not know
	gone    bool // the files are only there on the way
}

// studioGitObstacle is something of the user that is on the disk where a file has to be.
type studioGitObstacle struct {
	name, path string
	named      string // in the answer
	loose      bool   // Git shows it as untracked
}

var studioGitTheirs = map[string]string{"shared.txt": "theirs\n", "loose.txt": "theirs\n", "own.log": "theirs\n", "app/x.txt": "theirs\n",
	"repo/x.txt": "theirs\n", "vendor/x.txt": "theirs\n", "place": "theirs\n", "dir/x.txt": "theirs\n", "Case.log": "theirs\n"}

var studioGitObstacles = []studioGitObstacle{
	{name: "untracked", path: "loose.txt", named: "loose.txt", loose: true},
	{name: "ignored", path: "own.log", named: "own.log"},
	{name: "ignored folder", path: "app/x.txt", named: "app/x.txt"},
	{name: "other repository", path: "repo/x.txt", named: "repo/x.txt", loose: true},
	{name: "ignored other repository", path: "vendor/x.txt", named: "vendor/x.txt"},
	{name: "folder for a file", path: "place/mine.txt", named: "place/mine.txt"},
	{name: "file for a folder", path: "dir", named: "dir"},
	{name: "other case", path: "case.log", named: "Case.log"},
}

func studioGitChanges() []studioGitChange {
	operation := func(kind, ref string) func(g *studioGitBench) (string, map[string]any) {
		return func(g *studioGitBench) (string, map[string]any) {
			return "git/operation", map[string]any{"kind": kind, "action": "start", "head": g.git("rev-parse", "HEAD"), "ref": ref}
		}
	}
	theirs := func(g *studioGitBench, files map[string]string) { g.branch("theirs", "main", files) }
	apart := func(g *studioGitBench, files map[string]string) {
		theirs(g, files)
		g.commit("on main", map[string]string{"main.txt": "main\n"})
	}
	remote := func(g *studioGitBench, files map[string]string) {
		origin := g.t.TempDir()
		studioGitRun(g.t, origin, "init", "-q", "--bare", "-b", "main")
		g.git("remote", "add", "origin", origin)
		g.git("push", "-q", "-u", "origin", "main")
		theirs(g, files)
		g.git("push", "-q", "origin", "theirs", "theirs:main")
		g.git("branch", "-q", "-D", "theirs")
	}
	stash := func(args ...string) func(g *studioGitBench, files map[string]string) {
		return func(g *studioGitBench, files map[string]string) {
			g.put(files)
			if args[0] == "tracked" {
				g.git("add", "-f", "-A")
				g.git("stash", "push", "-q")
			} else {
				g.git(append([]string{"stash", "push", "-q"}, args...)...)
			}
		}
	}
	apply := func(g *studioGitBench) (string, map[string]any) {
		return "git/stash", map[string]any{"action": "apply", "hash": g.git("rev-parse", "refs/stash")}
	}
	return []studioGitChange{
		{name: "checkout", prepare: theirs, request: func(g *studioGitBench) (string, map[string]any) {
			return "git/checkout", map[string]any{"hash": g.git("rev-parse", "theirs")}
		}},
		{name: "switch", prepare: theirs, request: func(*studioGitBench) (string, map[string]any) {
			return "git/branch", map[string]any{"action": "switch", "name": "theirs"}
		}},
		{name: "switch to a remote branch", prepare: remote, request: func(*studioGitBench) (string, map[string]any) {
			return "git/branch", map[string]any{"action": "switch", "name": "theirs"}
		}},
		{name: "pull", clean: true, prepare: remote, request: func(g *studioGitBench) (string, map[string]any) {
			return "git/sync", map[string]any{"action": "pull", "remote": "origin", "branch": "main", "upstream": "origin/main", "head": g.git("rev-parse", "HEAD")}
		}},
		{name: "merge forward", prepare: theirs, request: operation("merge", "theirs")},
		{name: "merge", prepare: apart, request: operation("merge", "theirs")},
		{name: "rebase onto", prepare: apart, request: operation("rebase", "theirs")},
		{name: "rebase of", gone: true, request: operation("rebase", "main"), prepare: func(g *studioGitBench, files map[string]string) {
			g.git("switch", "-q", "-c", "topic")
			g.commit("brings them", files)
			g.git("revert", "--no-edit", "HEAD")
			g.git("switch", "-q", "main")
			g.commit("on main", map[string]string{"main.txt": "main\n"})
			g.git("switch", "-q", "topic")
		}},
		{name: "cherry-pick", prepare: apart, request: operation("cherry-pick", "theirs")},
		{name: "revert", request: operation("revert", "removed"), prepare: func(g *studioGitBench, files map[string]string) {
			g.commit("brings them", files)
			g.git("revert", "--no-edit", "HEAD")
			g.git("tag", "removed")
		}},
		{name: "stash of known files", clean: true, prepare: stash("tracked"), request: apply},
		{name: "stash of new files", clean: true, prepare: stash("--all"), request: apply},
	}
}

// studioDiskIgnoresCase looks at the disk with the workspaces of the tests.
func studioDiskIgnoresCase(t *testing.T) bool {
	dir := t.TempDir()
	studioMust(t, os.WriteFile(filepath.Join(dir, "a"), nil, 0o600))
	_, err := os.Stat(filepath.Join(dir, "A"))
	return err == nil
}

func (g *studioGitBench) routes() {
	for path, handler := range map[string]http.HandlerFunc{"git/branch": g.handlers.handleGitBranch, "git/stage": g.handlers.handleGitStage, "git/commit": g.handlers.handleGitCommit} {
		g.mux.HandleFunc("/api/code-studio/"+path, handler)
	}
}

func (g *studioGitBench) send1(path string, body map[string]any) (code int, answer studioGitOperation, text string) {
	g.t.Helper()
	rec := g.send(g.one, http.MethodPost, path, body)
	if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil {
		g.t.Fatalf("%s: %v in %s", path, err, rec.Body)
	}
	return rec.Code, answer, strings.TrimSpace(rec.Body.String())
}

// Every change that writes files, and everything that can be in its way: nothing is replaced,
// the answer has the names, and the same request works as soon as the user has made room.
func TestCodeStudioGitReplacesNothing(t *testing.T) {
	ignoresCase := studioDiskIgnoresCase(t)
	for _, change := range studioGitChanges() {
		t.Run(change.name, func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				g := newStudioGitBench(b)
				g.routes()
				g.commit("a shared file", map[string]string{"shared.txt": "base\n"})
				change.prepare(g, studioGitTheirs)
				g.put(map[string]string{".git/info/exclude": "/app\n/vendor\n/place\n/dir\n"})
				if status := g.git("status", "--porcelain"); status != "" {
					t.Fatalf("not clean: %s", status)
				}
				saved := t.TempDir()
				copyAll := func(from, to string) {
					if output, err := exec.Command("cp", "-a", from+"/.", to).CombinedOutput(); err != nil {
						t.Fatalf("%v: %s", err, output)
					}
				}
				copyAll(g.root, saved)
				head := g.git("rev-parse", "HEAD")
				for _, obstacle := range studioGitObstacles {
					if obstacle.name == "other case" && !ignoresCase {
						continue
					}
					g.put(map[string]string{obstacle.path: "MINE\n"})
					top, _, _ := strings.Cut(obstacle.path, "/")
					if strings.Contains(obstacle.name, "repository") {
						studioGitRun(t, filepath.Join(g.root, top), "init", "-q")
					}
					before := g.files()
					path, body := change.request(g)
					code, answer, text := g.send1(path, body)
					dirty := change.clean && obstacle.loose && answer.Code == "git_dirty"
					if code != http.StatusConflict || !dirty && (answer.Code != "git_would_overwrite" || !slices.Equal(answer.Files.Paths, []string{obstacle.named})) {
						t.Errorf("%s: %d %s; %q is %q now", obstacle.name, code, text, obstacle.path, g.files()[obstacle.path])
					}
					if code == http.StatusConflict {
						sameSnapshot(t, obstacle.name, g.files(), before)
						if state := g.state(""); state.Operation != "" || g.git("rev-parse", "HEAD") != head {
							t.Errorf("%s: something has begun: %+v", obstacle.name, state)
						}
					}
					entries, err := os.ReadDir(g.root)
					studioMust(t, err)
					for _, entry := range entries {
						studioMust(t, os.RemoveAll(filepath.Join(g.root, entry.Name())))
					}
					copyAll(saved, g.root)
				}
				g.git("update-index", "-q", "--refresh")
				path, body := change.request(g)
				if code, _, text := g.send1(path, body); code != http.StatusOK {
					t.Fatalf("with nothing in the way: %d %s", code, text)
				}
				found := g.files()
				for name := range studioGitTheirs {
					want := studioGitTheirs[name]
					if change.gone {
						want = map[bool]string{true: "base\n"}[name == "shared.txt"]
					}
					if content, _ := os.ReadFile(filepath.Join(g.root, name)); string(content) != want {
						t.Errorf("%s is %q afterwards, want %q (%q)", name, content, want, found[name])
					}
				}
			})
		})
	}
}

// On a disk that takes "a" and "A" for the same name, a file can get other capitals: it is not in
// its own way. An ignored one with such a name is, whatever core.ignorecase says. For Linux:
// TMPDIR on a disk of Windows, or on a folder with chattr +F.
func TestCodeStudioGitWayOfOtherCase(t *testing.T) {
	if !studioDiskIgnoresCase(t) {
		t.Skip("this disk tells names apart by their case")
	}
	for _, setting := range []string{"true", "false"} {
		t.Run("ignorecase="+setting, func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				g := newStudioGitBench(b)
				g.commit("files", map[string]string{"readme.md": "read me\n", "docs/one.md": "one\n"})
				g.git("switch", "-q", "-c", "theirs")
				g.git("mv", "readme.md", "README.md")
				g.git("mv", "docs", "other")
				g.git("mv", "other", "Docs")
				g.git("commit", "-q", "-m", "other capitals")
				renamed := g.git("rev-parse", "HEAD")
				g.git("config", "core.ignorecase", "true")
				g.git("switch", "-q", "main")
				ignored := g.branch("ignored", "main", map[string]string{"Own.log": "theirs\n"})
				g.git("config", "core.ignorecase", setting)
				g.put(map[string]string{"own.log": "MINE\n"})
				code, answer, text := g.send1("git/checkout", map[string]any{"hash": ignored})
				if code != http.StatusConflict || !slices.Equal(answer.Files.Paths, []string{"Own.log"}) || g.read("/workspace/own.log") != "MINE\n" {
					t.Errorf("an ignored file: %d %s, %q", code, text, g.read("/workspace/own.log"))
				}
				// With the wrong setting Git itself refuses to go to such names.
				code, _, text = g.send1("git/checkout", map[string]any{"hash": renamed})
				if setting == "true" && code != http.StatusOK || g.read("/workspace/README.md") != "read me\n" || g.read("/workspace/Docs/one.md") != "one\n" {
					t.Errorf("other capitals: %d %s", code, text)
				}
			})
		})
	}
}

// A project from a disk that takes "a" and "A" for the same name brings core.ignorecase along. Here
// both names are there, and one of them is only the user's.
func TestCodeStudioGitWayOfCapitalsOnADiskThatTellsThemApart(t *testing.T) {
	if studioDiskIgnoresCase(t) {
		t.Skip("this disk does not tell capitals apart")
	}
	for _, step := range []string{"git/checkout", "git/operation"} {
		t.Run(step, func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				g := newStudioGitBench(b)
				g.routes()
				g.commit("files", map[string]string{"tree/readme": "shared\n"})
				g.git("switch", "-q", "-c", "theirs")
				g.git("rm", "-q", "tree/readme")
				theirs := g.commit("a file now", map[string]string{"tree": "theirs\n"})
				g.git("switch", "-q", "main")
				g.git("config", "core.ignorecase", "true")
				g.put(map[string]string{"tree/README": "MINE\n"})
				body := map[string]any{"hash": theirs}
				if step == "git/operation" {
					body = map[string]any{"kind": "merge", "action": "start", "ref": "theirs", "head": g.git("rev-parse", "HEAD")}
				}
				code, answer, text := g.send1(step, body)
				if code != http.StatusConflict || !slices.Equal(answer.Files.Paths, []string{"tree/README"}) || g.read("/workspace/tree/README") != "MINE\n" {
					t.Errorf("%d %s", code, text)
				}
			})
		})
	}
}

// Git moves a new file into the folder that the other side has given a new name.
func TestCodeStudioGitWayOfRenamedFolders(t *testing.T) {
	for _, kind := range []string{"merge", "cherry-pick", "rebase", "stash"} {
		t.Run(kind, func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				g := newStudioGitBench(b)
				g.commit("a folder", map[string]string{"old/deep/one.txt": "1\n1\n1\n", "old/deep/two.txt": "2\n2\n2\n", "old/three.txt": "3\n3\n3\n"})
				g.git("switch", "-q", "-c", "renamed")
				g.git("mv", "old", "new")
				g.git("commit", "-q", "-m", "renamed")
				ref := "theirs"
				switch kind {
				case "rebase": // the commit with the new file is made anew
					g.git("switch", "-q", "main")
					g.commit("on main", map[string]string{"old/deep/local.log": "theirs\n"})
					ref = "renamed"
				case "stash":
					g.git("switch", "-q", "main")
					g.put(map[string]string{"old/deep/local.log": "theirs\n"})
					g.git("add", "-f", "-A")
					g.git("stash", "push", "-q")
					g.git("switch", "-q", "renamed")
				default:
					g.branch("theirs", "main", map[string]string{"old/deep/local.log": "theirs\n"})
					g.git("switch", "-q", "renamed")
				}
				request := func() (int, studioGitOperation, string) {
					if kind == "stash" {
						return g.send1("git/stash", map[string]any{"action": "apply", "hash": g.git("rev-parse", "refs/stash")})
					}
					return g.send1("git/operation", map[string]any{"kind": kind, "action": "start", "head": g.git("rev-parse", "HEAD"), "ref": ref})
				}
				mine := filepath.Join(g.root, "new/deep/local.log")
				if kind == "rebase" {
					studioMust(t, os.MkdirAll(filepath.Dir(mine), 0o755))
				}
				studioMust(t, os.WriteFile(mine, []byte("MINE\n"), 0o644))
				before := g.files()
				if code, answer, text := request(); code != http.StatusConflict || answer.Code != "git_would_overwrite" || !slices.Equal(answer.Files.Paths, []string{"new/deep/local.log"}) {
					t.Errorf("%d %s; %q", code, text, g.files()["new/deep/local.log"])
				}
				sameSnapshot(t, "refused", g.files(), before)
				studioMust(t, os.Remove(mine))
				code, _, text := request()
				if content, _ := os.ReadFile(mine); string(content) != "theirs\n" {
					t.Errorf("with nothing in the way: %d %s; %q", code, text, content)
				}
			})
		})
	}
}

// Nobody can say where Git would move files to if too many have a new name. Then they stay in
// the folder that they were made in.
func TestCodeStudioGitWayOfTooManyRenames(t *testing.T) {
	g := newStudioGitBench(newCodeStudioKeepBench(t, false))
	files := map[string]string{}
	for i := range 1100 {
		files["old/"+strconv.Itoa(i)+".txt"] = strings.Repeat(strconv.Itoa(i)+"\n", 20)
	}
	g.commit("many files", files)
	g.branch("theirs", "main", map[string]string{"old/local.log": "theirs\n"})
	g.git("rm", "-q", "-r", "old")
	renamed := map[string]string{} // a name that stays the same would be enough for Git to find the file
	for name, content := range files {
		renamed["new/of-"+strings.TrimPrefix(name, "old/")] = content + "changed\n"
	}
	g.commit("renamed", renamed)
	g.put(map[string]string{"new/local.log": "MINE\n"})
	g.start(codeStudioGitDone, "merge", "theirs")
	if mine, theirs := g.read("/workspace/new/local.log"), g.read("/workspace/old/local.log"); mine != "MINE\n" || theirs != "theirs\n" {
		t.Errorf("new/local.log is %q, old/local.log %q", mine, theirs)
	}
}

func TestCodeStudioGitWayOfSubmodules(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		g.routes()
		source := t.TempDir()
		git := studioGitStart(t, source)
		commit := func(text string) {
			studioGitWrite(t, source, "s.txt", text)
			git("add", "-A")
			git("commit", "-q", "-m", text)
		}
		commit("one")
		without := g.git("rev-parse", "HEAD")
		g.git("-c", "protocol.file.allow=always", "submodule", "--quiet", "add", source, "sub")
		g.git("commit", "-q", "-m", "a submodule")
		first := g.git("rev-parse", "HEAD")
		commit("two")
		g.git("-C", "sub", "-c", "protocol.file.allow=always", "pull", "-q")
		g.git("commit", "-q", "-a", "-m", "a newer one")
		second := g.git("rev-parse", "HEAD")
		g.git("rm", "-q", "--cached", "sub", ".gitmodules")
		g.git("update-index", "--add", "--cacheinfo", "100644,"+g.git("hash-object", "-w", "a.txt")+",sub")
		file := g.git("commit-tree", "-p", second, "-m", "a file", g.git("write-tree"))
		g.git("reset", "-q", second)
		g.put(map[string]string{"sub/own.txt": "MINE\n"})
		checkout := func(hash string) (int, studioGitOperation, string) {
			t.Helper()
			code, answer, text := g.send1("git/checkout", map[string]any{"hash": hash})
			if content, err := os.ReadFile(filepath.Join(g.root, "sub/own.txt")); string(content) != "MINE\n" {
				t.Fatalf("sub/own.txt is lost: %v, %d %s", err, code, text)
			}
			return code, answer, text
		}
		if code, answer, text := checkout(file); code != http.StatusConflict || !slices.Equal(answer.Files.Paths, []string{"sub/"}) {
			t.Errorf("a file for a submodule: %d %s", code, text)
		}
		// Git leaves the folder where it is, also when it goes to a commit without it.
		for _, hash := range []string{first, second, without, second} {
			if code, _, text := checkout(hash); code != http.StatusOK {
				t.Fatalf("%s: %d %s", hash, code, text)
			}
		}
		g.git("checkout", "-q", without)
		studioMust(t, os.RemoveAll(filepath.Join(g.root, "sub/.git")), os.Remove(filepath.Join(g.root, "sub/s.txt")))
		g.put(map[string]string{".git/info/exclude": "/sub\n"})
		if code, answer, text := checkout(second); code != http.StatusConflict || !slices.Equal(answer.Files.Paths, []string{"sub/own.txt"}) {
			t.Errorf("a submodule for a folder: %d %s", code, text)
		}
	})
}

// A discard brings files back, and a conflict writes one side.
func TestCodeStudioGitWayOfOneFile(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		g.commit("files", map[string]string{"place": "base\n", "dir/x.txt": "base\n"})
		g.branch("side", "main", map[string]string{"a.txt": "side\n"})
		g.commit("on main", map[string]string{"a.txt": "main\n"})
		studioMust(t, os.Remove(filepath.Join(g.root, "place")), os.RemoveAll(filepath.Join(g.root, "dir")))
		g.put(map[string]string{"place/own.log": "MINE\n", "place/loose.txt": "loose\n", "dir": "MINE\n"})
		before := g.files()
		for path, files := range map[string][]string{"place": {"place/loose.txt", "place/own.log"}, "dir/x.txt": {"dir"}} {
			code, answer, text := g.send1("git/discard", map[string]any{"paths": []string{path}})
			if code != http.StatusConflict || answer.Code != "git_would_overwrite" || !slices.Equal(answer.Files.Paths, files) {
				t.Errorf("discard of %s: %d %s", path, code, text)
			}
			sameSnapshot(t, path, g.files(), before)
		}
		// The user discards what is in the way as well.
		if code, _, text := g.send1("git/discard", map[string]any{"paths": []string{"dir", "dir/x.txt"}}); code != http.StatusOK || g.read("/workspace/dir/x.txt") != "base\n" {
			t.Errorf("discard of both: %d %s", code, text)
		}
		studioMust(t, os.RemoveAll(filepath.Join(g.root, "place")))
		g.git("restore", ".")

		g.start(codeStudioGitConflicted, "merge", "side")
		studioMust(t, os.Remove(filepath.Join(g.root, "a.txt")))
		g.put(map[string]string{"a.txt/own.log": "MINE\n"})
		code, answer, text := g.send1("git/resolve", map[string]any{"path": "a.txt", "action": "theirs"})
		if code != http.StatusConflict || !slices.Equal(answer.Files.Paths, []string{"a.txt/own.log"}) || g.read("/workspace/a.txt/own.log") != "MINE\n" {
			t.Errorf("one side for a folder: %d %s", code, text)
		}
	})
}

func TestCodeStudioGitFolderMoves(t *testing.T) {
	moves := codeStudioGitMoves([]string{
		"R100", "old/deep/a.txt", "new/deep/a.txt", "R090", "old/deep/b.txt", "other/deep/b.txt", "R100", "lib/x/y/c.txt", "c.txt",
		"R100", "top.txt", "sub/top.txt", "R100", "same/a.txt", "same/b.txt", "R100", "x/x.txt", "y/x/x.txt", "R1", "cut"})
	want := codeStudioGitFolderMoves{"old/": {"new/", "other/"}, "lib/x/y/": {""}, "x/": {"y/x/"}}
	if !maps.EqualFunc(moves, want, slices.Equal) {
		t.Errorf("moves are %q, want %q", moves, want)
	}
	if names := moves.of([]string{"old/deep/new.txt", "older/new.txt", "lib/x/y/z/new.txt", "new.txt"}); !slices.Equal(names, []string{"new/deep/new.txt", "other/deep/new.txt", "z/new.txt"}) {
		t.Errorf("new names are %q", names)
	}
}
