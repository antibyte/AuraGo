package server

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/codehistory"
)

// Commands of the agent can do anything to files. Undoing brings the workspace back byte
// by byte, with a repository around it, in it or without any.
func TestCodeStudioUndoOfCommandsIsExact(t *testing.T) {
	const large = `head -c 3000000 /dev/zero | tr '\000' `
	tests := []struct {
		name  string
		setup string
		turn  []string // commands, or "write <path> <content>" for the file tool
		did   []string
		git   bool // needs a repository
	}{
		{name: "nothing", setup: "echo a >a.txt", turn: []string{"cat a.txt >/dev/null; touch a.txt; cp a.txt b; mv b a.txt"}},
		{name: "created in new folders", turn: []string{"mkdir -p src/deep/hollow; echo new >src/deep/new.go"},
			did: []string{"created src/", "created src/deep/", "created src/deep/hollow/", "created src/deep/new.go"}},
		{name: "changed bytes and line ends", setup: `printf 'one\r\ntwo\000\377\r\n' >a.txt; printf '' >empty`,
			turn: []string{`printf 'one\ntwo\n' >a.txt; echo full >empty`}, did: []string{"modified a.txt", "modified empty"}},
		{name: "permission bits", setup: "echo run >run.sh; chmod 750 run.sh; echo x >x; chmod 600 x", turn: []string{"chmod 644 run.sh; rm x"},
			did: []string{"modified run.sh", "deleted x"}},
		{name: "moved, twice, back and edited", setup: "echo a >a.txt; echo b >b.txt; echo c >c.txt; echo d >d.txt",
			turn: []string{"mv a.txt a1; mv b.txt b1; mv c.txt c1; mv d.txt d1", "mv a1 a2; mv b1 b.txt; echo more >>c1"},
			did:  []string{"moved a.txt > a2", "moved c.txt > c1", "moved d.txt > d1"}},
		{name: "names in upper case", setup: "echo r >readme.md; mkdir d; echo b >d/b.txt", turn: []string{"mv readme.md README.md; mv d/b.txt d/B.txt"},
			did: []string{"moved readme.md > README.md", "moved d/b.txt > d/B.txt"}},
		{name: "folder deleted", setup: "mkdir -p a/y a/hollow/in; echo x >a/x.txt; echo z >a/y/z.txt", turn: []string{"rm -r a"},
			did: []string{"deleted a/", "deleted a/x.txt", "deleted a/y/", "deleted a/y/z.txt", "deleted a/hollow/", "deleted a/hollow/in/"}},
		{name: "folder moved, one file edited", setup: "mkdir -p a/y; echo x >a/x.txt; echo z >a/y/z.txt", turn: []string{"mv a b", "write b/x.txt edited"},
			did: []string{"deleted a/", "deleted a/y/", "created b/", "created b/y/", "moved a/x.txt > b/x.txt", "moved a/y/z.txt > b/y/z.txt"}},
		{name: "file and folder change places", setup: "echo file >a; mkdir b; echo x >b/x.txt", turn: []string{"rm a; mkdir a; echo y >a/y.txt; rm -r b; echo file >b"},
			did: []string{"deleted a", "created a/", "created a/y.txt", "deleted b/", "created b", "deleted b/x.txt"}},
		{name: "large files moved", setup: large + "A >a.bin; " + large + "B >b.bin; echo c >c.txt", turn: []string{"mv a.bin a2.bin; mv b.bin c.txt"},
			did: []string{"moved a.bin > a2.bin", "deleted b.bin", "modified c.txt"}},
		{name: "large files change places", setup: large + "A >a.bin; " + large + "B >b.bin; touch -t 200001010000 a.bin", turn: []string{"mv a.bin t; mv b.bin a.bin; mv t b.bin"},
			did: []string{"modified a.bin", "modified b.bin"}},
		{name: "large log rotated", setup: large + "L >log; echo old >log.1", turn: []string{"mv log.1 log.2; mv log log.1; echo new >log"},
			did: []string{"modified log", "modified log.1", "moved log.1 > log.2"}},
		{name: "permissions of large files", setup: large + "A >a.bin; " + large + "B >b.bin; chmod 640 a.bin b.bin", turn: []string{"chmod 755 a.bin; mv b.bin c.bin; chmod 700 c.bin"},
			did: []string{"modified a.bin", "moved b.bin > c.bin"}},
		{name: "links", setup: "echo a >a; ln -s a one; ln -s a two; ln -s /nowhere three; mkdir d", turn: []string{"rm one; ln -sf b two; ln -s d four; rm a; ln -s two a"},
			did: []string{"deleted one", "modified two", "created four", "modified a"}},
		{name: "strange names", setup: `mkdir ' sp ace'; echo 1 >' sp ace/it'"'"'s $HOME'; echo 2 >-n; echo 3 >'tab	ü|x'; echo 4 >'[a]*'; echo 5 >'%d'`,
			turn: []string{`rm -- ' sp ace/it'"'"'s $HOME' -n; echo new >'tab	ü|x'; echo new >'[a]*'; mv '%d' '%s "q"'`},
			did:  []string{"deleted  sp ace/it's $HOME", "deleted -n", "modified tab	ü|x", "modified [a]*", `moved %d > %s "q"`}},
		{name: "file tool and commands", setup: "echo a >a.txt; echo b >b.txt", turn: []string{"write a.txt agent", "sed -i s/agent/command/ a.txt; rm b.txt", "write b.txt again", "write c.txt new", "rm c.txt"},
			did: []string{"modified a.txt", "modified b.txt"}},
		{name: "changed since the last commit", git: true, setup: "echo a >a.txt; echo b >b.txt; git add -A; git commit -q --allow-empty -m 1; echo dirty >a.txt; echo staged >b.txt; git add b.txt; echo u >u.txt",
			turn: []string{"rm a.txt u.txt; echo x >b.txt"}, did: []string{"deleted a.txt", "deleted u.txt", "modified b.txt"}},
		{name: "Git moves and commits", git: true, setup: "echo a >a.txt; echo b >b.txt; git add -A; git commit -q --allow-empty -m 1", turn: []string{"git mv a.txt c.txt; echo x >b.txt; git -c user.name=a -c user.email=a@example.invalid commit -qam 2"},
			did: []string{"moved a.txt > c.txt", "modified b.txt"}},
		{name: "converted contents", git: true, setup: `printf '*.bat text eol=crlf\n*.big filter=big\n*.id ident\n' >.gitattributes
git config filter.big.clean "sh -c 'cat >/dev/null; echo pointer'"; git config filter.big.smudge "sh -c 'cat >/dev/null; echo content'"
printf 'x\r\n' >x.bat; echo content >y.big; printf '$Id$\n' >z.id; git add -A; git commit -qm 1; rm x.bat y.big z.id; git checkout -q .`,
			turn: []string{"rm x.bat y.big z.id"}, did: []string{"deleted x.bat", "deleted y.big", "deleted z.id"}},
		{name: "repositories inside", git: true, setup: `git init -q ../lib; (cd ../lib; echo l >l.txt; git add -A; git commit -qm l); git -c protocol.file.allow=always submodule --quiet add "$(cd ../lib; pwd)" sub; git commit -qm sub
git init -q own; (cd own; echo o >o.txt; git add -A; git commit -qm o; echo new >n.txt)`,
			turn: []string{"echo x >sub/l.txt; echo x >sub/s.txt; rm own/o.txt own/n.txt"}, did: []string{"modified sub/l.txt", "created sub/s.txt", "deleted own/o.txt", "deleted own/n.txt"}},
		{name: "a file that Git ignores from now on", git: true, setup: "echo a >a.log; mkdir out", turn: []string{"echo '*.log' >.gitignore; echo out >>.gitignore; echo x >a.log; echo i >out/ignored"},
			did: []string{"created .gitignore", "modified a.log"}},
	}
	for _, repo := range []string{"without Git", "repository", "in a repository"} {
		t.Run(repo, func(t *testing.T) {
			b := newStudioCommandBench(t)
			switch repo {
			case "repository":
				b.sh("git init -q .; git commit -q --allow-empty -m 0")
			case "in a repository":
				b.sh("cd ..; git init -q .; echo outside >outside.txt; git add -A; git commit -qm 0")
			}
			for _, test := range tests {
				if test.git && repo == "without Git" {
					continue
				}
				t.Run(test.name, func(t *testing.T) {
					b.t, b.studioUndoBench.t, b.codeStudioHistoryBench.t = t, t, t
					b.sh(`find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +; rm -rf ../lib "$(git rev-parse --git-dir 2>/dev/null || echo none)/modules"; ` + test.setup)
					if test.name == "a file that Git ignores from now on" {
						b.sh("touch out/kept") // an untracked file in a folder that is ignored later
					}
					if repo != "without Git" && !test.git && len(test.name)%2 == 0 { // half of them as files that Git has
						b.sh("git add -A .; git commit -q --allow-empty -m 1")
					}
					before := studioTree(t, b.root)
					ctx, turn := b.begin()
					for _, step := range test.turn {
						if file, ok := strings.CutPrefix(step, "write "); ok {
							path, content, _ := strings.Cut(file, " ")
							b.write(ctx, path, content)
						} else if result := b.command(ctx, step); result.ExitCode != 0 {
							t.Fatalf("%s: %+v", step, result)
						}
					}
					c := b.end(turn)
					b.expectKinds(c, test.did...)
					if !c.Commands || c.Truncated || c.Interrupted || c.Unlisted > 0 || !c.Compared {
						t.Errorf("checkpoint = %+v", c)
					}
					for _, f := range c.Files {
						if !f.Restorable || f.Stale || f.Mixed {
							t.Errorf("file = %+v", f)
						}
					}
					if len(test.did) > 0 {
						if undone := b.restore(http.StatusOK, c.ID, false); undone.State != "restored" || len(undone.Failed)+len(undone.KeptFolders) > 0 {
							t.Errorf("undo = %+v", undone)
						}
					}
					now := studioTree(t, b.root)
					if test.name == "a file that Git ignores from now on" { // what is ignored is not part of it
						now = regexp.MustCompile(`(?m)^out/ignored .*\n`).ReplaceAllString(now, "")
					}
					if now != before {
						t.Errorf("before the turn:\n%s\nafter the undo:\n%s", before, now)
					}
					if left := b.leftovers(); len(left) > 0 {
						t.Errorf("left behind: %q", left)
					}
				})
			}
		})
	}
}

