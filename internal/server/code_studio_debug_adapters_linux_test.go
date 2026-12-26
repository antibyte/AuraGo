//go:build linux

package server

import (
	"archive/tar"
	"bufio"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

const debugAdaptersShared = ".local/share/aurago/"

// debugAdaptersTestFiles are three adapters in the shared folder, and what starts them.
func debugAdaptersTestFiles() map[string]string {
	const dlv = "#!/bin/sh\n[ \"$1\" = help ] && echo unix: && exit\necho \"$0 $*\"\n"
	return map[string]string{
		"bin/go":                        "#!/bin/sh\necho\n",
		"bin/node":                      "#!/bin/sh\n[ \"$1\" = -e ] && shift 2\necho \"node $*\"\n[ \"$2\" != --help ] || [ -f \"$1\" ]\n",
		"bin/python3":                   "#!/bin/sh\ncase $1 in -c) echo \"$OWN_DEBUGPY\" ;; -m) [ -n \"$OWN_DEBUGPY\" ] ;; *) echo \"python3 $*\" ;; esac\n",
		"bin/uname":                     "#!/bin/sh\necho Linux\n",
		debugAdaptersShared + "bin/dlv": dlv,
		debugAdaptersShared + "debugpy/debugpy/adapter/__main__.py": "",
		debugAdaptersShared + "debugpy/debugpy/__main__.py":         "",
		debugAdaptersShared + "js-debug/src/dapDebugServer.js":      "",
		"own/dlv":                                  dlv,
		"own/debugpy/adapter/__main__.py":          "",
		"own/share/js-debug/src/dapDebugServer.js": "",
	}
}

// Whoever can write what a debugger consists of runs programs as the user.
func TestCodeStudioDebugAdaptersNobodyElseCouldHaveWritten(t *testing.T) {
	chmod := func(mode os.FileMode, names ...string) func(t *testing.T, home string) {
		return func(t *testing.T, home string) {
			for _, name := range names {
				if err := os.Chmod(filepath.Join(home, name), mode); err != nil {
					t.Fatal(err)
				}
			}
		}
	}
	moved := func(name, to string) func(t *testing.T, home string) {
		return func(t *testing.T, home string) {
			if err := errors.Join(os.Rename(filepath.Join(home, name), filepath.Join(home, to)), os.Symlink(filepath.Join(home, to), filepath.Join(home, name))); err != nil {
				t.Fatal(err)
			}
		}
	}
	type doubts map[string]string // by adapter, with HOME for the home folder; "" is the way to all of them
	everywhere := func(doubt string) doubts {
		return doubts{"": doubt, "dlv": doubt, "debugpy": doubt, "js_debug": doubt}
	}
	for name, tc := range map[string]struct {
		change func(t *testing.T, home string)
		env    []string
		want   doubts
	}{
		"in order":                           {nil, nil, nil},
		"open to look at":                    {chmod(0o755, "", ".local", ".local/share"), nil, nil},
		"the home folder is open":            {chmod(0o777, ""), nil, everywhere("writable HOME")},
		"the home folder is open to a group": {chmod(0o770, ""), nil, everywhere("writable HOME")},
		"even if nobody can delete there":    {chmod(0o777|os.ModeSticky, ""), nil, everywhere("writable HOME")},
		"a folder on the way is open":        {chmod(0o775, ".local"), nil, everywhere("writable HOME/.local")},
		"the last one on the way":            {chmod(0o757, ".local/share/aurago"), nil, everywhere("writable HOME/.local/share/aurago")},
		"two are open, the first one counts": {chmod(0o775, ".local/share", ".local"), nil, everywhere("writable HOME/.local")},
		"a folder on the way is a link":      {moved(".local/share", "elsewhere"), nil, everywhere("link HOME/.local/share")},
		"the folder of Delve is open": {chmod(0o775, debugAdaptersShared+"bin"), nil,
			doubts{"dlv": "writable HOME/" + debugAdaptersShared + "bin"}},
		"Delve itself is open": {chmod(0o775, debugAdaptersShared+"bin/dlv"), nil,
			doubts{"dlv": "writable HOME/" + debugAdaptersShared + "bin/dlv"}},
		"one file of debugpy": {chmod(0o646, debugAdaptersShared+"debugpy/debugpy/__main__.py"), nil,
			doubts{"debugpy": "writable HOME/" + debugAdaptersShared + "debugpy/debugpy/__main__.py"}},
		"js-debug is a link": {moved(debugAdaptersShared+"js-debug", "elsewhere"), nil,
			doubts{"js_debug": "link HOME/" + debugAdaptersShared + "js-debug"}},
		"Delve is a link": {moved(debugAdaptersShared+"bin/dlv", "elsewhere"), nil,
			doubts{"dlv": "link HOME/" + debugAdaptersShared + "bin/dlv"}},
		"it belongs to somebody else": {func(t *testing.T, home string) {
			studioTestScript(t, home, "id", "echo 4294967")
		}, nil, everywhere("owner HOME")},
		"nobody can look": {func(t *testing.T, home string) {
			studioTestScript(t, home, "find", "exit 1")
		}, nil, everywhere("unchecked HOME")},
		"find is missing": {func(t *testing.T, home string) {
			if err := os.Remove(filepath.Join(home, "bin/find")); err != nil {
				t.Fatal(err)
			}
		}, nil, everywhere("unchecked HOME")},
		"id is missing": {func(t *testing.T, home string) {
			if err := os.Remove(filepath.Join(home, "bin/id")); err != nil {
				t.Fatal(err)
			}
		}, nil, everywhere("unchecked HOME")},
	} {
		for shellName, shell := range scriptTestShells(t) {
			t.Run(name+"/"+shellName, func(t *testing.T) {
				home, env := toolsTestHome(t, debugAdaptersTestFiles())
				toolsTestLink(t, home, "sh", "sleep", "rm", "mktemp", "stat")
				if tc.change != nil {
					tc.change(t, home)
				}
				run := func(script string, args ...string) string {
					cmd := exec.Command(shell[0], append(append(append([]string{}, shell[1:]...), "-c", script), args...)...)
					cmd.Env, cmd.Dir = append(slices.Clone(env), tc.env...), home
					output, _ := cmd.Output()
					return string(output)
				}

				output := run(codeStudioToolsScript, "aurago-tools", "20")
				tools, err := parseCodeStudioTools(output)
				if err != nil {
					t.Fatalf("%v: %q", err, output)
				}
				folder := parseCodeStudioDebugFolder(output)
				if folder.path != home+"/"+strings.TrimSuffix(debugAdaptersShared, "/") {
					t.Errorf("the folder is %s", folder.path)
				}
				got := doubts{}
				for name, doubt := range folder.doubts {
					got[name] = strings.Replace(doubt.Reason+" "+doubt.Path, home, "HOME", 1)
				}
				if fmt.Sprint(got) != fmt.Sprint(tc.want) {
					t.Errorf("doubts = %v, want %v", got, tc.want)
				}
				for _, tool := range codeStudioDebugTools {
					if want := tc.want[tool] == ""; tools[tool] != want {
						t.Errorf("%s = %t, want %t", tool, tools[tool], want)
					}
				}

				// The debugger comes to the same conclusion.
				for adapter, tool := range map[string]string{"go": "dlv", "python": "debugpy", "node": "js_debug"} {
					argv := codeStudioDAPAdapters[adapter].argv(home, filepath.Join(home, "program"), true)
					output := run(argv[2], argv[3:]...)
					_, err := awaitCodeStudioDAPReady(bufio.NewReader(strings.NewReader(output)))
					var unsafe codeStudioDAPUnsafeTool
					switch want := tc.want[tool]; {
					case want == "":
						if err != nil || !strings.Contains(output, "/"+debugAdaptersShared) {
							t.Errorf("%s: %v, %q", adapter, err, output)
						}
					case !errors.As(err, &unsafe) || unsafe.Tool != strings.ReplaceAll(tool, "_", "-") ||
						strings.Replace(unsafe.Doubt.Reason+" "+unsafe.Doubt.Path, home, "HOME", 1) != want:
						t.Errorf("%s: %v, want %s", adapter, err, want)
					case strings.Contains(output, "listen"), strings.Contains(output, "adapter\n"), strings.Contains(output, "node "):
						t.Errorf("%s has started: %q", adapter, output)
					}
				}
			})
		}
	}
}

// studioTestScript replaces a command of a toolsTestHome.
func studioTestScript(t *testing.T, home, name, script string) {
	t.Helper()
	path := filepath.Join(home, "bin", name)
	_ = os.Remove(path)
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+script+"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
}

// What the user has installed another way comes first, and nobody asks about the shared folder.
func TestCodeStudioDebugAdaptersOfTheUserComeFirst(t *testing.T) {
	home, env := toolsTestHome(t, debugAdaptersTestFiles())
	toolsTestLink(t, home, "sh", "sleep", "rm", "mktemp", "stat")
	if err := os.Chmod(filepath.Join(home, ".local"), 0o777); err != nil {
		t.Fatal(err)
	}
	env = append(env, "OWN_DEBUGPY="+home+"/own/debugpy")
	env[1] += ":" + home + "/own"
	for adapter, want := range map[string]string{"go": home + "/own/dlv dap --listen=127.0.0.1:0", "python": "python3 -Xfrozen_modules=off " + home + "/own/debugpy/adapter"} {
		argv := codeStudioDAPAdapters[adapter].argv(home, filepath.Join(home, "program"), true)
		cmd := exec.Command(argv[0], argv[1:]...)
		cmd.Env, cmd.Dir = env, home
		output, _ := cmd.Output()
		if !strings.Contains(string(output), "\n"+want+"\n") {
			t.Errorf("%s started with %q, want %s", adapter, output, want)
		}
	}
	cmd := exec.Command("/bin/sh", "-c", codeStudioToolsScript, "aurago-tools", "20")
	cmd.Env, cmd.Dir = env, home
	output, _ := cmd.Output()
	tools, err := parseCodeStudioTools(string(output))
	if err != nil || !tools["dlv"] || !tools["debugpy"] || tools["js_debug"] {
		t.Errorf("tools = %v, %v", tools, err)
	}
	if answer := parseCodeStudioDebugFolder(string(output)).debuggers(tools); answer.Adapters["dlv"].Refused != nil || answer.Adapters["debugpy"].Refused != nil || answer.Adapters["js_debug"].Refused == nil {
		t.Errorf("answer = %+v", answer)
	}
}

// The commands the page shows, with stand-ins for what they load from the Internet.
func TestCodeStudioDebugInstallCommands(t *testing.T) {
	var archive bytes.Buffer
	zipped := gzip.NewWriter(&archive)
	files := tar.NewWriter(zipped)
	for _, name := range []string{"js-debug/src/dapDebugServer.js", "js-debug/LICENSE"} {
		// As the group of the makers can write it.
		if err := files.WriteHeader(&tar.Header{Name: name, Mode: 0o666, Size: 3, Uid: 4242, Gid: 4242}); err != nil {
			t.Fatal(err)
		}
		_, _ = files.Write([]byte("new"))
	}
	if err := errors.Join(files.Close(), zipped.Close()); err != nil {
		t.Fatal(err)
	}
	sum := fmt.Sprintf("%x", sha256.Sum256(archive.Bytes()))
	served := filepath.Join(t.TempDir(), "archive")
	if err := os.WriteFile(served, archive.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}
	stand := map[string]string{
		"bin/go": "#!/bin/sh\n[ \"$*\" = 'install github.com/go-delve/delve/cmd/dlv@" + codeStudioDelveVersion + "' ] && [ \"$GOSUMDB\" = sum.golang.org ] && " +
			"printf '#!/bin/sh\\nexit 0\\n' >\"$GOBIN/dlv\" && chmod 755 \"$GOBIN/dlv\"\n",
		"bin/python3": `#!/bin/sh
case $* in
"-m pip install --require-hashes --only-binary :all: --no-deps --target "*) ;;
*--version) [ -f "${1%/*}/adapter/__main__.py" ] || [ -f "$1/adapter/__main__.py" ]; exit ;;
*) exit 1 ;;
esac
grep -qx 'debugpy==` + codeStudioDebugpyVersion + ` --hash=sha256:` + codeStudioDebugpySHA256 + `' "${11}" || exit 1
[ -z "$BROKEN" ] || exit 1
mkdir -p "$9/debugpy/adapter" && echo new >"$9/debugpy/adapter/__main__.py" && echo >"$9/debugpy/__main__.py"
`,
		"bin/node": "#!/bin/sh\nexit 0\n",
		"bin/curl": "#!/bin/sh\n[ \"$1 $2\" = '-fsSL -o' ] && cat \"$SERVED\" >\"$3\" && [ -z \"$BROKEN\" ]\n",
	}
	marks := map[string]string{"dlv": "bin/dlv", "debugpy": "debugpy/debugpy/adapter/__main__.py", "js_debug": "js-debug/src/dapDebugServer.js"}
	commands := []string{"sh", "mkdir", "rm", "mv", "chmod", "cat", "grep", "tar", "gzip", "sleep"}
	for _, summer := range []string{"sha256sum", "shasum"} {
		home, env := toolsTestHome(t, stand)
		toolsTestLink(t, home, commands...)
		if summer == "shasum" { // macOS
			real, _ := exec.LookPath("sha256sum")
			studioTestScript(t, home, "shasum", `[ "$1 $2 $3" = "-a 256 -c" ] && exec `+real+` -c "$4"`)
		} else {
			toolsTestLink(t, home, "sha256sum")
		}
		env = append(env, "SERVED="+served)
		run := func(name, sum string, more ...string) error {
			cmd := exec.Command("/bin/sh", "-c", strings.ReplaceAll(codeStudioDebugInstalls[name].Command, codeStudioJSDebugSHA256, sum))
			cmd.Env, cmd.Dir = append(slices.Clone(env), more...), home
			output, err := cmd.CombinedOutput()
			t.Logf("%s with %s: %v %s", name, summer, err, output)
			return err
		}
		for _, round := range []string{"nothing is there", "the old one is replaced"} {
			for _, name := range codeStudioDebugTools {
				if err := run(name, sum); err != nil {
					t.Fatalf("%s, %s: %v", name, round, err)
				}
			}
			check := exec.Command("/bin/sh", "-c", codeStudioToolsScript, "aurago-tools", "20")
			check.Env, check.Dir = env, home
			output, _ := check.Output()
			tools, err := parseCodeStudioTools(string(output))
			if folder := parseCodeStudioDebugFolder(string(output)); err != nil || !tools["dlv"] || !tools["debugpy"] || !tools["js_debug"] || len(folder.doubts) > 0 {
				t.Errorf("%s: tools %v, %v, doubts %v", round, tools, err, folder.doubts)
			}
			var left []string
			entries, _ := os.ReadDir(filepath.Join(home, debugAdaptersShared))
			for _, entry := range entries {
				left = append(left, entry.Name())
			}
			if !slices.Equal(left, []string{"bin", "debugpy", "js-debug"}) {
				t.Errorf("%s: the folder has %q", round, left)
			}
		}

		// A download that breaks off or is another file leaves the old one alone.
		for _, name := range []string{"debugpy", "js_debug"} {
			mark := filepath.Join(home, debugAdaptersShared, marks[name])
			if err := os.WriteFile(mark, []byte("old"), 0o644); err != nil {
				t.Fatal(err)
			}
			if err := run(name, sum, "BROKEN=1"); err == nil {
				t.Errorf("%s: a broken download was taken", name)
			}
			if name == "js_debug" {
				if err := run(name, codeStudioJSDebugSHA256); err == nil {
					t.Error("another file was taken")
				}
			}
			if now, _ := os.ReadFile(mark); string(now) != "old" {
				t.Errorf("%s: the old one is now %q", name, now)
			}
		}
	}
}
