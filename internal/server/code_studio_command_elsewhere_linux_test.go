//go:build linux

package server

import (
	"archive/zip"
	"bytes"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// A command of the agent can bring in files from places that no snapshot looks at. These may
// be the only copies, so an undo has to ask before it deletes them. What a command writes
// itself goes without a question, also if a tool like npm or Git writes it.

// withStudioTools runs a test with the tools of this computer and with those of BusyBox.
func withStudioTools(t *testing.T, test func(t *testing.T)) {
	t.Run("usual tools", test)
	t.Run("BusyBox", func(t *testing.T) {
		useBusyBox(t)
		test(t)
	})
}

// onOtherFileSystem returns a folder that is on another file system than the workspace.
func (b *studioCommandBench) onOtherFileSystem() string {
	b.t.Helper()
	device := func(dir string) string { return b.sh("stat -c %d " + shellQuote(dir)) }
	for _, dir := range []string{"/dev/shm", "/var/tmp", "/tmp"} {
		place, err := os.MkdirTemp(dir, "aurago-elsewhere-")
		if err != nil {
			continue
		}
		b.t.Cleanup(func() { _ = os.RemoveAll(place) })
		if device(place) != device(b.root) {
			return place
		}
	}
	b.t.Skip("SKIPPED: this computer has no second file system to write to")
	return ""
}

func TestCodeStudioUndoAsksForTheOnlyCopy(t *testing.T) {
	const bring = `mv "$PLACE/.env" .env; mv "$PLACE/big.bin" big.bin; mv "$PLACE/one.txt" one.txt; mv "$PLACE/two.txt" own.txt; cat "$PLACE/three.txt" >old.txt; touch -r "$PLACE/three.txt" old.txt
echo new >new.txt; echo changed >changed.txt; mkdir made; echo in >made/in.txt`
	brought := []string{"/workspace/.env", "/workspace/big.bin", "/workspace/old.txt", "/workspace/one.txt", "/workspace/own.txt"}
	for _, place := range []string{"ignored folder", "same file system", "other file system"} {
		t.Run(place, func(t *testing.T) {
			withStudioTools(t, func(t *testing.T) {
				b := newStudioCommandBench(t)
				dir := map[string]string{"ignored folder": b.path("ignored"), "same file system": b.above + "/elsewhere"}[place]
				if dir == "" {
					dir = b.onOtherFileSystem()
				}
				t.Setenv("PLACE", dir)
				b.sh(`git init -q .; echo ignored >.gitignore; echo own >own.txt; echo old >old.txt; echo c >changed.txt; mkdir -p "$PLACE"
echo TOKEN=abcdefgh12345678 >"$PLACE/.env"; head -c 9000000 /dev/zero >"$PLACE/big.bin"; for f in one two three; do echo $f >"$PLACE/$f.txt"; done`)
				ctx, turn := b.begin()
				if result := b.command(ctx, bring); result.ExitCode != 0 {
					t.Fatalf("result = %+v", result)
				}
				c := b.end(turn)
				before := studioTree(t, b.root)
				refused := b.restore(http.StatusConflict, c.ID, false)
				if refused.Code != "checkpoint_stale" || !slices.Equal(refused.Conflicts, brought) || studioTree(t, b.root) != before {
					t.Fatalf("refused = %+v", refused)
				}
				lost := []string{"/workspace/.env", "/workspace/big.bin"}
				if refused.NotKept.Count != 2 || !slices.Equal(refused.NotKept.Paths, lost) {
					t.Errorf("before the undo: not kept %+v", refused.NotKept)
				}
				forced := b.restore(http.StatusOK, c.ID, true)
				if forced.NotKept.Count != 2 || !slices.Equal(forced.NotKept.Paths, lost) || len(forced.Kept) != 3 || forced.State != "restored" {
					t.Errorf("forced = %+v", forced)
				}
				if b.read("own.txt")+b.read("old.txt")+b.read("changed.txt") != "own\nold\nc\n" || b.read("one.txt") != "gone" || b.read("new.txt") != "gone" {
					t.Error("the undo is not complete")
				}
				for _, kept := range forced.Kept {
					want := map[string]string{"/workspace/one.txt": "one\n", "/workspace/own.txt": "two\n", "/workspace/old.txt": "three\n"}[kept.Path]
					if got := b.call(http.StatusOK, b.ws, http.MethodGet, "history/"+kept.ID, nil).Content; got != want {
						t.Errorf("%s: kept %q, want %q", kept.Path, got, want)
					}
				}
			})
		})
	}
}

// The time of a file says something only if the clock is right. When it was not, the undo
// asks once too often and never too seldom.
func TestCodeStudioUndoWithWrongClock(t *testing.T) {
	withStudioTools(t, func(t *testing.T) {
		b := newStudioCommandBench(t)
		later := time.Now().Add(time.Hour)

		// The clock was ahead when somebody wrote the file, and has been corrected since.
		b.sh("echo one >../one.txt")
		studioMust(t, os.Chtimes(b.above+"/one.txt", later, later))
		ctx, turn := b.begin()
		b.command(ctx, "cat ../one.txt >one.txt; touch -r ../one.txt one.txt; rm ../one.txt; echo new >new.txt")
		c := b.end(turn)
		if refused := b.restore(http.StatusConflict, c.ID, false); !slices.Equal(refused.Conflicts, []string{"/workspace/one.txt"}) {
			t.Errorf("a file from the future: %+v", refused)
		}
		b.restore(http.StatusOK, c.ID, true)

		// It is put back while the command runs.
		ctx, turn = b.begin()
		b.command(ctx, `echo a >a.txt; touch -r ../later "$TMPDIR"/aurago-turn.*/began`)
		c = b.end(turn)
		if len(c.Files) != 1 {
			t.Fatalf("files = %+v", c.Files)
		}
		b.restore(http.StatusOK, c.ID, false) // ../later was missing, so nothing was wrong
		b.sh("echo x >../later")
		studioMust(t, os.Chtimes(b.above+"/later", later, later))
		ctx, turn = b.begin()
		b.command(ctx, `echo a >a.txt; touch -r ../later "$TMPDIR"/aurago-turn.*/began`)
		c = b.end(turn)
		if refused := b.restore(http.StatusConflict, c.ID, false); !slices.Equal(refused.Conflicts, []string{"/workspace/a.txt"}) {
			t.Errorf("a clock that was put back: %+v", refused)
		}
	})
}

// Some file systems, and the stat of an old BusyBox, know only whole seconds. A file that
// was written right before the turn and one that the command writes at once have the same time
// then, unless the command waits.
func TestCodeStudioUndoWithWholeSeconds(t *testing.T) {
	stat, err := exec.LookPath("stat")
	if err != nil {
		t.Fatal(err)
	}
	for name, lines := range map[string]string{"old stat": "", "file system": `/^8|\||\.\//`} {
		t.Run(name, func(t *testing.T) {
			b := newStudioCommandBench(t)
			bin := t.TempDir()
			studioMust(t, os.WriteFile(filepath.Join(bin, "stat"), []byte("#!/bin/sh\n"+stat+` "$@" | sed '`+lines+`s/[.][0-9]\{9\}/.000000000/g'`+"\n"), 0o755))
			t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
			for range 3 {
				b.sh("echo one >../one.txt")
				ctx, turn := b.begin()
				b.command(ctx, "echo new >new.txt; cat ../one.txt >one.txt; touch -r ../one.txt one.txt; rm ../one.txt")
				c := b.end(turn)
				if refused := b.restore(http.StatusConflict, c.ID, false); !slices.Equal(refused.Conflicts, []string{"/workspace/one.txt"}) {
					t.Errorf("refused = %+v", refused)
				}
				b.restore(http.StatusOK, c.ID, true)
			}
		})
	}
}

// Packages, clones and builds are what a command writes itself: undoing them asks nothing,
// although the files in an archive or in a cache are much older.
func TestCodeStudioUndoOfInstalledFilesDoesNotAsk(t *testing.T) {
	var module bytes.Buffer
	archive := zip.NewWriter(&module)
	for name, content := range map[string]string{"go.mod": "module example.com/dep\n\ngo 1.21\n", "dep.go": "package dep\n\nfunc Name() string { return \"dep\" }\n"} {
		file, err := archive.CreateHeader(&zip.FileHeader{Name: "example.com/dep@v1.0.0/" + name, Modified: time.Unix(1500000000, 0)})
		studioMust(t, err)
		_, err = file.Write([]byte(content))
		studioMust(t, err)
	}
	studioMust(t, archive.Close())
	const goEnv = `export GOPROXY="file://$ELSEWHERE/proxy" GOSUMDB=off GOTOOLCHAIN=local GOFLAGS=-modcacherw GOCACHE="$ELSEWHERE/cache" CGO_ENABLED=0; `
	for _, test := range []struct{ name, tool, setup, command, made string }{
		{name: "git clone", tool: "git", setup: `git init -q "$ELSEWHERE/lib"; cd "$ELSEWHERE/lib"; echo l >l.txt; git add -A; git commit -qm l; touch -t 200001010000 l.txt .git/objects/*/*`,
			command: `git clone -q "$ELSEWHERE/lib" lib`, made: "lib/l.txt"},
		{name: "npm install", tool: "npm", setup: `git init -q .; mkdir "$ELSEWHERE/dep"; cd "$ELSEWHERE/dep"; echo '{"name":"dep","version":"1.0.0","bin":"cli.js"}' >package.json; echo '#!/usr/bin/env node' >cli.js; npm pack --silent >/dev/null
cd "$OLDPWD"; echo '{"name":"app","version":"1.0.0"}' >package.json`,
			command: `npm install --silent --no-audit --no-fund --offline "$ELSEWHERE/dep/dep-1.0.0.tgz"`, made: "node_modules/dep/cli.js"},
		{name: "go mod download", tool: "go", command: goEnv + `GOMODCACHE="$PWD/mod" go mod download`, made: "mod/example.com/dep@v1.0.0/dep.go"},
		{name: "go build", tool: "go", command: goEnv + `export GOMODCACHE="$ELSEWHERE/mod"; go mod vendor && go build -o app .`, made: "app"},
	} {
		t.Run(test.name, func(t *testing.T) {
			if path, err := exec.LookPath(test.tool); err != nil || strings.HasPrefix(path, "/mnt/") { // WSL also finds the npm of Windows
				t.Skipf("SKIPPED: %s is missing", test.tool)
			}
			b := newStudioCommandBench(t)
			t.Setenv("ELSEWHERE", b.above+"/elsewhere")
			b.sh(`mkdir "$ELSEWHERE"; mkdir -p "$ELSEWHERE/proxy/example.com/dep/@v"`)
			if test.tool == "go" {
				for name, content := range map[string]string{"go.mod": "module app\n\ngo 1.21\n\nrequire example.com/dep v1.0.0\n", "main.go": "package main\n\nimport \"example.com/dep\"\n\nfunc main() { println(dep.Name()) }\n",
					"../elsewhere/proxy/example.com/dep/@v/v1.0.0.info": `{"Version":"v1.0.0"}`, "../elsewhere/proxy/example.com/dep/@v/v1.0.0.mod": "module example.com/dep\n\ngo 1.21\n",
					"../elsewhere/proxy/example.com/dep/@v/v1.0.0.zip": module.String()} {
					b.put(name, content, 0o644)
				}
				b.sh(`export GOFLAGS=-mod=mod; ` + goEnv + `GOFLAGS="-mod=mod -modcacherw" GOMODCACHE="$ELSEWHERE/first" go mod tidy`)
			}
			b.sh(test.setup)
			ctx, turn := b.begin()
			if result := b.command(ctx, test.command); result.ExitCode != 0 || b.read(test.made) == "gone" {
				t.Fatalf("result = %+v", result)
			}
			c := b.end(turn)
			for _, f := range c.Files {
				if f.Mixed || f.Stale {
					t.Errorf("%s counts as brought in", f.Path)
				}
			}
			undone := b.restore(http.StatusOK, c.ID, false)
			if b.read(test.made) != "gone" || len(undone.Failed) > 0 {
				t.Errorf("undo = %+v", undone)
			}
			t.Logf("%d files, not kept: %s", len(c.Files), strings.Join(undone.NotKept.Paths, " "))
		})
	}
}