// Looking at a repository changes nothing in it and runs nothing that belongs to it, even
// while another Git command holds its lock.
func TestCodeStudioCommandLeavesGitAlone(t *testing.T) {
	b := newStudioCommandBench(t)
	b.sh(`cd ..; git init -q .; cd ws; mkdir .hooks; ran="$PWD/../../ran"
printf '#!/bin/sh\necho "$0" >>"%s"\n' "$ran" >.hooks/post-index-change; chmod 755 .hooks/post-index-change; cp .hooks/post-index-change .hooks/monitor
echo '*.f filter=f' >.gitattributes; echo one >one.txt; echo two >two.txt; echo f >x.f; git add -A; git commit -qm 1
echo stashed >one.txt; git stash -q; echo staged >two.txt; git add two.txt; echo dirty >>two.txt
git config filter.f.process "$PWD/.hooks/monitor"; git config filter.f.clean "sh -c 'echo clean >>$ran; cat'"
git config core.hooksPath "$PWD/.hooks"; git config core.fsmonitor "$PWD/.hooks/monitor"; git config core.untrackedCache true
sleep 1; touch one.txt x.f; rm -f "$ran"; touch ../.git/index.lock`)
	before := b.gitState()
	ctx, turn := b.begin()
	b.command(ctx, "echo x >one.txt; rm x.f")
	c := b.end(turn)
	b.expectKinds(c, "modified one.txt", "deleted x.f")
	b.restore(http.StatusOK, c.ID, false)
	if b.gitState() != before {
		t.Error("the repository has changed")
	}
	if ran, err := os.ReadFile(b.above + "/../ran"); err == nil {
		t.Errorf("it ran programs of the repository:\n%s", ran)
	}
	if b.read("one.txt") != "one\n" || b.read("x.f") != "f\n" {
		t.Error("the undo is not complete")
	}
}

