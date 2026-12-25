package server

import (
	"slices"
	"strings"
)

// Where the debug adapters are and how they get there. The image has them (Dockerfile.code-studio).
// On an SSH host the user installs them, with a command that the page shows and the user starts in
// the terminal: AuraGo installs nothing on a host.

// codeStudioDebugAdapterPaths lets a shell find the adapters, first what the user already has and
// then what lies in a folder that all three share:
//
//	$HOME/.local/share/aurago/bin/dlv
//	$HOME/.local/share/aurago/debugpy    as pip --target makes it, like the one of the image
//	$HOME/.local/share/aurago/js-debug   as its archive has it
//
// What is started from there runs with the rights of the user, so nobody else may have written it.
// "usable PART FILE" asks the system: nothing in PART and no folder above it up to the home folder
// may be a link, belong to somebody else or be writable for the group or others. If that is not so,
// doubt has the reason (link, owner, writable, or unchecked if find or id is missing) and the first
// path it is about. An access list, as macOS has them, can allow more than find sees.
//
// find_dlv, find_js_debug and find_shared_debugpy set the variable of that name. No backslash pairs
// in here: a fish login shell changes them.
const codeStudioDebugAdapterPaths = `export PYTHONPATH="/opt/aurago-debug/debugpy${PYTHONPATH:+:$PYTHONPATH}"
common=$(cd -P "${HOME:-/none}" 2>/dev/null && pwd -P)/.local/share/aurago
doubt=
doubtful() {
  me=$(id -u 2>/dev/null) why=
  bad=$(find "$@" \( -type l -o ! -user "$me" -o -perm -020 -o -perm -002 \) -print 2>/dev/null) || why=unchecked
  bad=${bad%%
*}
  if [ -z "$bad" ]; then
    [ -n "$why" ] || return 1
    bad=$1
  elif [ -L "$bad" ]; then why=link
  elif [ -n "$(find "$bad" -prune -user "$me" 2>/dev/null)" ]; then why=writable
  else why=owner; fi
  doubt="$why $bad"
}
doubtful_way() {
  at=${common%/.local/share/aurago}
  set -- "$at"
  for part in .local share aurago; do
    at=$at/$part
    [ -e "$at" ] || [ -L "$at" ] || break
    set -- "$@" "$at"
  done
  doubtful "$@" -prune
}
usable() { [ -f "$common/$1/$2" ] && ! doubtful_way && ! doubtful "$common/$1"; }
find_dlv() {
  dlv=dlv
  command -v dlv >/dev/null 2>&1 || { usable bin dlv && dlv=$common/bin/dlv; }
}
find_js_debug() {
  js_debug=/opt/aurago-debug/js-debug/src/dapDebugServer.js
  [ -f "$js_debug" ] || { usable js-debug src/dapDebugServer.js && js_debug=$common/js-debug/src/dapDebugServer.js; }
}
find_shared_debugpy() { usable debugpy debugpy/adapter/__main__.py && debugpy=$common/debugpy/debugpy; }`

// codeStudioDebugInstall tells the page how the user gets an adapter on an SSH host.
type codeStudioDebugInstall struct {
	Version string   `json:"version"`
	Needs   []string `json:"needs"` // names of GET /tools, and curl
	Command string   `json:"command"`
	// SHA256 is that of the file which the source publishes and Command checks. Delve publishes no
	// file. It is built from its source, which Go checks against the public checksum database.
	SHA256 string `json:"sha256,omitempty"`
}

// The versions of the image. TestCodeStudioDebugInstallsAreThoseOfTheImage compares them.
const (
	codeStudioDelveVersion   = "v1.28.0"
	codeStudioDebugpyVersion = "1.8.23"
	codeStudioDebugpySHA256  = "3de923cdca73124a59f380cef34fbfd7c04d1b9640128247551959f85a9c9813"
	codeStudioJSDebugVersion = "1.151.0"
	codeStudioJSDebugSHA256  = "e106f4b93e28240a6d02587709c9b243b866f0fa4a2db3fc44d6e7f69bef27d4"
)

