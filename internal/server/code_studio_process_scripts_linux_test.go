//go:build linux

package server

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/creack/pty"
	"golang.org/x/sys/unix"
)

// The two shell scripts against real processes, with every shell this machine has.

func scriptTestShells(t *testing.T) map[string][]string {
	t.Helper()
	shells := map[string][]string{"sh": {"/bin/sh"}}
	for _, name := range []string{"dash", "bash"} {
		if path, err := exec.LookPath(name); err == nil {
			shells[name] = []string{path}
		}
	}
	if path, err := exec.LookPath("busybox"); err == nil {
		shells["busybox"] = []string{path, "sh"}
	} else {
		t.Run("busybox", func(t *testing.T) { t.Skip(busyBoxMissing) })
	}
	return shells
}

// scriptTestAlive reports whether a process runs; a zombie has ended.
func scriptTestAlive(pid string) bool {
	stat, err := os.ReadFile("/proc/" + pid + "/stat")
	if err != nil {
		return false
	}
	state := strings.TrimSpace(string(stat[bytes.LastIndexByte(stat, ')')+1:]))
	return !strings.HasPrefix(state, "Z") && !strings.HasPrefix(state, "X")
}

func scriptTestLaunch(t *testing.T, shell []string, tag, dir string, argv ...string) (*exec.Cmd, io.Reader, int, error) {
	t.Helper()
	parsed, _ := parseCodeStudioProcessTag(tag)
	args := append(append([]string{}, shell[1:]...), "-c", codeStudioLaunchScript, "aurago-run", parsed.Nonce, dir)
	cmd := exec.Command(shell[0], append(args, argv...)...)
	cmd.Env = append(os.Environ(), codeStudioSessionEnv+"="+tag)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL); _ = cmd.Wait() })
	session, rest, err := awaitCodeStudioStart(stdout, parsed.Nonce, codeStudioProcessSpec{Argv: argv, Cwd: dir})
	return cmd, io.MultiReader(bytes.NewReader(rest), stdout), session, err
}

func scriptTestEnd(t *testing.T, shell, env []string, request codeStudioEndRequest) (codeStudioLeft, time.Duration) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, shell[0], append(append([]string{}, shell[1:]...), request.argv()[1:]...)...)
	cmd.Env = env
	started := time.Now()
	output, err := cmd.Output()
	left, ok := parseCodeStudioEndGroup(string(output))
	if err != nil || !ok {
		t.Fatalf("end script: %v, output %q", err, output)
	}
	return left, time.Since(started)
}

func TestCodeStudioLaunchAndEndScripts(t *testing.T) {
	bare := t.TempDir() // the least an old image has: a shell and sleep
	sleep, err := exec.LookPath("sleep")
	if err != nil {
		t.Skip("no sleep")
	}
	if err := os.Symlink(sleep, filepath.Join(bare, "sleep")); err != nil {
		t.Fatal(err)
	}
	const program = `sleep 300 & echo $!
sh -c 'trap "" TERM; while :; do sleep 1; done' & echo $!
env -i sleep 300 & echo $!
sleep 300 & kill -STOP $!; echo $!
if command -v setsid >/dev/null; then setsid sleep 300 & echo $!; fi
echo end
sleep 300`
	for name, shell := range scriptTestShells(t) {
		for env, vars := range map[string][]string{"usual tools": os.Environ(), "only sleep": {"PATH=" + bare}} {
			t.Run(name+", "+env, func(t *testing.T) {
				tag, bystander := newSSHTestTag(t), newSSHTestTag(t)
				_, _, _, err := scriptTestLaunch(t, shell, bystander, "/", "sleep", "300")
				if err != nil {
					t.Fatal(err)
				}
				other, _, otherSession, err := scriptTestLaunch(t, shell, bystander, "/", "sleep", "300")
				if err != nil || otherSession != other.Process.Pid {
					t.Fatalf("session %d of %d, %v", otherSession, other.Process.Pid, err)
				}
				cmd, output, session, err := scriptTestLaunch(t, shell, tag, t.TempDir(), "/bin/sh", "-c", program)
				if err != nil || session != cmd.Process.Pid {
					t.Fatalf("session %d of %d, %v", session, cmd.Process.Pid, err)
				}
				pids := []string{strconv.Itoa(cmd.Process.Pid)}
				for text := ""; !strings.Contains(text, "end\n"); {
					chunk := make([]byte, 256)
					n, err := output.Read(chunk)
					if err != nil {
						t.Fatalf("after %q: %v", text, err)
					}
					if text += string(chunk[:n]); strings.Contains(text, "end\n") {
						pids = append(pids, strings.Fields(strings.TrimSuffix(text, "end\n"))...)
					}
				}
				for _, pid := range pids {
					if !scriptTestAlive(pid) {
						t.Fatalf("process %s of %v does not run", pid, pids)
					}
				}
				request := codeStudioEndRequest{Mode: codeStudioEndTag, Want: tag, Session: session}
				left, took := scriptTestEnd(t, shell, vars, request)
				if left.Count != 0 || took > codeStudioEndGroupTimeout {
					t.Fatalf("%+v left after %v", left, took)
				}
				for _, pid := range pids {
					if scriptTestAlive(pid) {
						t.Errorf("process %s of %v still runs", pid, pids)
					}
				}
				if !scriptTestAlive(strconv.Itoa(other.Process.Pid)) {
					t.Error("a process of another run was ended")
				}
				if left, _ := scriptTestEnd(t, shell, vars, request); left.Count != 0 {
					t.Errorf("%+v left of nothing", left)
				}
			})
		}
	}
}

