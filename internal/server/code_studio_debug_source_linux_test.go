//go:build linux

package server

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// The program that reads a source in real shells, also as on macOS: without /proc and with the
// stat of BSD.
func TestCodeStudioDebugSourceScript(t *testing.T) {
	const limit = 1000
	stat, err := exec.LookPath("stat")
	if err != nil {
		t.Fatal(err)
	}
	program := codeStudioProgram(codeStudioDebugSourceScript)
	without := strings.Replace(program, "open=/proc/", "open=/none/", 1)
	if without == program {
		t.Fatal("the script finds the open file in another way")
	}
	for shellName, shell := range scriptTestShells(t) {
		for system, script := range map[string]string{"Linux": program, "macOS": without} {
			t.Run(shellName+"/"+system, func(t *testing.T) {
				folder, err := filepath.EvalSymlinks(t.TempDir())
				if err != nil {
					t.Fatal(err)
				}
				studioPut(t, folder, "lib/deep/x.py", ".ssh/id_ed25519", "locked/x.py", "bin/")
				for name, content := range map[string]string{"empty": "", "full": strings.Repeat("a", limit), "big": strings.Repeat("a", limit+1), "odd\nname\n": "odd"} {
					if err := os.WriteFile(filepath.Join(folder, name), []byte(content), 0o644); err != nil {
						t.Fatal(err)
					}
				}
				for path, target := range map[string]string{"way": "lib/deep", "two": "way/x.py", "lib/key": "../.ssh/id_ed25519", "out": folder + "/lib/key",
					"dead": "nowhere", "loop": "loop", "env": "/proc/self/environ", "odd link": "odd\nname\n"} {
					studioLink(t, target, filepath.Join(folder, path))
				}
				if system == "macOS" {
					content := "#!/bin/sh\n" + `case $2 in %z) format=%s ;; *) format=$2 ;; esac
if [ $# = 3 ]; then exec ` + stat + ` -c "$format" "$3"; fi
exec ` + stat + ` -L -c "$format" /proc/self/fd/0
`
					if err := os.WriteFile(filepath.Join(folder, "bin/stat"), []byte(content), 0o755); err != nil {
						t.Fatal(err)
					}
				}
				run := func(path string, env ...string) (output string, code int) {
					cmd := exec.Command(shell[0], append(append([]string{}, shell[1:]...), "-c", script, "aurago-source", path, strconv.Itoa(limit))...)
					cmd.Env = append(append(os.Environ(), "PATH="+folder+"/bin:"+os.Getenv("PATH"), "CDPATH="+folder), env...)
					cmd.Dir = folder
					raw, _ := cmd.Output()
					return string(raw), cmd.ProcessState.ExitCode()
				}
				record := func(real, content string) string {
					return "//source\x00" + strconv.Itoa(len(content)) + "\x00" + folder + "/" + real + "\x00" + content
				}
				for path, want := range map[string]string{
					"lib/deep/x.py": record("lib/deep/x.py", "lib/deep/x.py"), "way/x.py": record("lib/deep/x.py", "lib/deep/x.py"), "two": record("lib/deep/x.py", "lib/deep/x.py"),
					"lib/../way/../deep/x.py": record("lib/deep/x.py", "lib/deep/x.py"), // the way of the system, not of the text
					"empty":                   record("empty", ""), "full": record("full", strings.Repeat("a", limit)),
					"big":         "//source\x00" + strconv.Itoa(limit+1) + "\x00" + folder + "/big\x00",
					"odd\nname\n": record("odd\nname\n", "odd"), "odd link": record("odd\nname\n", "odd"),
					// The caller sees where these lead, and shows nothing.
					"lib/key": record(".ssh/id_ed25519", ".ssh/id_ed25519"), "out": record(".ssh/id_ed25519", ".ssh/id_ed25519"),
				} {
					if output, code := run(folder + "/" + path); output != want || code != 0 {
						t.Errorf("%q = %d %.200q, want %.200q", path, code, output, want)
					}
				}
				refused := map[string]int{folder + "/lib": codeStudioDebugSourceNoFile, folder + "/way": codeStudioDebugSourceNoFile, folder + "/env": codeStudioDebugSourceNoFile,
					folder + "/dead": codeStudioEnterMissing, folder + "/loop": codeStudioEnterMissing, folder + "/gone": codeStudioEnterMissing, folder + "/empty/x": codeStudioEnterMissing,
					"/proc/self/environ": codeStudioDebugSourceNoFile, "/dev/zero": codeStudioDebugSourceNoFile, "/dev/stdin": codeStudioDebugSourceNoFile}
				if os.Getuid() != 0 {
					if err := os.Chmod(filepath.Join(folder, "locked"), 0); err != nil {
						t.Fatal(err)
					}
					defer os.Chmod(filepath.Join(folder, "locked"), 0o755)
					refused[folder+"/locked/x.py"] = codeStudioEnterDenied
				}
				for path, want := range refused {
					if system == "macOS" && path == folder+"/env" {
						continue // macOS has no /proc
					}
					if output, code := run(path); output != "" || code != want {
						t.Errorf("%s = %d %q, want %d", path, code, output, want)
					}
				}

				// The name leads somewhere else once the file is open.
				tool, link := "readlink", filepath.Join(folder, "swapped")
				if system == "macOS" {
					tool = "stat"
				}
				real, _ := exec.LookPath(tool)
				if system == "macOS" {
					real = filepath.Join(folder, "bin/real-stat")
					if err := os.Rename(filepath.Join(folder, "bin/stat"), real); err != nil {
						t.Fatal(err)
					}
				}
				content := "#!/bin/sh\nln -sfn \"$NEXT\" '" + link + "'\nexec " + real + " \"$@\"\n"
				if err := os.WriteFile(filepath.Join(folder, "bin", tool), []byte(content), 0o755); err != nil {
					t.Fatal(err)
				}
				for first, next := range map[string]string{"lib/deep/x.py": ".ssh/id_ed25519", ".ssh/id_ed25519": "lib/deep/x.py"} {
					_ = os.Remove(link)
					studioLink(t, first, link)
					output, code := run(link, "NEXT="+next)
					// What is shown is the first file, under its own name. Not to answer is right as well.
					if (code != 0 || output != record(first, first)) && (code != codeStudioDebugSourceMoved || output != "") {
						t.Errorf("from %s to %s: %d %q", first, next, code, output)
					}
				}
			})
		}
	}
}
