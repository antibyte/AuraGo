package server

import (
	"bufio"
	_ "embed"
	"errors"
	"io"
	"regexp"
	"strconv"
	"strings"
)

// The three debug adapters and how each one starts. The page only names one.

type codeStudioDAPAdapter struct {
	name string
	// script is one of /bin/sh. $1 is the folder of the workspace, $2 the program Delve builds,
	// $3 codeStudioDAPJSDebugStart and $4 "host" on an SSH host.
	script  string
	listens bool // for connections, see awaitCodeStudioDAPAddress; the others use stdin and stdout
	// processes says that it debugs every process in a session of its own (startDebugging).
	processes bool
}

var codeStudioDAPAdapters = map[string]codeStudioDAPAdapter{
	"go":     {name: "go", script: codeStudioDAPScript + codeStudioDAPDelve, listens: true},
	"python": {name: "python", script: codeStudioDAPScript + codeStudioDAPDebugpy},
	"node":   {name: "node", script: codeStudioDAPScript + codeStudioDAPJSDebug, listens: true, processes: true},
}

// codeStudioDAPScript is the head of the scripts. Before the adapter takes over, one line says
// that it is there, with the real folder of the workspace, or which tool is missing, or which one
// others may have changed (codeStudioDebugAdapterPaths). The adapter starts in the real folder of
// the project, so that the paths compilers write down are those the page asks for. No backslash
// pairs in here: a fish login shell changes them.
const codeStudioDAPScript = `lack() { printf 'aurago-dap missing %s\n' "$1"; exit 127; }
need() { command -v "$1" >/dev/null 2>&1 || lack "$1"; }
found() {
  case $2 in
  'doubt '?*) printf 'aurago-dap unsafe %s\n' "$1 ${2#doubt }"; exit 127 ;;
  '' | 'doubt ') lack "$1" ;;
  esac
}
ready() {
  root=$(cd "$1" && pwd -P) && cd -P . || exit 1
  export PWD
  printf 'aurago-dap ready %s\n' "$root"
}
`

// codeStudioDAPPrivate is for adapters that listen. Whoever reaches one starts programs as its
// user, so on a computer with several users nobody else may. private makes a folder only its
// user can open, for the socket "$private/s". It is always in /tmp: the path of a socket ends
// after 103 bytes on macOS, where TMPDIR alone is long. The shell stays to remove the folder and
// the program of Delve, however the adapter ends.
const codeStudioDAPPrivate = `private=
trap 'rm -rf "$2" "$private"' EXIT
trap 'exit 143' HUP INT TERM
private() {
  private=$(mktemp -d /tmp/aurago-dap-XXXXXX) || exit 1
  printf 'aurago-dap folder %s\n' "$private"
}
`

// Delve builds the program with go. A workspace often belongs to another user than its .git,
// which stops a build that wants to note the version. On Linux Delve itself takes connections
// of its user only; elsewhere, as on macOS, it takes those of everybody.
const codeStudioDAPDelve = `dlv=$(
` + codeStudioDebugAdapterPaths + `
find_dlv || dlv="doubt $doubt"
printf '%s' "$dlv"
)
found dlv "$dlv"
need go
GOFLAGS="$(go env GOFLAGS) -buildvcs=false"
export GOFLAGS
ready "$1"
` + codeStudioDAPPrivate + `listen=127.0.0.1:0
if [ "$(uname -s)" != Linux ]; then
  case $("$dlv" help dap) in
  *unix:*) ;;
  *) echo 'This version of Delve lets every user of this computer in. Install a newer one: go install github.com/go-delve/delve/cmd/dlv@latest' >&2
    exit 1 ;;
  esac
  private
  listen=unix:$private/s
fi
"$dlv" dap --listen="$listen"`

// debugpy starts by its path and not with -m: that would put the project first on the search
// path of the adapter, where a file like json.py breaks it, and PYTHONPATH would reach the
// program.
const codeStudioDAPDebugpy = `need python3
debugpy=$(
` + codeStudioDebugAdapterPaths + `
debugpy=$(cd / && python3 -c 'from importlib.util import find_spec
found = find_spec("debugpy")
print(found.submodule_search_locations[0] if found and found.submodule_search_locations else "")')
[ -f "$debugpy/adapter/__main__.py" ] || find_shared_debugpy || debugpy="doubt $doubt"
printf '%s' "$debugpy"
)
found debugpy "$debugpy"
ready "$1"
exec python3 -Xfrozen_modules=off "$debugpy/adapter"`