// A child with a cleaned environment outlives its parent: only the session finds it.
func TestCodeStudioEndScriptFindsOrphans(t *testing.T) {
	for name, shell := range scriptTestShells(t) {
		t.Run(name, func(t *testing.T) {
			tag := newSSHTestTag(t)
			cmd, output, session, err := scriptTestLaunch(t, shell, tag, "/", "/bin/sh", "-c", `env -i sleep 300 >/dev/null & echo $!; exit 7`)
			if err != nil {
				t.Fatal(err)
			}
			text, _ := io.ReadAll(output)
			var exit *exec.ExitError
			if err := cmd.Wait(); !errors.As(err, &exit) || exit.ExitCode() != 7 {
				t.Fatalf("end = %v, want 7", err)
			}
			child := strings.TrimSpace(string(text))
			if !scriptTestAlive(child) {
				t.Fatalf("child %q does not run", child)
			}
			if left, _ := scriptTestEnd(t, shell, os.Environ(), codeStudioEndRequest{Mode: codeStudioEndTag, Want: tag, Session: session}); left.Count != 0 || scriptTestAlive(child) {
				t.Fatalf("%+v left, child alive: %v", left, scriptTestAlive(child))
			}
		})
	}
}

// The end script says why something survives. Its /proc is a folder and its signals go nowhere
// here, because no test can make a process that waits for a broken device.
func TestCodeStudioEndScriptTellsWhy(t *testing.T) {
	const listed = `ps() {
  case "$*" in
    *stat=*-p*) echo "$STATE" ;;
    *-p*) echo 99999000 ;;
    -ax*) echo "99999901 1 99999901 $STATE node server.js AURAGO_STUDIO_SESSION=$TAG" ;;
  esac
}
`
	for name, shell := range scriptTestShells(t) {
		for what, tc := range map[string]struct {
			state, kill string
			want        codeStudioLeft
		}{
			"another user":        {"S", `[ "$1" != -0 ]`, codeStudioLeft{1, codeStudioLeftOtherUser}},
			"a disk of root":      {"D", `[ "$1" != -0 ]`, codeStudioLeft{1, codeStudioLeftOtherUser}},
			"a device":            {"D", ":", codeStudioLeft{1, codeStudioLeftDevice}},
			"nobody knows":        {"S", ":", codeStudioLeft{Count: 1}},
			"it has ended by now": {"Z", ":", codeStudioLeft{}},
		} {
			for _, proc := range []bool{true, false} {
				t.Run(fmt.Sprintf("%s, %s, /proc: %v", name, what, proc), func(t *testing.T) {
					dir, tag := t.TempDir(), newSSHTestTag(t)
					put := func(name, content string) {
						if err := os.MkdirAll(filepath.Join(dir, filepath.Dir(name)), 0o755); err != nil {
							t.Fatal(err)
						}
						if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
							t.Fatal(err)
						}
					}
					script := "sleep() { :; }\nkill() { " + tc.kill + "; }\n"
					if proc {
						for _, pid := range []string{"self", "1"} {
							put(pid+"/stat", "1 (init) S 0 1 1 0 -1 4194560 0 0 0 0 0 0 0 0 20 0 1 0 5\n")
						}
						put("99999901/stat", "99999901 (npm run (dev)) "+tc.state+" 1 99999901 99999901 0 -1 4194560 0 0 0 0 0 0 0 0 20 0 1 0 12345\n")
						put("99999901/environ", "A=b\x00"+codeStudioSessionEnv+"="+tag+"\x00")
					} else {
						script += listed
					}
					script += strings.ReplaceAll(codeStudioEndGroupScript, "/proc/", dir+"/")
					cmd := exec.Command(shell[0], append(append([]string{}, shell[1:]...), "-c", script, "aurago-end-group", codeStudioEndTag, tag, "0")...)
					cmd.Env = append(os.Environ(), "STATE="+tc.state, "TAG="+tag)
					output, err := cmd.Output()
					if left, ok := parseCodeStudioEndGroup(string(output)); err != nil || !ok || left != tc.want {
						t.Errorf("left %+v, want %+v; output %q, %v", left, tc.want, output, err)
					}
				})
			}
		}
	}
}

