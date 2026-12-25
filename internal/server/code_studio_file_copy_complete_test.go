package server

import (
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// A copy says that it is there only when all of it is.

// standIn puts a program of the test in front of the one with the same name. In the script
// "real" runs that one, and $to is its last argument.
func standIn(t *testing.T, name, script string) {
	t.Helper()
	real, err := exec.LookPath(name)
	if err != nil {
		t.Fatal(err)
	}
	folder := t.TempDir()
	script = "#!/bin/sh\nreal() { '" + real + "' \"$@\"; }\nfor to; do :; done\n" + script + "\n"
	if err := os.WriteFile(filepath.Join(folder, name), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", folder+string(os.PathListSeparator)+os.Getenv("PATH"))
}

// noRest fails when a hidden folder of a copy is still somewhere in the workspace.
func (b *codeStudioKeepBench) noRest() {
	b.t.Helper()
	for name := range studioSnapshot(b.t, b.root) {
		if strings.Contains(name, codeStudioCopyFolder) {
			b.t.Errorf("there is a rest: %q", name)
			return
		}
	}
}

func TestCodeStudioFileCopyIsComplete(t *testing.T) {
	const (
		whole   = "real \"$@\""
		saysAll = whole + "\n"
	)
	for _, tc := range []struct {
		name, cp string
		file     string // that is not or not completely in the copy
		status   int
		code     string
	}{
		{"killed", `mkdir "$to"; echo main.js >"$to/main.js"; kill -9 $$`, "", 502, "copy_failed"},
		{"killed at the end", saysAll + `kill -9 $$`, "", 502, "copy_failed"},
		{"forgets a file", saysAll + `rm "$to/lib/server.js"`, "lib/server.js", 502, "copy_failed"},
		{"forgets a file of socket.io", saysAll + `rm "$to/socket.io/server.js"; echo "cp: cannot open '$to/socket.io/server.js': Permission denied" >&2; exit 1`,
			"socket.io/server.js", 400, "permission_denied"},
		{"forgets a file called preserve.txt", saysAll + `rm "$to/preserve.txt"; echo "cp: cannot create regular file '$to/preserve.txt': No space left on device" >&2; exit 1`,
			"preserve.txt", 507, "disk_full"},
		{"BusyBox has no room", saysAll + `: >"$to/preserve.txt"; echo "cp: can't create '$to/preserve.txt': No space left on device" >&2; exit 1`,
			"preserve.txt", 507, "disk_full"},
		{"forgets an empty folder", saysAll + `rmdir "$to/empty"`, "empty", 502, "copy_failed"},
		{"forgets a link", saysAll + `rm "$to/link"`, "link", 502, "copy_failed"},
		{"cuts a file", saysAll + `echo x >"$to/lib/server.js"`, "lib/server.js", 502, "copy_failed"},
		{"cuts a file of socket.io", saysAll + `echo x >"$to/socket.io/server.js"; echo "cp: error writing '$to/socket.io/server.js': No space left on device" >&2; exit 1`,
			"socket.io/server.js", 507, "disk_full"},
		{"a name that sounds harmless", saysAll + `rm "$to/lib/server.js"; echo "cp: cannot open 'failed to preserve times for ': Input/output error" >&2; exit 1`,
			"lib/server.js", 502, "copy_failed"},
		{"a name that goes on in the next line", saysAll + `rm "$to/lib/server.js"; printf "cp: error reading 'a\ncp: failed to preserve b': Input/output error\n" >&2; exit 1`,
			"lib/server.js", 502, "copy_failed"},
		{"fails without a word", saysAll + `exit 1`, "", 502, "copy_failed"},
		{"fails with another code", saysAll + `echo "cp: failed to preserve times for '$to'" >&2; exit 2`, "", 502, "copy_failed"},

		{"owners and times, GNU", saysAll + `echo "cp: failed to preserve ownership for '$to/main.js': Operation not permitted
cp: preserving times for '$to/lib': Operation not permitted
cp: cannot create special file '$to/pipe': Operation not permitted" >&2; exit 1`, "", 200, ""},
		{"owners, BusyBox", saysAll + `echo "cp: can't preserve ownership of '$to/main.js': Operation not permitted
cp: can't create '$to/pipe': Operation not permitted" >&2; exit 1`, "", 200, ""},
		{"special files, BSD", saysAll + `echo "cp: /x/a socket is a socket (not copied).
cp: utimensat: /x/main.js: Operation not permitted" >&2; exit 1`, "", 200, ""},
		{"a warning", saysAll + `echo "cp: warning: something else" >&2`, "", 200, ""},
		{"a file goes meanwhile", saysAll + `rm "$to/gone.txt" "$SOURCE/gone.txt"; echo "cp: cannot stat '$SOURCE/gone.txt': No such file or directory" >&2; exit 1`, "", 200, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				studioPut(t, b.root, "app/main.js", "app/lib/server.js", "app/socket.io/server.js", "app/preserve.txt", "app/gone.txt", "app/empty/", "app/it's a \"q\"\nand more")
				studioLink(t, "nowhere", filepath.Join(b.root, "app/link"))
				t.Setenv("SOURCE", filepath.Join(b.root, "app"))
				standIn(t, "cp", tc.cp)
				answer := b.copy("/workspace/app", "/workspace/new/copy", false, tc.status, tc.code)
				_, err := os.Lstat(filepath.Join(b.root, "new"))
				if (err == nil) != (tc.status == http.StatusOK) {
					t.Errorf("the copy: %v", err)
				}
				if tc.file != "" && !slices.Contains(answer.Missing.Paths, "/workspace/app/"+tc.file) {
					t.Errorf("the answer does not name %s: %+v", tc.file, answer.Missing)
				}
				b.noRest()
			})
		})
	}
}