// js-debug looks for a program like tsx on the PATH first. As with npm run, those of the
// project and of the folders above it come before those of the workspace. js-debug itself runs
// with the Node of the workspace.
const codeStudioDAPJSDebug = `need node
js_debug=$(
` + codeStudioDebugAdapterPaths + `
find_js_debug || js_debug="doubt $doubt"
printf '%s' "$js_debug"
)
found js-debug "$js_debug"
node=$(command -v node)
ready "$1"
` + codeStudioDAPPrivate + `folder=$PWD own=
while [ -n "$folder" ]; do
  own="$own$folder/node_modules/.bin:"
  [ "$folder" != "$root" ] || break
  folder=${folder%/*}
done
PATH=$own$PATH
export PATH
private
"$node" -e "$3" "$js_debug" "$private/s" "$4"`

// codeStudioDAPJSDebugStart loads js-debug and keeps other users of the computer away from it.
//
//go:embed code_studio_dap_start.js
var codeStudioDAPJSDebugStart string

// argv starts the adapter for the workspace in root. host says that it is on an SSH host.
func (a codeStudioDAPAdapter) argv(root, program string, host bool) []string {
	place := ""
	if host {
		place = "host"
	}
	return []string{"/bin/sh", "-c", a.script, "aurago-dap", root, program, codeStudioDAPJSDebugStart, place}
}

// codeStudioDAPMissingTool is behind the error of a session whose adapter is not installed.
type codeStudioDAPMissingTool struct{ Tool string }

func (e codeStudioDAPMissingTool) Error() string { return e.Tool + " is not installed" }

// codeStudioDAPUnsafeTool is behind that of a session whose adapter is there, but could have been
// changed by somebody else.
type codeStudioDAPUnsafeTool struct {
	Tool  string
	Doubt *codeStudioDebugDoubt
}

func (e codeStudioDAPUnsafeTool) Error() string {
	return e.Tool + " is not started, because others may have changed " + e.Doubt.Path
}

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
		if text, unsafe := strings.CutPrefix(line, "aurago-dap unsafe "); unsafe {
			tool, text, _ := strings.Cut(text, " ")
			if doubt := parseCodeStudioDebugDoubt(text); doubt != nil {
				return "", codeStudioDAPUnsafeTool{tool, doubt}
			}
			return "", codeStudioDAPMissingTool{tool}
		}
		if root, ready := strings.CutPrefix(line, "aurago-dap ready "); ready {
			return root, nil
		}
	}
	return "", errors.New("no start line in the first output of the debug adapter")
}

var (
	codeStudioDAPPort = regexp.MustCompile(`127\.0\.0\.1:([1-9]\d{0,4})\b`)
	// codeStudioDAPFolder is what codeStudioDAPPrivate makes; the bridge may remove it.
	codeStudioDAPFolder = regexp.MustCompile(`^/tmp/aurago-dap-[A-Za-z0-9]+$`)
)

// awaitCodeStudioDAPAddress reads up to the line in which the adapter says where it listens: on
// a port or, if a private folder was named before, on the socket in there. remember gets the
// folder as soon as it exists.
func awaitCodeStudioDAPAddress(stdout *bufio.Reader, remember func(folder string)) (port int, err error) {
	socket := ""
	for range codeStudioDAPStartLines {
		line, err := codeStudioDAPLine(stdout)
		if err != nil {
			return 0, err
		}
		if folder, named := strings.CutPrefix(line, "aurago-dap folder "); named {
			if !codeStudioDAPFolder.MatchString(folder) {
				return 0, errors.New("the debug adapter named an unexpected folder for its socket")
			}
			remember(folder)
			socket = codeStudioDAPSocketIn(folder)
			continue
		}
		if socket != "" {
			if strings.HasSuffix(line, " "+socket) {
				return 0, nil
			}
			continue
		}
		if match := codeStudioDAPPort.FindStringSubmatch(line); match != nil {
			return strconv.Atoi(match[1])
		}
	}
	return 0, errors.New("no address in the first output of the debug adapter")
}

func codeStudioDAPSocketIn(folder string) string { return folder + "/s" }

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
