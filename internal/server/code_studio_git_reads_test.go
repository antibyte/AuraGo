package server

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestCodeStudioGitReads(t *testing.T) {
	for command, reads := range map[string]bool{
		"status --porcelain=v1 -z": true, "diff --cached": true, "-c core.quotePath=false diff": true, "log -n 5": true,
		"branch -a": true, "branch --show-current": true, "branch -d old": false, "switch main": false,
		"stash list": true, "stash show abc": true, "stash push": false, "stash": false, "remote": true, "remote get-url origin": true,
		"remote add origin x": false, "config -z --get-regexp x": true, "config --local user.name x": false,
		"hash-object -t tree --stdin": true, "hash-object -w --stdin": false, "add -A": false, "commit -m x": false,
		"checkout -- a": false, "apply --cached -": false, "update-index --add": false, "tag -d -- v1": false, "reset": false,
		"init": false, "fetch": false, "": false, "-c a=b": false,
	} {
		if got := codeStudioGitReads(strings.Fields(command)); got != reads {
			t.Errorf("git %s: reads = %v", command, got)
		}
	}
}

// Looking at a repository must not get in the way of a commit in the terminal: Git would
// take the lock of the index to note the new times of the files.
func TestCodeStudioGitReadsTakeNoLock(t *testing.T) {
	for _, over := range []string{"container", "ssh"} {
		t.Run(over, func(t *testing.T) {
			h, dir := newStudioGitFixture(t)
			studioGitWrite(t, dir, "a.txt", "content\n")
			studioGitRun(t, dir, "add", "-A")
			studioGitRun(t, dir, "commit", "-m", "base")
			ws := ""
			if over == "ssh" {
				ws = "&ws=" + studioGitOverSSH(t, &h, dir)
			}
			touched := time.Now().Add(-time.Hour)
			if err := os.Chtimes(filepath.Join(dir, "a.txt"), touched, touched); err != nil {
				t.Fatal(err)
			}
			index := func() []byte {
				t.Helper()
				data, err := os.ReadFile(filepath.Join(dir, ".git", "index"))
				if err != nil {
					t.Fatal(err)
				}
				return data
			}
			before := index()
			studioGitCall(t, h.handleGitStatus, "status?"+ws, nil, 200, nil)
			studioGitCall(t, h.handleGitBlame, "blame?path=a.txt"+ws, nil, 200, nil)
			studioGitCall(t, h.handleGitLog, "log?path=a.txt"+ws, nil, 200, nil)
			if !bytes.Equal(index(), before) {
				t.Fatal("reading has written the index")
			}
			studioGitRun(t, dir, "status")
			if bytes.Equal(index(), before) {
				t.Fatal("this Git writes no index for new times: the test shows nothing")
			}
		})
	}
}

// A partial clone has only what was needed so far. Reading loads nothing behind the back of
// the user; switching to another branch still can.
func TestCodeStudioGitReadsLoadNothing(t *testing.T) {
	h, origin := newStudioGitFixture(t)
	studioGitRun(t, origin, "config", "uploadpack.allowFilter", "true")
	studioGitRun(t, origin, "config", "uploadpack.allowAnySHA1InWant", "true")
	studioGitWrite(t, origin, "a.txt", "old\n")
	studioGitWrite(t, origin, "b.txt", "other\n")
	studioGitRun(t, origin, "add", "-A")
	studioGitRun(t, origin, "commit", "-m", "old")
	old := studioGitRun(t, origin, "rev-parse", "HEAD")
	studioGitRun(t, origin, "branch", "side")
	studioGitWrite(t, origin, "a.txt", "new\n")
	studioGitWrite(t, origin, "b.txt", "another\n")
	studioGitRun(t, origin, "commit", "-am", "new")
	dir := t.TempDir()
	studioGitRun(t, dir, "clone", "--filter=blob:none", "file://"+filepath.ToSlash(origin), ".")
	studioGitRun(t, dir, "branch", "side", "origin/side")
	h.docker = studioGitFixture{dir: dir}
	blob := studioGitRun(t, origin, "rev-parse", old+":a.txt")
	missing := func() bool {
		t.Helper()
		return strings.Contains(studioGitRun(t, dir, "rev-list", "--objects", "--missing=print", "--all"), "?"+blob)
	}
	if !missing() {
		t.Fatal("the clone is complete: the test shows nothing")
	}
	other := exec.Command("git", "-C", dir, "cat-file", "blob", old+":b.txt")
	if other.Env = append(os.Environ(), codeStudioGitReadEnv...); other.Run() == nil {
		t.Skip("this Git cannot be told to load nothing")
	}
	studioGitCode(t, h.handleGitFile, studioGitFileQuery(old, "a.txt"), nil, 409, "git_object_missing")
	if !missing() {
		t.Fatal("reading has loaded an object")
	}
	studioGitCall(t, h.handleGitBranch, "branch", map[string]string{"action": "switch", "name": "side"}, 200, nil)
	if data, err := os.ReadFile(filepath.Join(dir, "a.txt")); err != nil || strings.TrimSpace(string(data)) != "old" {
		t.Fatalf("switched to %q, %v", data, err)
	}
}
