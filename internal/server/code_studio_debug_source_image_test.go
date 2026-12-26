package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path"
	"slices"
	"strings"
	"testing"
)

// debugSourceImageFiles are programs that go into a library at the line with "stop here". The
// ones of Python and Node serve a page before that.
var debugSourceImageFiles = map[string]string{
	"/workspace/lib-go/go.mod": "module example.com/lib\n\ngo 1.22\n",
	"/workspace/lib-go/main.go": `package main

import (
	"fmt"
	"net/http"
)

func main() {
	request, err := http.NewRequest("GET", "http://127.0.0.1/", nil) // stop here
	fmt.Println(request.URL, err)
}
`,
	"/workspace/lib-py/main.py": `import http.server, threading
import aurago_greeting

server = http.server.HTTPServer(("127.0.0.1", 8123), http.server.SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever, daemon=True).start()
print(aurago_greeting.greet("you"))  # stop here
server.shutdown()
`,
	"/workspace/lib-node/main.js": `const semver = require('/usr/local/lib/node_modules/npm/node_modules/semver');
const server = require('http').createServer((q, s) => s.end('hi'));
server.listen(8123, '127.0.0.1', () => {
  console.log(semver.major('4.5.6')); // stop here
  server.close();
});
`,
}

// debugSourceImagePackage is what pip puts into the home folder.
const debugSourceImagePackage = `def greet(name):
    text = "Hello, " + name
    return text
`

// ask sends a request of the page to a route of the server that debugs in the container.
func (c *dapImage) ask(t *testing.T, handler http.HandlerFunc, target string, answer any) int {
	t.Helper()
	rec := httptest.NewRecorder()
	codeStudioRoute(handler)(rec, httptest.NewRequest(http.MethodGet, "/api/code-studio/"+target, nil))
	if err := json.Unmarshal(rec.Body.Bytes(), answer); err != nil {
		t.Errorf("%s = %d %s: %v", target, rec.Code, rec.Body, err)
	}
	return rec.Code
}