// What the user saves while a command runs is not part of the turn, and a file that both
// have written is counted.
func TestCodeStudioCommandAndTheUser(t *testing.T) {
	b := newStudioCommandBench(t)
	b.sh("echo a >a.txt; echo b >b.txt; echo c >c.txt")
	during := func(ctx context.Context, script string, act func()) {
		done := make(chan struct{})
		go func() {
			defer close(done)
			b.command(ctx, `touch ../running; while [ -e ../running ]; do sleep 0.05; done; `+script)
		}()
		for {
			if _, err := os.Stat(b.above + "/running"); err == nil {
				break
			}
			time.Sleep(20 * time.Millisecond)
		}
		act()
		studioMust(t, os.Remove(b.above+"/running"))
		<-done
	}
	save := func(rel, content string) {
		b.call(http.StatusOK, b.ws, http.MethodPut, "file", map[string]any{"path": "/workspace/" + rel, "content": content})
	}
	ctx, turn := b.begin()
	during(ctx, "echo agent >a.txt", func() { save("b.txt", "user"); save("new.txt", "user") })
	c := b.end(turn)
	b.expectKinds(c, "modified a.txt")
	if c.Truncated {
		t.Errorf("checkpoint = %+v", c)
	}

	ctx, turn = b.begin()
	during(ctx, "echo agent >c.txt; echo agent >>b.txt", func() { save("b.txt", "user 2") })
	c = b.end(turn)
	b.expectKinds(c, "modified c.txt")
	if !c.Truncated || c.Unlisted != 1 {
		t.Errorf("a file that both have written: %+v", c)
	}

	ctx, turn = b.begin()
	during(ctx, "echo agent 2 >a.txt", func() { b.handlers.notifyWorkspaceChange(b.ws) }) // such as another branch
	c = b.end(turn)
	b.expectKinds(c)
	if !c.Truncated || c.Unlisted != 1 {
		t.Errorf("anything can have changed: %+v", c)
	}

	// The user edits a file of the command afterwards.
	ctx, turn = b.begin()
	b.command(ctx, "echo agent 3 >a.txt; rm c.txt")
	c = b.end(turn)
	save("a.txt", "user after")
	refused := b.restore(http.StatusConflict, c.ID, false)
	if !slices.Equal(refused.Conflicts, []string{"/workspace/a.txt"}) || b.read("c.txt") != "gone" {
		t.Errorf("refused = %+v", refused)
	}
	forced := b.restore(http.StatusOK, c.ID, true)
	if b.read("a.txt") != "agent 2\n" || b.read("c.txt") != "agent\n" || len(forced.Kept) != 1 {
		t.Errorf("forced = %+v", forced)
	}
	if got := b.versions("a.txt"); len(got) < 4 || got[0] != codehistory.SourceCheckpoint || got[1] != codehistory.SourceBaseline ||
		got[2] != codehistory.SourceSave || got[3] != codehistory.SourceAgent { // the baseline is the promise of the undo
		t.Errorf("history = %q", got)
	}
}