// codeStudioDebugInstalls has the commands by the names of GET /tools. Each is one line for any
// shell, fish as well: the outer one only starts sh. What was there before goes only when the new
// one is complete and has passed its check, and nobody but the user can write what is made.
var codeStudioDebugInstalls = func() map[string]codeStudioDebugInstall {
	line := func(steps ...string) string {
		return `sh -c 'umask 022; d="$HOME/.local/share/aurago"; ` + strings.Join(steps, " && ") + `'`
	}
	const archive = "https://github.com/microsoft/vscode-js-debug/releases/download/v" + codeStudioJSDebugVersion +
		"/js-debug-dap-v" + codeStudioJSDebugVersion + ".tar.gz"
	return map[string]codeStudioDebugInstall{
		"dlv": {Version: strings.TrimPrefix(codeStudioDelveVersion, "v"), Needs: []string{"go"}, Command: line(
			`mkdir -p "$d/bin"`,
			`PATH="$PATH:/usr/local/go/bin" GOSUMDB=sum.golang.org GOBIN="$d/bin" go install github.com/go-delve/delve/cmd/dlv@`+codeStudioDelveVersion)},
		"debugpy": {Version: codeStudioDebugpyVersion, Needs: []string{"python3"}, SHA256: codeStudioDebugpySHA256, Command: line(
			`mkdir -p "$d"`, `rm -rf "$d/debugpy.new"`,
			`echo "debugpy==`+codeStudioDebugpyVersion+` --hash=sha256:`+codeStudioDebugpySHA256+`" >"$d/debugpy.txt"`,
			`python3 -m pip install --require-hashes --only-binary :all: --no-deps --target "$d/debugpy.new" -r "$d/debugpy.txt"`,
			`rm -rf "$d/debugpy" "$d/debugpy.txt"`, `mv "$d/debugpy.new" "$d/debugpy"`)},
		"js_debug": {Version: codeStudioJSDebugVersion, Needs: []string{"node", "curl"}, SHA256: codeStudioJSDebugSHA256, Command: line(
			`rm -rf "$d/js-debug.new"`, `mkdir -p "$d/js-debug.new"`, `cd "$d/js-debug.new"`,
			`curl -fsSL -o js-debug.tar.gz `+archive,
			`echo "`+codeStudioJSDebugSHA256+`  js-debug.tar.gz" | if command -v sha256sum >/dev/null; then sha256sum -c -; else shasum -a 256 -c -; fi`,
			`tar -xzof js-debug.tar.gz`, `chmod -R go-w js-debug`, `rm -rf "$d/js-debug"`, `mv js-debug "$d/js-debug"`, `cd "$d"`, `rm -rf js-debug.new`)},
	}
}()

// codeStudioDebugDoubt is why an adapter in the shared folder is not started.
type codeStudioDebugDoubt struct {
	Reason string `json:"reason"` // link, owner, writable or unchecked
	Path   string `json:"path"`
	// Command takes the right to write away from everybody else, for the reason writable.
	Command string `json:"command,omitempty"`
}

var codeStudioDebugReasons = []string{"link", "owner", "writable", "unchecked"}

// parseCodeStudioDebugDoubt reads what codeStudioDebugAdapterPaths leaves in doubt.
func parseCodeStudioDebugDoubt(text string) *codeStudioDebugDoubt {
	reason, path, _ := strings.Cut(text, " ")
	if !slices.Contains(codeStudioDebugReasons, reason) || !strings.HasPrefix(path, "/") {
		return nil
	}
	doubt := &codeStudioDebugDoubt{Reason: reason, Path: path}
	if reason == "writable" {
		doubt.Command = "chmod go-w " + shellQuote(path)
		// What an adapter consists of is often open as a whole. Above that other things live.
		const shared = "/.local/share/aurago/"
		if at := strings.Index(path, shared); at >= 0 {
			part, _, _ := strings.Cut(path[at+len(shared):], "/")
			doubt.Command = "chmod -R go-w " + shellQuote(path[:at]+shared+part)
		}
	}
	return doubt
}

// codeStudioDebugFolder is the shared folder of an SSH host, as codeStudioToolsScript has found it.
type codeStudioDebugFolder struct {
	path string
	// doubts are by the name of the adapter in GET /tools. That of the way to the folder, which
	// holds for all of them, has the name "".
	doubts map[string]*codeStudioDebugDoubt
}

func parseCodeStudioDebugFolder(output string) codeStudioDebugFolder {
	folder := codeStudioDebugFolder{doubts: map[string]*codeStudioDebugDoubt{}}
	for line := range strings.Lines(output) {
		key, value, _ := strings.Cut(strings.TrimRight(line, "\r\n"), "=")
		switch key {
		case "common":
			folder.path = value
		case "doubt":
			name, text, _ := strings.Cut(value, " ")
			if doubt := parseCodeStudioDebugDoubt(text); doubt != nil {
				folder.doubts[strings.TrimPrefix(name, "-")] = doubt
			}
		}
	}
	return folder
}

// codeStudioDebuggers is the member debuggers of GET /tools for an SSH host.
type codeStudioDebuggers struct {
	Folder   string                              `json:"folder"`
	Refused  *codeStudioDebugDoubt               `json:"refused,omitempty"` // then nothing in there is used
	Adapters map[string]codeStudioDebuggerOnHost `json:"adapters"`
}

type codeStudioDebuggerOnHost struct {
	codeStudioDebugInstall
	Refused *codeStudioDebugDoubt `json:"refused,omitempty"` // it is there, but not used
}

func (f codeStudioDebugFolder) debuggers(tools codeStudioToolSet) codeStudioDebuggers {
	answer := codeStudioDebuggers{Folder: f.path, Refused: f.doubts[""], Adapters: map[string]codeStudioDebuggerOnHost{}}
	for name, install := range codeStudioDebugInstalls {
		adapter := codeStudioDebuggerOnHost{codeStudioDebugInstall: install}
		if !tools[name] {
			adapter.Refused = f.doubts[name]
		}
		answer.Adapters[name] = adapter
	}
	return answer
}
