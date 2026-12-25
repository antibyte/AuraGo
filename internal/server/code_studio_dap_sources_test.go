package server

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// dapSourcesTest is a debugged program of which only the messages are there: those of the page
// and of the adapter go through what remembers the files.
type dapSourcesTest struct {
	t    *testing.T
	link *codeStudioDAPLink
}

func newDAPSourcesTest(t *testing.T, roots ...string) *dapSourcesTest {
	session := &codeStudioDAPSession{paths: newCodeStudioDAPPaths(roots...)}
	return &dapSourcesTest{t, newCodeStudioDAPLink(session, "", nil, nil)}
}

func (d *dapSourcesTest) message(raw string) codeStudioDAPMessage {
	d.t.Helper()
	m, ok := parseCodeStudioDAPMessage([]byte(raw))
	if !ok {
		d.t.Fatalf("no message: %s", raw)
	}
	return m
}

func (d *dapSourcesTest) page(raw string) {
	d.t.Helper()
	m := d.message(raw)
	d.link.noteSources(m)
	d.link.noteRequest(m)
}

func (d *dapSourcesTest) adapter(raw string) {
	d.t.Helper()
	d.link.learnSources(d.message(raw))
}

// stops is the answer of an adapter whose program has stopped in path.
func (d *dapSourcesTest) stops(path string) { d.t.Helper(); d.adapter(dapTestFrames(0, path)) }

func dapTestFrames(seq int, paths ...string) string {
	var frames []string
	for _, path := range paths {
		name, _ := json.Marshal(path)
		frames = append(frames, fmt.Sprintf(`{"id":1,"name":"f","line":3,"source":{"name":"x","path":%s}}`, name))
	}
	return fmt.Sprintf(`{"seq":0,"type":"response","request_seq":%d,"command":"stackTrace","success":true,"body":{"stackFrames":[%s]}}`, seq, strings.Join(frames, ","))
}

func (d *dapSourcesTest) named(path string) bool {
	_, named := d.link.session.sources.find(path)
	return named
}

// require compares what the page may read, the paths given last being remembered last.
func (d *dapSourcesTest) require(want ...string) {
	d.t.Helper()
	var got []string
	sources := &d.link.session.sources
	for e := sources.order.Back(); e != nil; e = e.Prev() {
		got = append(got, e.Value.(codeStudioDAPSource).shown)
	}
	if !slices.Equal(got, want) || len(sources.files) != len(want) {
		d.t.Errorf("remembered %q, want %q", got, want)
	}
}

func TestCodeStudioDAPSourcesOfTheAdapter(t *testing.T) {
	const lib = "/usr/local/go/src/net/http/server.go"
	response := func(command, body string) string {
		return `{"seq":4,"type":"response","request_seq":3,"command":"` + command + `","success":true,"body":` + body + `}`
	}
	event := func(name, body string) string {
		return `{"seq":4,"type":"event","event":"` + name + `","body":` + body + `}`
	}
	const source = `{"name":"x","path":"` + lib + `"}`
	for name, tc := range map[string]struct {
		raw   string
		named bool
	}{
		"stackTrace":                {response("stackTrace", `{"stackFrames":[{"id":1},{"id":2,"source":null},{"id":3,"source":`+source+`}]}`), true},
		"scopes":                    {response("scopes", `{"scopes":[{"name":"Locals","source":`+source+`}]}`), true},
		"loadedSources":             {response("loadedSources", `{"sources":[`+source+`]}`), true},
		"disassemble":               {response("disassemble", `{"instructions":[{"address":"0x1","location":`+source+`}]}`), true},
		"setFunctionBreakpoints":    {response("setFunctionBreakpoints", `{"breakpoints":[{"verified":true,"source":`+source+`}]}`), true},
		"setExceptionBreakpoints":   {response("setExceptionBreakpoints", `{"breakpoints":[{"verified":true,"source":`+source+`}]}`), true},
		"setInstructionBreakpoints": {response("setInstructionBreakpoints", `{"breakpoints":[{"verified":true,"source":`+source+`}]}`), true},
		"output":                    {event("output", `{"category":"stdout","output":"x","source":`+source+`,"line":3}`), true},
		"loadedSource":              {event("loadedSource", `{"reason":"new","source":`+source+`}`), true},

		// Nobody asked about a file of the adapter, and an event does not say what it is about.
		"setBreakpoints":   {response("setBreakpoints", `{"breakpoints":[{"verified":true,"source":`+source+`}]}`), false},
		"breakpoint event": {event("breakpoint", `{"reason":"changed","breakpoint":{"verified":true,"source":`+source+`}}`), false},
		"a refused request": {strings.Replace(response("stackTrace", `{"stackFrames":[{"id":3,"source":`+source+`}]}`),
			`"success":true`, `"success":false`, 1), false},
		"values of the program":  {response("variables", `{"variables":[{"name":"source","value":"`+lib+`","source":`+source+`}],"stackFrames":[{"source":`+source+`}]}`), false},
		"a result":               {response("evaluate", `{"result":"`+lib+`","source":`+source+`,"scopes":[{"source":`+source+`}]}`), false},
		"text of the program":    {event("output", `{"category":"stdout","output":"{\"source\":{\"path\":\"`+lib+`\"}}"}`), false},
		"a path beside a source": {event("output", `{"category":"stdout","output":"x","path":"`+lib+`","source":"`+lib+`"}`), false},
		"another event":          {event("process", `{"name":"`+lib+`","source":`+source+`}`), false},
		"a request":              {`{"seq":4,"type":"request","command":"startDebugging","arguments":{"configuration":{"source":` + source + `}},"body":{"source":` + source + `}}`, false},
	} {
		t.Run(name, func(t *testing.T) {
			d := newDAPSourcesTest(t)
			d.adapter(tc.raw)
			if d.named(lib) != tc.named {
				t.Errorf("remembered: %t, want %t", d.named(lib), tc.named)
			}
		})
	}
}