// A real one: root has a process in the group, and the user who started it has no rights there.
// sudo passes TERM on to its program, so that one ignores it.
func TestCodeStudioEndScriptLeavesOtherUsersAlone(t *testing.T) {
	var user *syscall.Credential
	program := `sudo -n sh -c 'trap "" TERM; exec sleep 30' & sleep 0.5; echo end; exec sleep 300`
	if os.Getuid() == 0 {
		if _, err := exec.LookPath("setpriv"); err != nil {
			t.Skip("SKIPPED: setpriv is missing, so root cannot start a program of another user")
		}
		user = &syscall.Credential{Uid: 65534, Gid: 65534}
		program = `setpriv --reuid=65534 --regid=65534 --clear-groups sleep 300 & sleep 0.5; echo end; exec sleep 30`
	} else if err := exec.Command("sudo", "-n", "true").Run(); err != nil {
		t.Skip("SKIPPED: this user is not root and has no sudo without a password")
	}
	tag := newSSHTestTag(t)
	_, output, session, err := scriptTestLaunch(t, []string{"/bin/sh"}, tag, "/", "/bin/sh", "-c", program)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := io.ReadFull(output, make([]byte, len("end\n"))); err != nil {
		t.Fatal(err)
	}
	argv := codeStudioEndRequest{Mode: codeStudioEndTag, Want: tag, Session: session}.argv()
	cmd := exec.Command(argv[0], argv[1:]...)
	cmd.SysProcAttr = &syscall.SysProcAttr{Credential: user}
	text, err := cmd.Output()
	if left, ok := parseCodeStudioEndGroup(string(text)); err != nil || !ok || left.Count == 0 || left.Why != codeStudioLeftOtherUser {
		t.Errorf("left %+v, output %q, %v", left, text, err)
	}
}

func TestCodeStudioLaunchScriptRefuses(t *testing.T) {
	for name, shell := range scriptTestShells(t) {
		_, _, _, err := scriptTestLaunch(t, shell, newSSHTestTag(t), "/no such folder", "true")
		requireCodeStudioError(t, err, http.StatusConflict, codeStudioCodeCwdNotFound)
		_, _, _, err = scriptTestLaunch(t, shell, newSSHTestTag(t), "/", "no-such-program")
		requireCodeStudioError(t, err, http.StatusConflict, codeStudioCodeCommandNotFound)
		_, output, _, err := scriptTestLaunch(t, shell, newSSHTestTag(t), "/", "env")
		if err != nil {
			t.Fatal(err)
		}
		if env, _ := io.ReadAll(output); strings.Contains(string(env), "_ag_") || !strings.Contains(string(env), codeStudioSessionEnv+"=") {
			t.Errorf("%s: environment of the program = %s", name, env)
		}
	}
}

