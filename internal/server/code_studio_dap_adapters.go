package server

import (
	"bufio"
	"errors"
	"io"
	"regexp"
	"strconv"
	"strings"
)

// The three debug adapters and how each one starts. The page only names one.

type codeStudioDAPAdapter struct {
	name   string
	script string // of /bin/sh; $1 is the folder of the workspace, $2 the program Delve builds, $3 codeStudioDAPJSDebugStart
	port   bool   // it listens on a loopback port; the others use stdin and stdout
	// processes says that it debugs every process in a session of its own (startDebugging).
	processes bool
}

var codeStudioDAPAdapters = map[string]codeStudioDAPAdapter{
	"go":     {name: "go", script: codeStudioDAPScript + codeStudioDAPDelve, port: true},
	"python": {name: "python", script: codeStudioDAPScript + codeStudioDAPDebugpy},
	"node":   {name: "node", script: codeStudioDAPScript + codeStudioDAPJSDebug, port: true, processes: true},
}

// codeStudioDAPScript is the head of the scripts. Before the adapter takes over, one line says
// that it is there, with the real folder of the workspace, or which tool is missing. The
// adapter starts in the real folder of the project, so that the paths compilers write down are
// those the page asks for. No backslash pairs in here: a fish login shell changes them.
const codeStudioDAPScript = `lack() { printf 'aurago-dap missing %s\n' "$1"; exit 127; }
need() { command -v "$1" >/dev/null 2>&1 || lack "$1"; }
ready() {
  root=$(cd "$1" && pwd -P) && cd -P . || exit 1
  export PWD
  printf 'aurago-dap ready %s\n' "$root"
}
`

// Delve builds the program with go. A workspace often belongs to another user than its .git,
// which stops a build that wants to note the version. The shell stays to remove the program,
// however Delve ends.
const codeStudioDAPDelve = `need dlv
need go
GOFLAGS="$(go env GOFLAGS) -buildvcs=false"
export GOFLAGS
ready "$1"
trap 'rm -f "$2"' EXIT
trap 'exit 143' HUP INT TERM
dlv dap --listen=127.0.0.1:0`

// debugpy starts by its path and not with -m: that would put the project first on the search
// path of the adapter, where a file like json.py breaks it, and PYTHONPATH would reach the
// program.
const codeStudioDAPDebugpy = `need python3
debugpy=$(
` + codeStudioDebugAdapterPaths + `
cd / && python3 -c 'from importlib.util import find_spec
found = find_spec("debugpy")
print(found.submodule_search_locations[0] if found and found.submodule_search_locations else "")'
)
[ -f "$debugpy/adapter/__main__.py" ] || lack debugpy
ready "$1"
exec python3 -Xfrozen_modules=off "$debugpy/adapter"`

// js-debug looks for a program like tsx on the PATH first. As with npm run, those of the
// project and of the folders above it come before those of the workspace. js-debug itself runs
// with the Node of the workspace.
const codeStudioDAPJSDebug = `need node
js_debug=$(
` + codeStudioDebugAdapterPaths + `
printf '%s' "$js_debug"
)
[ -f "$js_debug" ] || lack js-debug
node=$(command -v node)
ready "$1"
folder=$PWD own=
while [ -n "$folder" ]; do
  own="$own$folder/node_modules/.bin:"
  [ "$folder" != "$root" ] || break
  folder=${folder%/*}
done
PATH=$own$PATH
export PATH
exec "$node" -e "$3" "$js_debug" 0 127.0.0.1`

// codeStudioDAPJSDebugStart loads js-debug, whose errors Node 24 can no longer print as they
// are: the print fails, and a program that does not start leaves the page without an answer.
const codeStudioDAPJSDebugStart = `const print = console.error;
console.error = (error, ...more) => print(error instanceof Error ? error.stack : error, ...more);
require(process.argv[1]);`

func (a codeStudioDAPAdapter) argv(root, program string) []string {
	return []string{"/bin/sh", "-c", a.script, "aurago-dap", root, program, codeStudioDAPJSDebugStart}
}

// codeStudioDAPMissingTool is behind the error of a session whose adapter is not installed.
type codeStudioDAPMissingTool struct{ Tool string }

func (e codeStudioDAPMissingTool) Error() string { return e.Tool + " is not installed" }

const codeStudioDAPStartLines = 20

// awaitCodeStudioDAPReady reads up to the line of codeStudioDAPScript.
func awaitCodeStudioDAPReady(stdout *bufio.Reader) (root string, err error) {
	for range codeStudioDAPStartLines {
		line, err := codeStudioDAPLine(stdout)
		if err != nil {
			return "", err
		}
		if tool, missing := strings.CutPrefix(line, "aurago-dap missing "); missing {
			return "", codeStudioDAPMissingTool{tool}
		}
		if root, ready := strings.CutPrefix(line, "aurago-dap ready "); ready {
			return root, nil
		}
	}
	return "", errors.New("no start line in the first output of the debug adapter")
}

var codeStudioDAPPort = regexp.MustCompile(`127\.0\.0\.1:([1-9]\d{0,4})\b`)

// awaitCodeStudioDAPPort reads up to the line in which the adapter names its port.
func awaitCodeStudioDAPPort(stdout *bufio.Reader) (int, error) {
	for range codeStudioDAPStartLines {
		line, err := codeStudioDAPLine(stdout)
		if err != nil {
			return 0, err
		}
		if match := codeStudioDAPPort.FindStringSubmatch(line); match != nil {
			return strconv.Atoi(match[1])
		}
	}
	return 0, errors.New("no port in the first output of the debug adapter")
}

func codeStudioDAPLine(stdout *bufio.Reader) (string, error) {
	line, err := stdout.ReadSlice('\n')
	if errors.Is(err, io.EOF) {
		return "", io.ErrUnexpectedEOF // the adapter never ends in here by itself
	}
	return strings.TrimRight(string(line), "\r\n"), err
}

// codeStudioDAPErrorText is what an adapter printed about an error, without its call stack.
func codeStudioDAPErrorText(printed string) string {
	var text []string
	for line := range strings.Lines(printed) {
		if line = strings.TrimRight(line, "\r\n"); !codeStudioDAPStackLine.MatchString(line) && strings.TrimSpace(line) != "" {
			text = append(text, line)
		}
	}
	return strings.Join(text, "\n")
}

var codeStudioDAPStackLine = regexp.MustCompile(`^\s+at .*[:)]`)