func TestCodeStudioDAPSourcesOnlyPathsOutside(t *testing.T) {
	d := newDAPSourcesTest(t)
	for _, path := range []string{"", "x.go", "./x.go", "<node_internals>/fs", "file:///usr/x.js", "/usr/a\nb.go", "/usr/a\x00b.go", "/usr/\u2028\x7f",
		"/" + strings.Repeat("a", codeStudioDAPSourcePathLimit), "/workspace", "/workspace/a.go", "/workspace/./b/a.go"} {
		d.stops(path)
	}
	d.require()
	// JSON cannot carry it, but a decoder that is less strict could let it through.
	d.link.session.sources.add(nil, "/usr/\xff.go")
	d.require()
	for _, path := range []string{"/usr/x.go", "/workspace2/x.go", "/workspace/../etc/x.go", "/home/dev/it's ü.py"} {
		d.stops(path)
	}
	d.require("/usr/x.go", "/workspace2/x.go", "/workspace/../etc/x.go", "/home/dev/it's ü.py")
}

func TestCodeStudioDAPSourcesOfAHost(t *testing.T) {
	d := newDAPSourcesTest(t, "/data/app", "/srv/app")
	d.stops("/data/app/main.go")
	d.stops("/srv/app/main.go")
	d.require()
	// The host has a folder of its own with the name that the page knows the workspace by.
	d.stops("/workspace/secret/x.go")
	d.stops("/usr/x.go")
	d.require("//workspace/secret/x.go", "/usr/x.go")
	if path, _ := d.link.session.sources.find("//workspace/secret/x.go"); path != "/workspace/secret/x.go" {
		t.Errorf("the path on the host is %q", path)
	}
}

func TestCodeStudioDAPSourcesForgetTheOldest(t *testing.T) {
	d := newDAPSourcesTest(t)
	path := func(i int) string { return fmt.Sprintf("/usr/lib/%d.go", i) }
	for i := range codeStudioDAPSourcesKept {
		d.stops(path(i))
	}
	d.stops(path(0)) // not the oldest any more
	d.stops("/usr/lib/new.go")
	d.stops("/usr/lib/new.go")
	sources := &d.link.session.sources
	if len(sources.files) != codeStudioDAPSourcesKept || sources.order.Len() != codeStudioDAPSourcesKept {
		t.Errorf("%d paths, %d in the order, want %d", len(sources.files), sources.order.Len(), codeStudioDAPSourcesKept)
	}
	for want, paths := range map[bool][]string{true: {path(0), path(2), path(codeStudioDAPSourcesKept - 1), "/usr/lib/new.go"}, false: {path(1)}} {
		for _, path := range paths {
			if d.named(path) != want {
				t.Errorf("%s is remembered: %t, want %t", path, !want, want)
			}
		}
	}
}