// With the real cp: a file without permission, and a limit for the size of files, which has
// the same effect as a full disk.
func TestCodeStudioFileCopyWithTheRealProgram(t *testing.T) {
	names := []string{"plain", "socket.io", "preserve", "it's", "\"q\"", "line\nbreak", "a: No such file or directory"}
	for _, name := range names {
		t.Run("unreadable "+strconv.Quote(name), func(t *testing.T) {
			if os.Geteuid() == 0 {
				t.Skip("root may read every file")
			}
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				studioPut(t, b.root, "app/main.js", "app/"+name+"/server.js", "app/deep/closed/x")
				closed := filepath.Join(b.root, "app/deep/closed")
				t.Cleanup(func() { _ = os.Chmod(closed, 0o700) })
				if err := os.Chmod(filepath.Join(b.root, "app", name, "server.js"), 0); err != nil {
					t.Fatal(err)
				}
				answer := b.copy("/workspace/app", "/workspace/copy", false, http.StatusBadRequest, "permission_denied")
				if answer.Missing.Count != 1 {
					t.Errorf("missing are %+v", answer.Missing)
				}
				if err := os.Chmod(filepath.Join(b.root, "app", name, "server.js"), 0o600); err != nil {
					t.Fatal(err)
				}
				if err := os.Chmod(closed, 0); err != nil {
					t.Fatal(err)
				}
				answer = b.copy("/workspace/app", "/workspace/copy", false, http.StatusBadRequest, "permission_denied")
				if answer.Missing.Count != 1 || answer.Missing.Paths[0] != "/workspace/app/deep/closed" {
					t.Errorf("missing are %+v, not the folder that nobody may open", answer.Missing)
				}
				_ = os.Chmod(closed, 0o700)
				b.noRest()
			})
		})
		t.Run("no more room for "+strconv.Quote(name), func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				standIn(t, "cp", "trap '' XFSZ\nulimit -f 8\nreal \"$@\"")
				studioGitWrite(t, b.root, name, strings.Repeat("0123456789", 5000))
				answer := b.copy("/workspace/"+name, "/workspace/backup/"+name, false, http.StatusBadGateway, "copy_failed")
				if answer.Missing.Count != 1 || answer.Missing.Paths[0] != "/workspace/"+name {
					t.Errorf("missing are %+v", answer.Missing)
				}
				b.noRest()
				if _, err := os.Lstat(filepath.Join(b.root, "backup")); err == nil {
					t.Error("the new folder is there")
				}
			})
		})
	}
}

// What somebody changes during the copy is no error, but the answer names it.
func TestCodeStudioFileCopyOfAChangingFolder(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "src/a", "src/b/log", "src/b/gone", "src/same")
		t.Setenv("SOURCE", filepath.Join(b.root, "src"))
		standIn(t, "cp", `real "$@"; echo more >>"$SOURCE/b/log"; echo new >"$SOURCE/b/new"; rm "$SOURCE/b/gone"`)
		answer := b.copy("/workspace/src", "/workspace/copy", false, http.StatusOK, "")
		slices.Sort(answer.Changed.Paths)
		if want := []string{"/workspace/src/b/gone", "/workspace/src/b/log", "/workspace/src/b/new"}; !slices.Equal(answer.Changed.Paths, want) || answer.Changed.Count != 3 {
			t.Errorf("changed are %+v, want %q", answer.Changed, want)
		}
		if got := studioContent(t, filepath.Join(b.root, "copy/b/log")); got != "src/b/log" {
			t.Errorf("the copy has %q", got)
		}
		b.noRest()
	})
}

