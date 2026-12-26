package server

import (
	pathpkg "path"
	"slices"
	"strings"
)

// The page knows every file as /workspace/..., an adapter on an SSH host knows the real
// folder. Only the members named here are paths of the protocol or of a launch
// configuration. What a program prints, takes as argument or evaluates to is never touched,
// even if it looks like a path.

var (
	codeStudioDAPPathFields = []string{"path", "program", "cwd", "python", "sourceRoot", "outFiles", "skipFiles",
		"resolveSourceMapLocations", "runtimeExecutable", "__workspaceFolder"}
	// "output" is the program Delve builds. In an event of an adapter it is what the program printed.
	codeStudioDAPLaunchFields = append([]string{"output"}, codeStudioDAPPathFields...)
	// codeStudioDAPOwnFields belong to the program, whatever they contain.
	codeStudioDAPOwnFields = []string{"env", "args"}
)

// codeStudioDAPPaths translates the paths of an SSH workspace; nil leaves them alone.
type codeStudioDAPPaths struct {
	// roots are the folders of the workspace without a slash at the end, "" is /. The first
	// one, without symbolic links, goes to the adapter: compilers and debuggers report files
	// that way.
	roots []string
}

func newCodeStudioDAPPaths(roots ...string) *codeStudioDAPPaths {
	p := &codeStudioDAPPaths{}
	for _, root := range roots {
		if !strings.HasPrefix(root, "/") {
			continue
		}
		if root = strings.TrimRight(root, "/"); !slices.Contains(p.roots, root) {
			p.roots = append(p.roots, root)
		}
	}
	if len(p.roots) == 0 {
		return nil
	}
	return p
}

func (p *codeStudioDAPPaths) toAdapter(msg []byte) []byte {
	if p == nil {
		return msg
	}
	return rewriteCodeStudioDAPPaths(msg, codeStudioDAPLaunchFields, p.adapterPath)
}

func (p *codeStudioDAPPaths) toPage(msg []byte) []byte {
	if p == nil {
		return msg
	}
	return rewriteCodeStudioDAPPaths(msg, codeStudioDAPPathFields, p.pagePath)
}

func (p *codeStudioDAPPaths) adapterPath(path string) (string, bool) {
	if strings.HasPrefix(path, "/"+codeStudioWorkspaceRoot) && codeStudioDAPBelow(path[1:], codeStudioWorkspaceRoot) {
		return path[1:], true // see pagePath
	}
	if !codeStudioDAPBelow(path, codeStudioWorkspaceRoot) {
		return path, false
	}
	if path = p.roots[0] + path[len(codeStudioWorkspaceRoot):]; path == "" {
		path = "/"
	}
	return path, true
}

func (p *codeStudioDAPPaths) pagePath(path string) (string, bool) {
	for _, root := range p.roots {
		if codeStudioDAPBelow(path, root) {
			return codeStudioWorkspaceRoot + path[len(root):], true
		}
	}
	if codeStudioDAPBelow(path, codeStudioWorkspaceRoot) {
		// The host has a folder of this name outside the workspace. The second slash keeps
		// the page from opening a file of the workspace instead.
		return "/" + path, true
	}
	return path, false
}

// codeStudioDAPBelow reports whether path is root or below it, also after its dots are resolved.
func codeStudioDAPBelow(path, root string) bool {
	inside := func(path string) bool { return path == root || strings.HasPrefix(path, root+"/") }
	return strings.HasPrefix(path, "/") && inside(path) && inside(pathpkg.Clean(path))
}

// rewriteCodeStudioDAPPaths passes the strings and lists of strings under fields through
// translate. msg must be valid JSON; everything else is copied byte for byte.
func rewriteCodeStudioDAPPaths(msg []byte, fields []string, translate func(string) (string, bool)) []byte {
	w := codeStudioDAPRewriter{msg: msg, fields: fields, translate: translate}
	w.value(codeStudioJSONSpace(msg, 0), "")
	if w.out == nil {
		return msg
	}
	return append(w.out, msg[w.copied:]...)
}

type codeStudioDAPRewriter struct {
	msg       []byte
	out       []byte // nil until the first change
	copied    int    // how much of msg is in out
	fields    []string
	translate func(string) (string, bool)
}

// value handles the value at i, which belongs to the member key, and returns the offset after it.
func (w *codeStudioDAPRewriter) value(i int, key string) int {
	switch w.msg[i] {
	case '{':
		for i = codeStudioJSONSpace(w.msg, i+1); w.msg[i] != '}'; {
			end := codeStudioJSONStringEnd(w.msg, i)
			member := codeStudioJSONString(w.msg[i:end])
			i = codeStudioJSONSpace(w.msg, codeStudioJSONSpace(w.msg, end)+1) // behind the colon
			if slices.Contains(codeStudioDAPOwnFields, member) {
				i = codeStudioJSONValueEnd(w.msg, i)
			} else {
				i = w.value(i, member)
			}
			i = w.next(i)
		}
		return i + 1
	case '[':
		for i = codeStudioJSONSpace(w.msg, i+1); w.msg[i] != ']'; {
			i = w.next(w.value(i, key))
		}
		return i + 1
	case '"':
		end := codeStudioJSONStringEnd(w.msg, i)
		if slices.Contains(w.fields, key) {
			w.replace(i, end)
		}
		return end
	}
	return codeStudioJSONValueEnd(w.msg, i)
}

// next returns the offset of the next member or element, or of the end of their container.
func (w *codeStudioDAPRewriter) next(i int) int {
	if i = codeStudioJSONSpace(w.msg, i); w.msg[i] == ',' {
		i = codeStudioJSONSpace(w.msg, i+1)
	}
	return i
}

func (w *codeStudioDAPRewriter) replace(from, to int) {
	path := codeStudioJSONString(w.msg[from:to])
	pattern, excluded := strings.CutPrefix(path, "!") // of a list of patterns
	translated, changed := w.translate(pattern)
	if !changed {
		return
	}
	if excluded {
		translated = "!" + translated
	}
	literal, err := codeStudioLSPEncodeString(translated)
	if err != nil {
		return
	}
	w.out = append(append(w.out, w.msg[w.copied:from]...), literal...)
	w.copied = to
}
