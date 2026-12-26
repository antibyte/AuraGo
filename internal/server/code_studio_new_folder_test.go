package server

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	templates "aurago/internal/server/code_studio_templates"
)

// newFolderKillTool stands in for the programs of the script. It writes down each call and
// sends KILL_WITH to all processes of the script at the call number KILL_AT: before the program
// ran, after it, or when rm -rf has removed only one entry of a folder or of moved/ in it. A
// program that ignores the signal does the rest of its work.
const newFolderKillTool = `#!/bin/sh
tool=${0##*/}
PATH=$REAL_PATH
echo "$tool $*" >>"$KILL_LOG"
call=$(($(wc -l <"$KILL_LOG")))
if [ "$tool $1" = "mkdir $USER_AT" ]; then echo mine >app; fi
[ "$call" = "$KILL_AT" ] || exec "$tool" "$@"
case $KILL_WHEN in
  before) ;;
  after) "$tool" "$@" ;;
  moved) rm -rf "$2/moved/$(ls -A "$2/moved" 2>/dev/null | sed -n 1p)" ;;
  *) entry=$(ls -A "$2" 2>/dev/null | sed -n "${KILL_WHEN}p"); [ -z "$entry" ] || rm -rf "$2/$entry" ;;
esac
kill -s "$KILL_WITH" 0
[ "$KILL_WHEN" = after ] || exec "$tool" "$@"
`