// Adapters repeat the path of a request for breakpoints, some of them as it is on the disk.
func TestCodeStudioDAPSourcesNotOfThePage(t *testing.T) {
	const lib, secret = "/usr/lib/x.py", "/home/dev/.ssh/config.py"
	ask := func(seq int64, path string) string {
		return fmt.Sprintf(`{"seq":%d,"type":"request","command":"setBreakpoints","arguments":{"source":{"path":%q},"breakpoints":[{"line":1}]}}`, seq, path)
	}
	answer := func(seq int64, paths ...string) string {
		var places []string
		for _, path := range paths {
			places = append(places, fmt.Sprintf(`{"verified":true,"source":{"path":%q}}`, path))
		}
		return fmt.Sprintf(`{"seq":9,"type":"response","request_seq":%d,"command":"setBreakpoints","success":true,"body":{"breakpoints":[%s]}}`, seq, strings.Join(places, ","))
	}
	t.Run("a path of the page", func(t *testing.T) {
		d := newDAPSourcesTest(t)
		d.page(ask(2, secret))
		d.adapter(answer(2, secret, "/home/dev/.ssh/real.py"))
		d.adapter(`{"seq":9,"type":"event","event":"breakpoint","body":{"reason":"changed","breakpoint":{"source":{"path":"` + secret + `"}}}}`)
		d.require()
	})
	t.Run("a path of the adapter", func(t *testing.T) {
		d := newDAPSourcesTest(t)
		d.stops(lib)
		d.page(ask(2, lib))
		d.adapter(answer(2, "/usr/lib/y.py")) // where a source map leads, for example
		d.adapter(answer(2, "/usr/lib/z.py")) // nobody has asked twice
		d.require(lib, "/usr/lib/y.py")
	})
	t.Run("the same number twice", func(t *testing.T) {
		for _, requests := range [][]string{{ask(2, lib), ask(2, secret)}, {ask(2, secret), ask(2, lib)}, {ask(3, secret), ask(2, lib)},
			// js-debug cannot tell these two apart.
			{ask(codeStudioDAPExactSeq+1, lib), ask(codeStudioDAPExactSeq+2, secret)}} {
			d := newDAPSourcesTest(t)
			d.stops(lib)
			for _, request := range requests {
				d.page(request)
			}
			for _, seq := range []int64{2, 3, codeStudioDAPExactSeq + 1, codeStudioDAPExactSeq + 2} {
				d.adapter(answer(seq, secret))
			}
			d.require(lib)
		}
	})
	t.Run("a request with two paths", func(t *testing.T) {
		d := newDAPSourcesTest(t)
		d.stops(lib)
		for i, arguments := range []string{`{"source":{"path":"` + lib + `","path":"` + secret + `"}}`, `{"source":{"path":"` + lib + `"},"source":{"path":"` + secret + `"}}`,
			`{"source":{"path":"` + lib + `","Path":"` + secret + `"}}`, `{"source":["` + lib + `"]}`, `{"Source":{"path":"` + secret + `"}}`, `{}`, `[]`} {
			raw := fmt.Sprintf(`{"seq":%d,"type":"request","command":"setBreakpoints","arguments":%s}`, i+1, arguments)
			if m, ok := parseCodeStudioDAPMessage([]byte(raw)); ok {
				d.link.noteSources(m)
				d.link.noteRequest(m)
			}
			d.adapter(answer(int64(i+1), secret))
		}
		d.require(lib)
	})
	t.Run("more open questions than anybody has", func(t *testing.T) {
		d := newDAPSourcesTest(t)
		d.stops(lib)
		for i := range 2 * codeStudioDAPQuestionsKept {
			d.page(ask(int64(i+1), lib))
		}
		if len(d.link.questions) != codeStudioDAPQuestionsKept {
			t.Errorf("%d questions are kept", len(d.link.questions))
		}
	})
}