// TestCodeStudioDebugSourceRealImage steps from a program into a library with the debuggers of a
// real image, reads the file that they name, and nothing else. It is opt-in like
// TestCodeStudioDAPRealImage.
func TestCodeStudioDebugSourceRealImage(t *testing.T) {
	c := newDAPImage(t)
	for file, content := range debugSourceImageFiles {
		codeStudioLSPDockerCLI(t, strings.NewReader(content), "exec", "-i", c.name, "sh", "-c", `mkdir -p "${1%/*}" && cat >"$1"`, "sh", file)
	}
	site := strings.TrimSpace(c.sh(t, "python3 -m site --user-site"))
	library := site + "/aurago_greeting/__init__.py"
	codeStudioLSPDockerCLI(t, strings.NewReader(debugSourceImagePackage), "exec", "-i", c.name, "sh", "-c", `mkdir -p "${1%/*}" && cat >"$1"`, "sh", library)
	c.sh(t, "mkdir -p ~/.ssh && echo 'not a key' >~/.ssh/id_ed25519 && ln -s ~/.ssh/id_ed25519 "+site+"/aurago_greeting/linked.py")

	for _, tc := range []struct {
		adapter, project, file string
		launch                 map[string]any
		into                   string // the end of the path of the library
		other                  string // a file near it. js-debug names every script that is loaded, so it is none
		serves                 bool
	}{
		{"go", "/workspace/lib-go", "/workspace/lib-go/main.go", map[string]any{"mode": "debug", "outputMode": "remote", "program": "/workspace/lib-go"},
			"/net/http/request.go", "server.go", false},
		{"python", "/workspace/lib-py", "/workspace/lib-py/main.py", map[string]any{"console": "internalConsole", "redirectOutput": true, "subProcess": false,
			"justMyCode": false, "program": "/workspace/lib-py/main.py"}, "/site-packages/aurago_greeting/__init__.py", "linked.py", true},
		{"node", "/workspace/lib-node", "/workspace/lib-node/main.js", map[string]any{"type": "pwa-node", "console": "internalConsole", "outputCapture": "std",
			"sourceMaps": true, "skipFiles": []string{"<node_internals>/**"}, "__workspaceFolder": "/workspace/lib-node", "program": "/workspace/lib-node/main.js"},
			"/node_modules/npm/node_modules/semver/functions/major.js", "../package.json", true},
	} {
		t.Run(tc.adapter, func(t *testing.T) {
			line := 1 + slices.IndexFunc(strings.Split(debugSourceImageFiles[tc.file], "\n"), func(line string) bool { return strings.Contains(line, "stop here") })
			tc.launch["cwd"], tc.launch["args"], tc.launch["env"] = tc.project, []string{}, map[string]string{}
			program := dapRecordProgram{adapter: tc.adapter, cwd: tc.project, launch: tc.launch, points: dapRecordPoints{tc.file: {{"line": line}}}}
			r := &dapRecorder{t: t, c: c, loaded: map[int]int{}}
			session := dapTestID(1)

			read := func(file string) (int, debugSourceAnswer) {
				var answer debugSourceAnswer
				code := c.ask(t, c.backend.h.handleDebugSource, debugSourcePath(1, file), &answer)
				return code, answer
			}
			refused := func(file, code string) {
				if status, answer := read(file); status < 400 || answer.Code != code || answer.Content != "" {
					t.Errorf("%s = %d %q with %d bytes, want %s", file, status, answer.Code, len(answer.Content), code)
				}
			}
			read1 := ""
			visit := func(p *dapRecordPage) {
				at := p.stop()
				if tc.serves {
					var answer struct{ Ports []codeStudioPort }
					status := c.ask(t, c.backend.h.handlePorts, "ports", &answer)
					if status != http.StatusOK || len(answer.Ports) != 1 || answer.Ports[0].Port != dapImagePort || answer.Ports[0].DebugSession != session {
						t.Errorf("ports = %d %+v, want only %d with the session %s", status, answer.Ports, dapImagePort, session)
					}
				}
				p.ask("stepIn", map[string]any{"threadId": at.ThreadID})
				p.event("stopped")
				var stack struct {
					StackFrames []struct{ Source struct{ Path string } }
				}
				_ = json.Unmarshal(p.ask("stackTrace", map[string]any{"threadId": at.ThreadID, "startFrame": 0, "levels": 20}).Body, &stack)
				if len(stack.StackFrames) == 0 || !strings.HasSuffix(stack.StackFrames[0].Source.Path, tc.into) {
					p.fail("the step does not lead to %s: %+v", tc.into, stack)
				}
				file := stack.StackFrames[0].Source.Path
				status, answer := read(file)
				if want := c.sh(t, "cat '"+file+"'"); status != http.StatusOK || answer.Path != file || answer.Content != want || answer.Truncated || want == "" {
					t.Errorf("%s = %d %q with %d bytes, want %d", file, status, answer.Code, len(answer.Content), len(want))
				}
				read1 = file
				t.Logf("read %s: %d bytes", file, len(answer.Content))

				// Nobody has named these, and it does not help when the page does.
				beside := path.Join(path.Dir(file), tc.other)
				refused(beside, "debug_source_unknown")
				p.answer(p.sendPoints(beside, map[string]any{"line": 1}))
				refused(beside, "debug_source_unknown")
				refused("/home/developer/.ssh/id_ed25519", "debug_source_unknown")
				refused("/etc/passwd", "debug_source_unknown")
				refused(tc.file, "debug_source_in_workspace")
				p.proceed(at)
			}
			script := func(p *dapRecordPage) { visit(p); p.finish() }
			if tc.adapter == "node" {
				r.page = func(p *dapRecordPage, _ string) { visit(p) }
				script = func(p *dapRecordPage) { p.finish() }
			}
			// The pages stop with runtime.Goexit, which must not be that of the test.
			r.pages.Go(func() {})
			done := make(chan struct{})
			go func() { defer close(done); r.run(program, script) }()
			<-done
			if t.Failed() {
				for _, line := range r.lines[max(0, len(r.lines)-12):] {
					raw, _ := json.Marshal(line)
					t.Logf("%.600s", raw)
				}
				return
			}
			refused(read1, "debug_session_unknown")
		})
	}
}