// A new folder is complete or not there, whenever the script is killed, and it never takes a
// file of the user with it.
func TestCodeStudioFolderKilledAtEveryStep(t *testing.T) {
	setsid, err := exec.LookPath("setsid")
	if err != nil || runtime.GOOS == "windows" {
		t.Skip("NOT CHECKED: killing a group of processes needs setsid")
	}
	bin := t.TempDir()
	for _, tool := range []string{"mkdir", "rmdir", "rm", "mv", "tar"} {
		if err := os.WriteFile(filepath.Join(bin, tool), []byte(newFolderKillTool), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	names := []string{"README.md", "app/main.py", ".gitignore"}
	var files []templates.File
	for _, name := range names {
		files = append(files, templates.File{Path: name, Content: name})
	}
	archive, err := codeStudioFolderArchive(files)
	if err != nil {
		t.Fatal(err)
	}
	const target = "deep/er/list"
	const mark = "MARK"

	for name, userAt := range map[string]string{
		"alone":                      "",
		"a file before the move":     codeStudioNewFolderStage + "/moved",
		"a file at the last instant": codeStudioNewFolderStage + "/moved/app",
	} {
		t.Run(name, func(t *testing.T) {
			var root, folder, log string
			script := func(action, mark string, env ...string) int {
				t.Helper()
				cmd := exec.Command(setsid, "sh", "-c", codeStudioNewFolderScript, "aurago-new-folder", action, root, target, mark, "")
				cmd.Env, cmd.Stdin = append(os.Environ(), env...), bytes.NewReader(archive)
				var exit *exec.ExitError
				if err := cmd.Run(); err != nil && !errors.As(err, &exit) {
					t.Fatal(err)
				}
				return cmd.ProcessState.ExitCode()
			}
			killed := func(signal string, at int, when string) (int, []string) {
				t.Helper()
				root = t.TempDir()
				folder, log = filepath.Join(root, filepath.FromSlash(target)), filepath.Join(t.TempDir(), "log")
				if err := os.WriteFile(log, nil, 0o600); err != nil {
					t.Fatal(err)
				}
				exit := script("create", mark, "PATH="+bin+":"+os.Getenv("PATH"), "REAL_PATH="+os.Getenv("PATH"),
					"KILL_LOG="+log, "USER_AT="+userAt, "KILL_WITH="+signal, fmt.Sprintf("KILL_AT=%d", at), "KILL_WHEN="+when)
				calls, err := os.ReadFile(log)
				if err != nil {
					t.Fatal(err)
				}
				return exit, strings.Split(strings.TrimSpace(strings.ReplaceAll(string(calls), root, "")), "\n")
			}
			// ours counts the files of the call that are in the folder.
			ours := func() (count int) {
				for _, name := range names {
					if content, err := os.ReadFile(filepath.Join(folder, filepath.FromSlash(name))); err == nil && string(content) == name {
						count++
					}
				}
				return count
			}
			user := func() bool {
				content, err := os.ReadFile(filepath.Join(folder, "app"))
				return err == nil && string(content) == "mine\n"
			}

			_, calls := killed("KILL", 0, "")
			if userAt == "" && ours() != len(names) || userAt != "" && (ours() != 0 || !user()) {
				t.Fatalf("without a kill: %d files, the user's file is there: %v", ours(), user())
			}
			t.Logf("%d calls", len(calls))
			for i, call := range calls {
				whens := []string{"before", "after"}
				if strings.HasPrefix(call, "rm -rf ") {
					whens = append(whens, "1", "2", "3", "4", "moved")
				}
				// A stop comes as TERM and gives the script the time to clean up by itself.
				for _, when := range whens {
					ended, got := killed("TERM", i+1, when)
					at := fmt.Sprintf("stopped %s %q", when, call)
					if len(got) <= i || got[i] != call {
						t.Fatalf("%s: the calls were %q", at, got)
					}
					entries, _ := os.ReadDir(root)
					switch {
					case user():
						if entries, _ = os.ReadDir(folder); len(entries) != 1 {
							t.Errorf("%s: ended with %d and left %v beside the user's file", at, ended, entries)
						}
					case ended == 0:
						if _, err := os.Stat(filepath.Join(folder, codeStudioNewFolderStage)); ours() != len(names) || !errors.Is(err, os.ErrNotExist) {
							t.Errorf("%s: ended well with %d files, its own folder: %v", at, ours(), err)
						}
					case ended != codeStudioNewFolderStopped || len(entries) != 0:
						t.Errorf("%s: ended with %d and left %v", at, ended, entries)
					}
				}
				for _, when := range whens {
					_, got := killed("KILL", i+1, when)
					at := fmt.Sprintf("killed %s %q", when, call)
					if len(got) != i+1 || got[i] != call {
						t.Fatalf("%s: the calls were %q", at, got)
					}
					stage, hadUser := filepath.Join(folder, codeStudioNewFolderStage), user()
					finished := call == "rm -rf "+codeStudioNewFolderStage && ours() == len(names)
					_, unfinished := os.Stat(filepath.Join(stage, "owner"))
					if exit := script("clean", mark); exit != 0 {
						t.Fatalf("%s: clean ended with %d", at, exit)
					}
					if _, err := os.Stat(stage); unfinished == nil && !errors.Is(err, os.ErrNotExist) {
						t.Fatalf("%s: clean left its folder: %v", at, err)
					}
					count := ours()
					if count != 0 && count != len(names) || finished && count == 0 {
						t.Fatalf("%s: %d of %d files are left", at, count, len(names))
					}
					if hadUser && (!user() || count != 0) {
						t.Fatalf("%s: the user's file is there: %v, others: %d", at, user(), count)
					}
					// What can stay is no obstacle, as soon as nobody can be at work any longer.
					if _, err := os.Stat(stage); err == nil && count == 0 && !hadUser {
						if exit := script("create", "NEXT"); exit != codeStudioNewFolderBusy {
							t.Fatalf("%s: a call right after it ended with %d", at, exit)
						}
					}
					old := time.Now().Add(-5 * time.Minute)
					if err := os.Chtimes(stage, old, old); err != nil && !errors.Is(err, os.ErrNotExist) {
						t.Fatal(err)
					}
					want := 0
					if count != 0 || hadUser {
						want = codeStudioNewFolderTaken
					}
					if exit := script("create", "NEXT"); exit != want || user() != hadUser || !hadUser && ours() != len(names) {
						t.Fatalf("%s: the next call ended with %d, want %d; %d files, the user's file is there: %v", at, exit, want, ours(), user())
					}
				}
			}
		})
	}
}