// A command that is stopped does not go on in the background, and what it did can be
// undone.
func TestCodeStudioCommandStopped(t *testing.T) {
	b := newStudioCommandBench(t)
	b.sh("echo a >a.txt; echo b >b.txt")
	ctx, turn := b.begin()
	stopped, stop := context.WithCancel(ctx)
	defer stop()
	failed := make(chan error, 1)
	go func() {
		_, err := b.agent().Exec(stopped, "echo agent >a.txt; (sleep 600; echo late >b.txt) & sleep 600; echo late >b.txt", codeStudioWorkspaceRoot, 0)
		failed <- err
	}()
	for b.read("a.txt") != "agent\n" {
		time.Sleep(20 * time.Millisecond)
	}
	stop()
	if err := <-failed; !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v", err)
	}
	c := b.end(turn)
	b.expectKinds(c, "modified a.txt")
	if c.Truncated || strings.Contains(b.sh("ps -eo args"), "sleep 600") {
		t.Errorf("the command goes on, or the checkpoint is not complete: %+v", c)
	}
	b.restore(http.StatusOK, c.ID, false)
	if b.read("a.txt") != "a\n" {
		t.Error("the undo is not complete")
	}
}

// The connection is lost and comes back while a command runs. Nobody waits for the command
// any more, so it is ended, and what it did can be undone.
func TestCodeStudioCommandAfterLostConnection(t *testing.T) {
	b := newStudioCommandBench(t)
	b.sh("echo a >a.txt; echo b >b.txt")
	ctx, turn := b.begin()
	go func() {
		for b.read("a.txt") != "agent\n" {
			time.Sleep(20 * time.Millisecond)
		}
		b.connect(true)
	}()
	if result, err := b.agent().Exec(ctx, "echo agent >a.txt; sleep 600; echo late >b.txt", codeStudioWorkspaceRoot, 0); err == nil && result.ExitCode >= 0 {
		t.Fatalf("the command came back: %+v", result)
	}
	c := b.end(turn)
	b.expectKinds(c, "modified a.txt")
	if c.Truncated || strings.Contains(b.sh("ps -eo args"), "sleep 600") {
		t.Errorf("the command goes on, or the checkpoint is not complete: %+v", c)
	}
	b.restore(http.StatusOK, c.ID, false)
	if b.read("a.txt") != "a\n" || b.read("b.txt") != "b\n" {
		t.Error("the undo is not complete")
	}
}