// Git shows nothing of a copy that is not complete, also not in a repository inside the
// workspace, and nothing in the repository changes for that.
func TestCodeStudioFileCopyIsHiddenFromGit(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "src/a", "src/b/c", "inner/x")
		for _, folder := range []string{"", "inner"} {
			studioGitRun(t, filepath.Join(b.root, folder), "init", "-q")
		}
		seen := filepath.Join(t.TempDir(), "seen")
		t.Setenv("SEEN", seen)
		t.Setenv("INNER", filepath.Join(b.root, "inner"))
		git, err := exec.LookPath("git")
		if err != nil {
			t.Fatal(err)
		}
		t.Setenv("GIT", git)
		standIn(t, "cp", `real "$@"; "$GIT" -C "$INNER" status --porcelain --untracked-files=all >"$SEEN"; ls -A "$INNER" >>"$SEEN"`)
		b.copy("/workspace/src", "/workspace/inner/deep/copy", false, http.StatusOK, "")
		lines := strings.Fields(studioContent(t, seen))
		if len(lines) != 5 || lines[0] != "??" || lines[1] != "x" || !strings.HasPrefix(lines[2], codeStudioCopyFolder) {
			t.Errorf("during the copy Git and the folder have %q", lines)
		}
		sameNames(t, studioNamesBelow(t, filepath.Join(b.root, "inner/deep")), "copy", "copy/a", "copy/b", "copy/b/c")
	})
}

// Every sentence is sorted by the words of the program, never by a name in it.
func TestCodeStudioCopyComplaints(t *testing.T) {
	for _, tc := range []struct {
		text                        string
		harmless, doubtful, serious int
		cause                       codeStudioCopyCause
	}{
		{"cp: failed to preserve ownership for 'a': Operation not permitted", 1, 0, 0, 0},
		{"cp: preserving permissions for 'a': Operation not supported", 1, 0, 0, 0},
		{"cp: setting permissions for 'a': Operation not permitted", 1, 0, 0, 0},
		{"cp: can't preserve times of 'a': Operation not permitted", 1, 0, 0, 0},
		{"cp: cannot create fifo 'a': Operation not permitted", 1, 0, 0, 0},
		{"cp: /a/b is a fifo (not copied).", 1, 0, 0, 0},
		{"cp: chown: /a/b: Operation not permitted", 1, 0, 0, 0},
		{"cp: failed to preserve times for 'a\nb': Operation not permitted", 1, 0, 0, 0},
		{"cp: cannot stat 'a': No such file or directory", 0, 1, 0, 0},
		{"cp: can't open 'a': No such file or directory", 0, 1, 0, 0},
		{"cp: can't create 'a': Permission denied", 0, 1, 0, codeStudioCopyDenied},
		{"cp: cannot open 'x/socket.io/a' for reading: Permission denied", 0, 0, 1, codeStudioCopyDenied},
		{"cp: error writing 'socket.go': No space left on device", 0, 0, 1, codeStudioCopyFull},
		{"cp: error writing 'a': Disk quota exceeded", 0, 0, 1, codeStudioCopyFull},
		{"cp: cannot create regular file 'preserve': Read-only file system", 0, 0, 1, codeStudioCopyReadOnly},
		{"cp: error reading 'No space left on device': Input/output error", 0, 0, 1, 0},
		{"cp: error reading 'a: Permission denied': Input/output error", 0, 0, 1, 0},
		{"cp: /a/x is a socket (not copied).: Permission denied", 0, 0, 1, codeStudioCopyDenied},
		{"cp: /a/socket.io/x: Permission denied", 0, 0, 1, codeStudioCopyDenied},
		{"cp: cannot open 'a\nb': Permission denied", 0, 0, 1, codeStudioCopyDenied},
		{"mkdir: cannot create directory 'a': No space left on device", 0, 0, 1, codeStudioCopyFull},
		{"aurago-copy: 70: cannot create ./.aurago-copy-1/.gitignore: Disk quota exceeded", 0, 0, 1, codeStudioCopyFull},
		{"Welcome to this host", 0, 0, 0, 0},
		{"cp: cannot open 'a': Permission denied\ncp: error writing 'b': No space left on device\ncp: cannot open 'c': Permission denied", 0, 0, 3, codeStudioCopyFull},
	} {
		said := &codeStudioCopyComplaints{}
		for _, part := range strings.SplitAfter(tc.text, " ") { // it can come in any pieces
			_, _ = said.Write([]byte(part))
		}
		said.end()
		if said.harmless != tc.harmless || said.doubtful != tc.doubtful || said.serious != tc.serious || said.cause != tc.cause {
			t.Errorf("%q is %d %d %d, cause %d", tc.text, said.harmless, said.doubtful, said.serious, said.cause)
		}
	}
}

// Dropbear takes no longer command. The rest of a line is the paths.
func TestCodeStudioCopyProgramIsShort(t *testing.T) {
	line := codeStudioShellJoin([]string{"sh", "-c", codeStudioProgram(codeStudioEnterScript, codeStudioFileCopyScript)})
	if len(line) > 7000 {
		t.Errorf("the command has %d bytes", len(line))
	}
	if strings.Contains(line, `\\`) {
		t.Error("fish makes one backslash of two")
	}
}