// The settings of a launch can come from a project. They tell an adapter which folder stands for
// which, so what it then names is not its own.
func TestCodeStudioDAPSourcesNotOfTheSettings(t *testing.T) {
	const secret, other = "/home/dev/secret/x.py", "/usr/lib/x.py"
	launch := func(settings string) string {
		return `{"seq":2,"type":"request","command":"launch","arguments":{` + settings + `}}`
	}
	for name, tc := range map[string]struct {
		request       string
		secret, other bool // may be read afterwards
	}{
		"nothing special":                       {launch(`"program":"/workspace/main.py","cwd":"/workspace","console":"internalConsole","justMyCode":false`), true, true},
		"Delve":                                 {launch(`"substitutePath":[{"from":"/usr/local/go","to":"/home/dev/secret"}]`), false, true},
		"debugpy":                               {launch(`"pathMappings":[{"localRoot":"/home/dev/secret/","remoteRoot":"/workspace"}]`), false, true},
		"js-debug":                              {launch(`"sourceMapPathOverrides":{"webpack:///*":"/home/dev/sec*"}`), false, true},
		"js-debug, a name that nobody replaces": {launch(`"outFiles":["/workspace/**/*.js","!**/node_modules/**"],"resolveSourceMapLocations":["**"]`), true, true},
		"another way to write it":               {launch(`"localRoot":"/home/./dev/x/../secret"`), false, true},
		"a file address":                        {launch(`"localRoot":"file:///home/dev/secret"`), false, true},
		"a folder of the workspace":             {launch(`"localRoot":"/workspace/app","remoteRoot":"/app"`), true, true},
		"out of the workspace":                  {launch(`"localRoot":"/workspace/../home/dev"`), false, true},
		"deep inside":                           {launch(`"a":{"b":[[{"c":"/home/dev"}]]}`), false, true},
		"from where the adapter runs":           {launch(`"localRoot":"../../home/dev/secret"`), false, false},
		"a pattern that goes up":                {launch(`"x":"/usr/*/../../home/dev"`), false, false},
		"the home folder":                       {launch(`"localRoot":"~/secret"`), false, false},
		"everything":                            {launch(`"localRoot":"/"`), false, false},
		// They belong to the program, and no adapter looks for sources there.
		"arguments and variables": {launch(`"args":["/home/dev/secret","../x"],"env":{"A":"/home/dev/secret","B":"~"}`), true, true},
		"attach":                  {strings.Replace(launch(`"localRoot":"/home/dev"`), "launch", "attach", 1), false, true},
		"restart":                 {strings.Replace(launch(`"arguments":{"substitutePath":[{"from":"x","to":"/home/dev"}]}`), "launch", "restart", 1), false, true},
		"a request of one adapter": {`{"seq":2,"type":"request","command":"setPydevdSourceMap","arguments":{"source":{"path":"/home/dev/secret/x.py"},` +
			`"pydevdSourceMaps":[{"line":1,"endLine":9,"runtimeSource":{"path":"<cell>"},"runtimeLine":1}]}}`, false, true},
		"a request without settings": {`{"seq":2,"type":"request","command":"configurationDone"}`, true, true},
		"breakpoints":                {`{"seq":2,"type":"request","command":"setBreakpoints","arguments":{"source":{"path":"/home/dev/secret/x.py"}}}`, true, true},
		"an expression":              {`{"seq":2,"type":"request","command":"evaluate","arguments":{"expression":"open('/home/dev/secret/x.py')","context":"repl"}}`, true, true},
		"the console of Delve": {`{"seq":2,"type":"request","command":"evaluate","arguments":{"expression":" dlv  config SubstitutePath \"/usr\" \"/home/dev/secret\"","context":"repl"}}`,
			false, false},
	} {
		t.Run(name, func(t *testing.T) {
			d := newDAPSourcesTest(t)
			d.page(tc.request)
			d.stops(secret)
			d.stops(other)
			if d.named(secret) != tc.secret || d.named(other) != tc.other {
				t.Errorf("after %s: the secret can be read: %t, want %t; the library: %t, want %t", tc.request, d.named(secret), tc.secret, d.named(other), tc.other)
			}
		})
	}

	t.Run("more settings than anybody has", func(t *testing.T) {
		d := newDAPSourcesTest(t)
		for i := range codeStudioDAPOwnPathsKept + 1 {
			d.link.session.sources.distrust(nil, fmt.Sprintf("/opt/%03d/", i))
		}
		if d.stops(other); d.named(other) {
			t.Error("nobody knows any more which paths are those of the page")
		}
	})
	t.Run("a workspace on a host", func(t *testing.T) {
		// The bridge translates some settings of the page and leaves others alone.
		d := newDAPSourcesTest(t, "/data/app")
		d.page(launch(`"program":"/workspace/main.py","localRoot":"/workspace/secret"`))
		d.stops("/workspace/secret/x.py")
		d.stops("/workspace/other/x.py")
		d.require("//workspace/other/x.py")
	})
	t.Run("the process of a program", func(t *testing.T) {
		root := newDAPSourcesTest(t)
		child := &dapSourcesTest{t, newCodeStudioDAPLink(root.link.session, "", root.link, nil)}
		child.page(launch(`"type":"pwa-node","__workspaceFolder":"/home/dev","__pendingTargetId":"1"`)) // as js-debug wants it back
		child.stops(other)
		root.require(other)
		root.stops(secret)
		root.require(other, secret)
	})
}