// A command can bring in files from places that nobody has looked at. An undo does not
// destroy what may be their only copy without asking, and it does not touch a file with a
// name that Code Studio cannot use.
func TestCodeStudioCommandBringsFilesIn(t *testing.T) {
	b := newStudioCommandBench(t)
	b.sh(`git init -q .; mkdir ignored; echo ignored >.gitignore; echo one >ignored/one.txt; echo two >../two.txt; echo own >own.txt; echo c >c.txt
echo 1 >'back\slash'; echo 2 >'a\b'; sleep 1.1`)
	ctx, turn := b.begin()
	b.command(ctx, `mv ignored/one.txt one.txt; mv ../two.txt own.txt; echo x >c.txt; cp c.txt new.txt; mv 'back\slash' slash.txt; echo 3 >'a\b'`)
	c := b.end(turn)
	b.expectKinds(c, "created one.txt", "modified own.txt", "modified c.txt", "created new.txt", "created slash.txt")
	if c.Unlisted != 2 || !c.Truncated {
		t.Errorf("names with a backslash: %+v", c)
	}
	refused := b.restore(http.StatusConflict, c.ID, false)
	if want := []string{"/workspace/one.txt", "/workspace/own.txt", "/workspace/slash.txt"}; !slices.Equal(refused.Conflicts, want) || b.read("new.txt") != "x\n" {
		if b.sh("stat -c %W c.txt") == "0\n" {
			t.Skip("this file system does not know when a file was created")
		}
		t.Fatalf("conflicts = %q", refused.Conflicts)
	}
	forced := b.restore(http.StatusOK, c.ID, true)
	if len(forced.Kept) != 3 || b.read("own.txt") != "own\n" || b.read("one.txt") != "gone" || b.read("c.txt") != "c\n" || b.read(`a\b`) != "3\n" {
		t.Fatalf("forced = %+v", forced)
	}
	if version := b.call(http.StatusOK, b.ws, http.MethodGet, "history/"+forced.Kept[0].ID, nil); version.Content != "one\n" {
		t.Errorf("kept %q", version.Content)
	}
}

