//go:build linux

package server

import (
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// toolsTestHome is a home folder with commands in bin, which is the whole PATH. Only its user
// can write in there, whatever the settings of this computer say.
func toolsTestHome(t *testing.T, files map[string]string) (home string, env []string) {
	t.Helper()
	home = t.TempDir()
	for name, content := range files {
		path := filepath.Join(home, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := filepath.WalkDir(home, func(path string, entry os.DirEntry, err error) error {
		if err == nil && entry.IsDir() {
			err = os.Chmod(path, 0o755)
		}
		return err
	}); err != nil {
		t.Fatal(err)
	}
	toolsTestLink(t, home, "find", "id")
	return home, []string{"HOME=" + home, "PATH=" + filepath.Join(home, "bin")}
}

// toolsTestLink puts commands of this computer into the PATH of a home folder.
func toolsTestLink(t *testing.T, home string, commands ...string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(home, "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, command := range commands {
		path, err := exec.LookPath(command)
		if err == nil {
			err = os.Symlink(path, filepath.Join(home, "bin", command))
		}
		if err != nil {
			t.Fatal(err)
		}
	}
}

func toolsTestPID(t *testing.T, path string) string {
	t.Helper()
	pid, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return strings.TrimSpace(string(pid))
}

func TestCodeStudioToolsScriptOnLinux(t *testing.T) {
	const ok = "#!/bin/sh\nexit 0\n"
	files := map[string]string{
		"bin/sleep":   "#!/bin/sh\necho $$ >\"$HOME/sleep.pid\"\nexec /bin/sleep \"$@\"\n",
		"bin/go":      "#!/bin/sh\n[ \"$1 $GOTOOLCHAIN\" = \"version local\" ]\n",
		"bin/node":    "#!/bin/sh\n[ \"$1\" = --version ] || { [ -f \"$1\" ] && [ \"$2\" = --help ]; }\n",
		"bin/python3": "#!/bin/sh\n[ \"$*\" = --version ] && exit 0\n[ \"$*\" = \"-m debugpy --version\" ] && [ \"$PYTHONPATH\" = /opt/aurago-debug/debugpy ]\n",
		"bin/make":    "#!/bin/sh\n[ \"$(pwd)\" = / ] && [ -x /bin/mkdir ] && ! /bin/mkdir -p \"$XDG_CONFIG_HOME/make\"\n",
		"bin/cargo":   "#!/bin/sh\necho 'no default toolchain'\nexit 1\n",
		"bin/npm":     "#!/bin/sh\n[ \"$* $npm_config_logs_max\" = \"--version 0\" ]\n",
		"bin/pnpm":    "#!/bin/sh\n[ \"$* $COREPACK_ENABLE_NETWORK\" = \"--version 0\" ]\n",
		"bin/yarn":    "#!/usr/bin/env no-such-program\n",
		"bin/bun":     ok,
		"bin/uv":      "#!/bin/sh\n[ \"$* $RUSTUP_AUTO_INSTALL\" = \"--version 0\" ]\n",
		"bin/poetry":  "#!/bin/sh\ncase $(/bin/cat \"$XDG_CONFIG_HOME/poetry\" 2>&1) in *'No such file'*) ;; *) exit 1 ;; esac\n", // as Yarn 1 reads its settings
		"bin/git":     "#!/nonexistent/interpreter\n",
		"bin/bash":    ok,
		"bin/dlv":     "#!/bin/sh\necho $$ >\"$HOME/dlv.pid\"\nexec /bin/sleep 60\n", // never ends by itself
		".local/share/aurago/js-debug/src/dapDebugServer.js": "",
	}
	for name, shell := range scriptTestShells(t) {
		t.Run(name, func(t *testing.T) {
			home, env := toolsTestHome(t, files)
			run := func(wait string) []string {
				t.Helper()
				cmd := exec.Command(shell[0], append(append([]string{}, shell[1:]...), "-c", codeStudioToolsScript, "aurago-tools", wait)...)
				cmd.Env, cmd.Dir = env, home
				output, err := cmd.Output() // returns when nobody holds stdout any more
				if err != nil {
					t.Fatalf("%v: %s", err, output)
				}
				tools, err := parseCodeStudioTools(string(output))
				if err != nil {
					t.Fatal(err)
				}
				var have []string
				for tool, there := range tools {
					if there {
						have = append(have, tool)
					}
				}
				slices.Sort(have)
				return have
			}
			want := []string{"bash", "bun", "debugpy", "dlv", "go", "js_debug", "make", "node", "npm", "pnpm", "poetry", "python3", "uv"}
			if have := run("2"); !slices.Equal(have, want) {
				t.Errorf("tools = %q, want %q", have, want)
			}
			if scriptTestAlive(toolsTestPID(t, filepath.Join(home, "dlv.pid"))) {
				t.Error("the tool that did not end is still running")
			}

			// Nothing hangs now: the script must not wait for its own time limit.
			if err := os.WriteFile(filepath.Join(home, "bin/dlv"), []byte(ok), 0o755); err != nil {
				t.Fatal(err)
			}
			began := time.Now()
			if have := run("50"); !slices.Equal(have, want) {
				t.Errorf("tools = %q, want %q", have, want)
			}
			if took := time.Since(began); took > 30*time.Second {
				t.Errorf("the check took %v", took)
			}
			// The file is empty when the sleep was ended before it could write its number.
			sleep := toolsTestPID(t, filepath.Join(home, "sleep.pid"))
			deadline := time.Now().Add(10 * time.Second)
			for sleep != "" && scriptTestAlive(sleep) {
				if time.Now().After(deadline) {
					t.Fatal("the time limit still sleeps after the check")
				}
				time.Sleep(20 * time.Millisecond)
			}
		})
	}
}

func TestCodeStudioCapabilitiesScriptFindsServersOfTheUser(t *testing.T) {
	const ok = "#!/bin/sh\nexit 0\n"
	_, env := toolsTestHome(t, map[string]string{"bin/uname": "#!/bin/sh\necho Linux\n", "bin/git": ok, "go/bin/gopls": ok,
		".local/bin/pyright-langserver": ok, "go/bin/gofmt": ok})
	cmd := exec.Command("/bin/sh", "-c", codeStudioCapabilitiesScript)
	cmd.Env = env
	output, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	caps := parseCodeStudioCapabilities(string(output), time.Now())
	if caps.OS != "Linux" || !caps.Git || !caps.LSP.Go || !caps.LSP.Python || caps.LSP.WasBas {
		t.Errorf("capabilities = %+v of %q", caps, output)
	}
	if caps.Formatters["gofmt"] {
		t.Error("a gofmt that Exec does not find must not be offered")
	}
}