// The recordings are what the real adapters say.
func TestCodeStudioDAPSourcesOfTheRecordings(t *testing.T) {
	files, err := filepath.Glob(dapRecordFolder + "/*.jsonl")
	if err != nil || len(files) == 0 {
		t.Fatalf("no recordings: %v", err)
	}
	// A place in each language that the program of the recording has stopped in or gone through.
	wanted := map[string]string{"go-steps": "/usr/local/go/src/", "python-steps": "/usr/lib/python3"}
	for _, file := range files {
		name := strings.TrimSuffix(filepath.Base(file), ".jsonl")
		t.Run(name, func(t *testing.T) {
			recording, err := os.Open(file)
			if err != nil {
				t.Fatal(err)
			}
			defer recording.Close()
			var root *codeStudioDAPSession
			links := map[int]*codeStudioDAPLink{}
			var ofThePage strings.Builder // everything it has said itself, ahead of the adapter
			seen, places := map[string]bool{}, 0
			lines := bufio.NewReaderSize(recording, 1<<20)
			for {
				line, err := lines.ReadBytes('\n')
				if len(line) == 0 {
					break
				}
				var entry struct {
					Socket  int
					Open    *struct{ Session, Parent string }
					From    string
					Message json.RawMessage
				}
				if jsonErr := json.Unmarshal(line, &entry); jsonErr != nil {
					t.Fatal(jsonErr)
				}
				switch {
				case entry.Open != nil && entry.Open.Parent == "":
					root = &codeStudioDAPSession{}
					links[entry.Socket] = newCodeStudioDAPLink(root, entry.Open.Session, nil, nil)
				case entry.Open != nil:
					links[entry.Socket] = newCodeStudioDAPLink(root, entry.Open.Session, &codeStudioDAPLink{}, nil)
				case entry.Message != nil:
					link := links[entry.Socket]
					m, ok := parseCodeStudioDAPMessage(entry.Message)
					if !ok {
						t.Fatalf("no message: %.200s", entry.Message)
					}
					if entry.From == "page" {
						if m.kind == "request" {
							link.noteSources(m)
							link.noteRequest(m)
						}
						ofThePage.Write(entry.Message)
						break
					}
					link.learnSources(m)
					if m.kind == "response" && m.command == "stackTrace" && m.success {
						var body struct{ StackFrames []codeStudioDAPPlace }
						if err := json.Unmarshal(m.body.of(m.raw), &body); err != nil {
							t.Fatal(err)
						}
						for _, frame := range body.StackFrames {
							path := frame.Source.Path
							if !strings.HasPrefix(path, "/") || codeStudioDAPBelow(path, codeStudioWorkspaceRoot) {
								continue
							}
							places++
							if _, named := link.session.sources.find(path); !named {
								t.Errorf("%s cannot be read, although the program has stopped there", path)
							}
						}
					}
					for path := range link.session.sources.files {
						if !seen[path] && strings.Contains(ofThePage.String(), `"`+path+`"`) {
							t.Errorf("the page has said %s before the adapter", path)
						}
						seen[path] = true
					}
				}
				if err != nil {
					break
				}
			}
			t.Logf("%d places in %d files outside of the workspace", places, len(seen))
			if want := wanted[name]; want != "" {
				found := false
				for path := range seen {
					found = found || strings.HasPrefix(path, want)
				}
				if !found {
					t.Errorf("no file below %s: %v", want, seen)
				}
			}
		})
	}
}