// The command always runs. When its changes cannot be recorded, the checkpoint says so.
func TestCodeStudioCommandWithoutSnapshot(t *testing.T) {
	b := newStudioCommandBench(t)
	b.sh("echo a >a.txt")
	for _, broken := range []string{"before", "after"} {
		looks := 0
		b.onCommand(func(line string) bool {
			if !strings.Contains(line, "aurago-turn") {
				return false
			}
			looks++
			return broken == "before" || looks == 2
		})
		ctx, turn := b.begin()
		if result := b.command(ctx, "echo agent >a.txt; echo done; exit 3"); result.ExitCode != 3 || result.Output != "done\n" {
			t.Fatalf("%s: %+v", broken, result)
		}
		b.onCommand(nil)
		if c := b.end(turn); !c.Commands || !c.Truncated || len(c.Files) != 0 {
			t.Errorf("%s: %+v", broken, c)
		}
	}
	b.sh(`rm -rf "$TMPDIR"/aurago-turn.*`)

	limit := codeStudioSnapshotFiles
	defer func() { codeStudioSnapshotFiles = limit }()
	codeStudioSnapshotFiles = 20
	b.sh("mkdir many; cd many; for i in $(seq 30); do echo $i >$i; done")
	looks := 0
	b.onCommand(func(line string) bool {
		if strings.Contains(line, "aurago-turn") {
			looks++
		}
		return false
	})
	ctx, turn := b.begin()
	b.command(ctx, "rm many/1")
	b.command(ctx, "rm many/2")
	if c := b.end(turn); !c.Truncated || len(c.Files) != 0 || looks != 1 || len(b.leftovers()) > 0 {
		t.Errorf("a large workspace: looked at %d times, %+v", looks, c)
	}

	// The connection is lost while a command runs.
	codeStudioSnapshotFiles = limit
	b.onCommand(nil)
	ctx, turn = b.begin()
	b.write(ctx, "a.txt", "written before")
	b.onCommand(func(line string) bool {
		if strings.Contains(line, "lost") {
			b.onCommand(nil)
			b.connect(false)
		}
		return false
	})
	if result, err := b.agent().Exec(ctx, "echo lost >a.txt", codeStudioWorkspaceRoot, 0); err == nil && result.ExitCode >= 0 {
		t.Fatalf("the command came back: %+v", result)
	}
	c := turn.finish(context.Background())
	if c["state"] != codehistory.CheckpointSealed || c["truncated"] != true || c["file_count"] != 1 {
		t.Errorf("after the lost connection: %v", c)
	}
	if shown := b.show(turn.main.id); shown.Compared || len(shown.Files) != 1 {
		t.Errorf("without a connection: %+v", shown)
	}
}

// The connection is lost in the middle of an undo: the answer says exactly what is back,
// and the rest can be undone later.
func TestCodeStudioUndoWithLostConnection(t *testing.T) {
	for name, short := range map[string]bool{"for a moment": true, "for longer": false} {
		t.Run(name, func(t *testing.T) { testCodeStudioUndoWithLostConnection(t, short) })
	}
}

func testCodeStudioUndoWithLostConnection(t *testing.T, short bool) {
	b := newStudioCommandBench(t)
	const files = 30
	b.sh("for i in $(seq 30); do echo before $i >$i.txt; done")
	ctx, turn := b.begin()
	b.command(ctx, "for i in $(seq 30); do echo after $i >$i.txt; done; echo new >new.txt")
	c := b.end(turn)
	if len(c.Files) != files+1 {
		t.Fatalf("checkpoint = %+v", c)
	}
	b.mu.Lock()
	b.short = short
	b.cut = func() bool { // when more files are back than answers can be missing
		back := 0
		for i := range files {
			if content, err := os.ReadFile(b.path(fmt.Sprintf("%d.txt", i+1))); err == nil && strings.HasPrefix(string(content), "before") {
				back++
			}
		}
		return back > codeStudioUndoWorkers
	}
	b.mu.Unlock()
	half := b.restore(http.StatusOK, c.ID, false)
	if len(half.Restored) == 0 || len(half.Failed) == 0 || len(half.Restored)+len(half.Failed) != files+1 || half.State != "sealed" {
		t.Fatalf("half = %+v", half)
	}
	for _, path := range half.Restored {
		if got := b.read(strings.TrimPrefix(path, "/workspace/")); !strings.HasPrefix(got, "before") {
			t.Errorf("%s is restored, but has %q", path, got)
		}
	}
	for _, f := range half.Failed {
		if !short && f.Code == "ssh_connection_lost" { // nobody can know
			continue
		}
		if got := b.read(strings.TrimPrefix(f.Path, "/workspace/")); !strings.HasPrefix(got, "after") && !strings.HasPrefix(got, "new") {
			t.Errorf("%s has failed with %s, but has %q", f.Path, f.Code, got)
		}
	}
	b.connect(true)
	if rest := b.restore(http.StatusOK, c.ID, false); rest.State != "restored" || len(rest.Restored) != len(half.Failed) || len(rest.Failed) > 0 {
		t.Errorf("rest = %+v", rest)
	}
	if b.read("7.txt") != "before 7\n" || b.read("new.txt") != "gone" {
		t.Error("the undo is not complete")
	}
}