// The sweep would also end the runs of another AuraGo of the same user, so it gets its
// own PID namespace.
func TestCodeStudioEndScriptSweepsOlderBoot(t *testing.T) {
	unshare := []string{"unshare", "--user", "--map-root-user", "--pid", "--fork", "--mount-proc"}
	if out, err := exec.Command(unshare[0], append(unshare[1:], "true")...).CombinedOutput(); err != nil {
		t.Skipf("no PID namespace: %v %s", err, out)
	}
	boot, err := codeStudioBootID()
	if err != nil {
		t.Fatal(err)
	}
	const script = `env AURAGO_STUDIO_SESSION="$1" sleep 300 & old=$!
env AURAGO_STUDIO_SESSION="$2" sleep 300 & now=$!
sleep 300 & none=$!
sleep 0.3
/bin/sh -c "$3" aurago-end-group sweep "$4" 0
wait $old
for p in $old $now $none; do kill -0 $p 2>/dev/null && echo alive || echo gone; done`
	old := strings.Repeat("a", 32) + ".run." + strings.Repeat("b", 32)
	args := append(append([]string{}, unshare[1:]...), "sh", "-c", script, "test", old, newSSHTestTag(t), codeStudioEndGroupScript, boot)
	out, err := exec.Command(unshare[0], args...).Output()
	if err != nil || string(out) != "0\ngone\nalive\nalive\n" {
		t.Fatalf("sweep = %q, %v", out, err)
	}
}

// The start over SSH: variables come through the terminal, which must not show them and
// must work as usual afterwards.
func TestCodeStudioRemoteLaunchScriptOnTerminal(t *testing.T) {
	for name, shell := range scriptTestShells(t) {
		t.Run(name, func(t *testing.T) {
			master, slave, err := pty.Open()
			if err != nil {
				t.Skip(err)
			}
			defer master.Close()
			modes, err := unix.IoctlGetTermios(int(slave.Fd()), unix.TCGETS)
			if err != nil {
				t.Fatal(err)
			}
			modes.Lflag &^= unix.ECHO | unix.ICANON | unix.ISIG | unix.IEXTEN
			modes.Iflag &^= unix.ICRNL | unix.IXON
			if err := unix.IoctlSetTermios(int(slave.Fd()), unix.TCSETS, modes); err != nil {
				t.Fatal(err)
			}
			tag := newSSHTestTag(t)
			parsed, _ := parseCodeStudioProcessTag(tag)
			// exec: dash loses a signal that arrives while it forks.
			argv := []string{"/bin/sh", "-c", `printf '<%s>' "$KEY"; read -r line; printf '[%s]' "$line"; exec sleep 300`}
			args := append(append([]string{}, shell[1:]...), "-c", codeStudioRemoteLaunchScript, "aurago-run", tag, "ws-1", "env", parsed.Nonce, "/")
			ctx, cancel := context.WithTimeout(t.Context(), time.Minute)
			defer cancel()
			cmd := exec.CommandContext(ctx, shell[0], append(args, argv...)...)
			cmd.Stdin, cmd.Stdout, cmd.Stderr = slave, slave, slave
			cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true, Setctty: true}
			if err := cmd.Start(); err != nil {
				t.Fatal(err)
			}
			_ = slave.Close()
			t.Cleanup(func() { _ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL) })
			_ = master.SetDeadline(time.Now().Add(20 * time.Second))

			value := "it's \x03 \\n $HOME" + strings.Repeat("x", 6000)
			go func() { _, _ = io.WriteString(master, "export KEY="+shellQuote(value)+"\n"+tag+"\n") }()
			_, rest, err := awaitCodeStudioStart(master, parsed.Nonce, codeStudioProcessSpec{Argv: argv, Cwd: "/"})
			if err != nil {
				t.Fatal(err)
			}
			text := string(rest)
			until := func(want string) {
				t.Helper()
				for chunk := make([]byte, 4096); !strings.Contains(text, want); {
					n, err := master.Read(chunk)
					if text += string(chunk[:n]); err != nil {
						t.Fatalf("waiting for %q after %q: %v", want, text, err)
					}
				}
			}
			until("<" + value + ">")
			if strings.Contains(text, "export") {
				t.Fatalf("the terminal shows the variables: %q", text)
			}
			_, _ = io.WriteString(master, "typed\r")
			until("typed\r\n[typed]") // echo, and CR ends the line
			_, _ = io.WriteString(master, "\x03")
			var exit *exec.ExitError
			if err := cmd.Wait(); !errors.As(err, &exit) || exit.Sys().(syscall.WaitStatus).Signal() != syscall.SIGINT && exit.ExitCode() != 130 {
				t.Fatalf("Ctrl-C: %v", err)
			}
		})
	}
}
