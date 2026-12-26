package server

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestCodeStudioDAPPaths(t *testing.T) {
	linked := newCodeStudioDAPPaths("/data/projects/app", "/home/dev/app") // the second one is a link to the first
	root := newCodeStudioDAPPaths("/")
	for name, tc := range map[string]struct {
		paths       *codeStudioDAPPaths
		toAdapter   bool
		message     string
		want        string // "" for no change
		description string
	}{
		"launch": {linked, true,
			`{"command":"launch","arguments":{"program":"/workspace/cmd/x","cwd":"/workspace","output":"/workspace/x","python":["/workspace/.venv/bin/python"],"sourceRoot":"/workspace/src/","runtimeExecutable":"/workspace/node_modules/.bin/tsx","__workspaceFolder":"/workspace"}}`,
			`{"command":"launch","arguments":{"program":"/data/projects/app/cmd/x","cwd":"/data/projects/app","output":"/data/projects/app/x","python":["/data/projects/app/.venv/bin/python"],"sourceRoot":"/data/projects/app/src/","runtimeExecutable":"/data/projects/app/node_modules/.bin/tsx","__workspaceFolder":"/data/projects/app"}}`, ""},
		"patterns": {linked, true,
			`{"arguments":{"outFiles":["/workspace/dist/**/*.js","!/workspace/node_modules/**","!**/x/**"],"skipFiles":["<node_internals>/**","/workspace/lib/*"],"resolveSourceMapLocations":["!/workspace/a/**"]}}`,
			`{"arguments":{"outFiles":["/data/projects/app/dist/**/*.js","!/data/projects/app/node_modules/**","!**/x/**"],"skipFiles":["<node_internals>/**","/data/projects/app/lib/*"],"resolveSourceMapLocations":["!/data/projects/app/a/**"]}}`, ""},
		"breakpoints": {linked, true,
			`{"seq":4, "command":"setBreakpoints","arguments":{"source":{"name":"/workspace/x","path":"/workspace/a b/ä.go"},"breakpoints":[{"line":3,"condition":"p == \"/workspace/x\"","logMessage":"/workspace"}]}}`,
			`{"seq":4, "command":"setBreakpoints","arguments":{"source":{"name":"/workspace/x","path":"/data/projects/app/a b/ä.go"},"breakpoints":[{"line":3,"condition":"p == \"/workspace/x\"","logMessage":"/workspace"}]}}`, ""},
		"what belongs to the program": {linked, true,
			`{"arguments":{"expression":"/workspace/x","args":["/workspace/x","--path=/workspace/y",{"path":"/workspace/z"}],"env":{"path":"/workspace/bin","cwd":"/workspace"},"text":"/workspace"}}`, "", ""},
		"names in another place": {linked, true, `{"path":{"x":"/workspace/a"},"cwd":[["/workspace/b"]],"program":null,"python":7}`,
			`{"path":{"x":"/workspace/a"},"cwd":[["/data/projects/app/b"]],"program":null,"python":7}`, ""},
		"not below the workspace": {linked, true,
			`{"arguments":{"source":{"path":"/workspace-evil/x"},"program":"/workspaces/x","cwd":"workspace/x","output":"/tmp/aurago-dlv-1","python":"C:\\workspace"}}`, "", ""},
		"dots that leave the workspace": {linked, true, `{"path":"/workspace/../etc/passwd","cwd":"/workspace/a/../../etc","program":"/workspace/.."}`, "", ""},
		"dots that stay":                {linked, true, `{"path":"/workspace/a/../b"}`, `{"path":"/data/projects/app/a/../b"}`, ""},
		"escaped spelling":              {linked, true, "{\"p\x5cu0061th\":\"\x5c/work\x5cu0073pace/x\"}", "{\"p\x5cu0061th\":\"/data/projects/app/x\"}", ""},

		"stack": {linked, false,
			`{"seq":1,"body":{"stackFrames":[{"name":"/data/projects/app/x","source":{"name":"main.go","path":"/data/projects/app/main.go"}},{"source":{"path":"/home/dev/app/lib.go"}},{"source":{"path":"/usr/local/go/src/fmt/print.go"}}]}}`,
			`{"seq":1,"body":{"stackFrames":[{"name":"/data/projects/app/x","source":{"name":"main.go","path":"/workspace/main.go"}},{"source":{"path":"/workspace/lib.go"}},{"source":{"path":"/usr/local/go/src/fmt/print.go"}}]}}`, ""},
		"output and results": {linked, false,
			`{"body":{"output":"/data/projects/app/x failed\n","result":"/data/projects/app","value":"/data/projects/app","source":{"path":"/data/projects/app/x"}}}`,
			`{"body":{"output":"/data/projects/app/x failed\n","result":"/data/projects/app","value":"/data/projects/app","source":{"path":"/workspace/x"}}}`, ""},
		"a neighbour of the folder":          {linked, false, `{"path":"/data/projects/application/x"}`, "", ""},
		"a folder of the host with our name": {linked, false, `{"path":"/workspace/secret"}`, `{"path":"//workspace/secret"}`, ""},
		"and back":                           {linked, true, `{"path":"//workspace/secret"}`, `{"path":"/workspace/secret"}`, ""},

		"the whole host":          {root, true, `{"cwd":"/workspace","path":"/workspace/etc/x"}`, `{"cwd":"/","path":"/etc/x"}`, ""},
		"the whole host and back": {root, false, `{"cwd":"/","path":"/etc/x"}`, `{"cwd":"/workspace/","path":"/workspace/etc/x"}`, ""},
		"the local workspace":     {nil, true, `{"path":"/workspace/x"}`, "", ""},
	} {
		t.Run(name, func(t *testing.T) {
			if !json.Valid([]byte(tc.message)) {
				t.Fatalf("the message is no JSON: %s", tc.message)
			}
			translate, want := tc.paths.toPage, tc.want
			if tc.toAdapter {
				translate = tc.paths.toAdapter
			}
			if want == "" {
				want = tc.message
			}
			if got := string(translate([]byte(tc.message))); got != want {
				t.Errorf("got\n%s\nwant\n%s", got, want)
			}
		})
	}
	if newCodeStudioDAPPaths("", "relative") != nil {
		t.Error("a workspace without a folder has no paths to translate")
	}
}

// The walk over a message must neither fail nor change anything on JSON of any shape.
func FuzzCodeStudioDAPPaths(f *testing.F) {
	for _, seed := range []string{`{}`, `[]`, `"path"`, ` { "path" : [ "/workspace" , [ ] , { } ] , "a" : -1.5e+3 } `, `{"path":"/workspace/\\\"","":{"":[true,false,null]}}`, `{"env":[{"path":"/workspace"}],"cwd":"/workspace"}`, `7`} {
		f.Add([]byte(seed))
	}
	same := &codeStudioDAPPaths{roots: []string{"/workspace"}}
	moved := newCodeStudioDAPPaths("/srv/app")
	f.Fuzz(func(t *testing.T, message []byte) {
		if !json.Valid(message) {
			t.Skip()
		}
		_, _ = parseCodeStudioDAPMessage(message)
		if got := same.toAdapter(message); !sameCodeStudioJSON(got, message) {
			t.Fatalf("%q became %q", message, got)
		}
		if got := moved.toPage(moved.toAdapter(message)); !json.Valid(got) || !strings.Contains(string(message), "/") && string(got) != string(message) {
			t.Fatalf("%q became %q", message, got)
		}
	})
}