// 20,000 files: the measured times are in the log. A command that changes more files than
// a checkpoint holds is shown as such, and the own files come first.
func TestCodeStudioCommandInALargeWorkspace(t *testing.T) {
	b := newStudioCommandBench(t)
	b.sh(`mkdir src node_modules; for d in $(seq 200); do mkdir src/$d; for f in $(seq 100); do echo $d $f >src/$d/$f.go; done; done
for f in $(seq 600); do echo $f >node_modules/$f.js; done; echo own >zebra.go; git init -q .; git add -A; git commit -qm 1`)
	measure := func(what string, run func()) {
		start := time.Now()
		run()
		t.Logf("%s: %v", what, time.Since(start).Round(time.Millisecond))
	}
	measure("a command without a turn", func() { b.command(t.Context(), "true") })
	ctx, turn := b.begin()
	measure("a command that changes nothing", func() { b.command(ctx, "true") })
	measure("a command that changes 3 files", func() { b.command(ctx, "echo x >src/7/7.go; rm src/8/8.go; echo new >src/9/new.go") })
	var c studioCheckpoint
	measure("the end of the turn", func() { c = b.end(turn) })
	b.expectKinds(c, "modified src/7/7.go", "deleted src/8/8.go", "created src/9/new.go")
	if c.Truncated {
		t.Errorf("checkpoint = %+v", c)
	}
	measure("undo of 3 files", func() { b.restore(http.StatusOK, c.ID, false) })

	ctx, turn = b.begin()
	measure("a command that deletes 601 files", func() { b.command(ctx, "rm -r node_modules zebra.go") })
	measure("the end of the turn", func() { c = b.end(turn) })
	kept := 0
	for _, f := range c.Files {
		if f.Restorable {
			kept++
		} else if f.Path == "/workspace/zebra.go" {
			t.Error("the own file has no place next to the dependencies")
		}
	}
	if len(c.Files) != 601 || kept != codehistory.DefaultLimits().CheckpointFiles || !c.Truncated {
		t.Errorf("%d files, %d kept, truncated %v", len(c.Files), kept, c.Truncated)
	}
	measure("undo of 500 files", func() {
		if undone := b.restore(http.StatusOK, c.ID, false); len(undone.Restored) != kept || b.read("zebra.go") != "own\n" {
			t.Errorf("undo: %d of %d files", len(undone.Restored), kept)
		}
	})

	ctx, turn = b.begin()
	measure("a command that creates 6,000 files", func() { b.command(ctx, "mkdir gen; for i in $(seq 6000); do echo $i >gen/$i; done") })
	measure("the end of the turn", func() { c = b.end(turn) })
	if listed := codehistory.DefaultLimits().CheckpointListed; len(c.Files)+len(c.Folders) != listed || c.Unlisted != 6001-listed || !c.Truncated {
		t.Errorf("%d files and %d folders, unlisted %d", len(c.Files), len(c.Folders), c.Unlisted)
	}
}
