package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"testing"

	"github.com/gorilla/websocket"
)

// dapRecordFolder has the recordings, the programs they are made with and a guide to both.
// The packaging of the web files leaves out ui/testdata, but not a testdata in ui/js.
const dapRecordFolder = "../../ui/testdata/code-studio-debug"

func dapRecordSource(t *testing.T, file string) string {
	source, err := os.ReadFile(filepath.Join(dapRecordFolder, filepath.FromSlash(file)))
	if err != nil {
		t.Error(err)
		runtime.Goexit()
	}
	return string(source)
}

// TestCodeStudioDAPRecord writes the conversations of the debug page with the real adapters to
// dapRecordFolder. The front end is tested with them. It is opt-in: AURAGO_DAP_RECORD=1 and
// AURAGO_STUDIO_IMAGE, as for TestCodeStudioDAPRealImage. AURAGO_DAP_LAB names a copy of
// workspace/orbit-lab with its node_modules for Linux; without it the recordings of vitest and
// jest stay as they are. -run 'TestCodeStudioDAPRecord/go-steps' makes only one.
func TestCodeStudioDAPRecord(t *testing.T) {
	if os.Getenv("AURAGO_DAP_RECORD") == "" {
		t.Skip("set AURAGO_DAP_RECORD=1 and AURAGO_STUDIO_IMAGE to write the recordings for the front end again")
	}
	folder := dapRecordFolder
	if other := os.Getenv("AURAGO_DAP_RECORD_TO"); other != "" { // to compare two runs
		folder = other
	}
	c := newDAPImage(t)
	c.sh(t, "rm -rf /workspace/*")
	c.uploadDAPWorkspace(t)
	lab := os.Getenv("AURAGO_DAP_LAB")
	if lab != "" {
		c.uploadDAPModules(t, lab)
	}
	versions := c.dapVersions(t, lab != "")
	before := c.stateWithoutCaches(t)
	for _, recording := range slices.Concat(dapRecordings, dapRecordNodeRuns) {
		t.Run(recording.name, func(t *testing.T) {
			if recording.lab && lab == "" {
				t.Skip("AURAGO_DAP_LAB is not set")
			}
			r := &dapRecorder{t: t, c: c, loaded: map[int]int{}}
			// The pages stop with runtime.Goexit, which must not be that of the test.
			r.pages.Go(func() {})
			done := make(chan struct{})
			go func() { defer close(done); recording.record(r); r.pages.Wait() }()
			<-done
			if t.Failed() {
				for _, line := range r.lines[max(0, len(r.lines)-12):] {
					raw, _ := json.Marshal(line)
					t.Logf("%.600s", raw)
				}
				return
			}
			head := map[string]any{"recording": recording.name, "shows": recording.shows, "image": os.Getenv("AURAGO_STUDIO_IMAGE"), "versions": versions}
			if r.dropped > 0 {
				head["dropped"] = map[string]int{"loadedSource": r.dropped}
			}
			if err := os.WriteFile(filepath.Join(folder, recording.name+".jsonl"), dapRecordContent(t, head, r.lines), 0o644); err != nil {
				t.Fatal(err)
			}
			c.stateWithoutCaches(t)
			c.requireState(t, before)
		})
	}
}

// stateWithoutCaches is state after the package managers and test runners have lost what they
// keep. The debuggers leave nothing.
func (c *dapImage) stateWithoutCaches(t *testing.T) string {
	t.Helper()
	c.sh(t, `rm -rf /tmp/node-compile-cache /tmp/jest_rs /tmp/yarn--*
cd /workspace && rm -rf orbit-lab/node_modules/.vite orbit-lab/node_modules/.vitest-cache && find . -name .pytest_cache -prune -exec rm -rf {} +`)
	return c.state(t)
}

// uploadDAPWorkspace copies the programs into the container, as files of its user.
func (c *dapImage) uploadDAPWorkspace(t *testing.T) {
	t.Helper()
	root := filepath.Join(dapRecordFolder, "workspace")
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		content, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		name, err := filepath.Rel(root, path)
		codeStudioLSPDockerCLI(t, bytes.NewReader(content), "exec", "-i", c.name, "sh", "-c", `mkdir -p "${1%/*}" && cat >"$1"`, "sh", "/workspace/"+filepath.ToSlash(name))
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}

// uploadDAPModules goes through a second container, because a copy made by Windows would lose
// the links in node_modules/.bin.
func (c *dapImage) uploadDAPModules(t *testing.T, lab string) {
	t.Helper()
	pack := exec.Command("docker", "run", "--rm", "--network", "none", "--entrypoint", "tar", "-v", lab+":/lab:ro", os.Getenv("AURAGO_STUDIO_IMAGE"), "-C", "/lab", "-cf", "-", "node_modules")
	unpack := exec.Command("docker", "exec", "-i", c.name, "tar", "-C", dapRecordLab, "--no-same-owner", "-xf", "-")
	files, err := pack.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	var problems bytes.Buffer
	unpack.Stdin, unpack.Stderr = files, &problems
	if err := pack.Start(); err != nil {
		t.Fatal(err)
	}
	if err := unpack.Run(); err != nil {
		t.Fatalf("%v: %s", err, problems.String())
	}
	if err := pack.Wait(); err != nil {
		t.Fatal(err)
	}
}

func (c *dapImage) dapVersions(t *testing.T, lab bool) map[string]string {
	t.Helper()
	script := `say() { printf '%s\t%s\n' "$1" "$2"; }
say go "$(go env GOVERSION)"; say delve "$(dlv version | sed -n 's/^Version: //p')"
say python "$(python3 -c 'import platform; print(platform.python_version())')"
say debugpy "$(cd / && PYTHONPATH=/opt/aurago-debug/debugpy python3 -c 'import debugpy; print(debugpy.__version__)')"
say pytest "$(python3 -c 'import pytest; print(pytest.__version__)')"
say node "$(node --version)"; say js-debug "$(sed -n 's/.*="js-debug",[A-Za-z]*="\([0-9.]*\)".*/\1/p' /opt/aurago-debug/js-debug/src/dapDebugServer.js | head -1)"
cd /tmp && say npm "$(npm --version)"; say pnpm "$(pnpm --version)"; say yarn "$(yarn --version)"; say tsx "$(tsx --version | sed -n 's/^tsx v//p')"
`
	if lab {
		script += `cd ` + dapRecordLab + ` && for tool in vitest jest; do say $tool "$(node -p "require('./node_modules/$tool/package.json').version")"; done` + "\n"
	}
	versions := map[string]string{}
	for _, line := range strings.Split(strings.TrimSpace(c.sh(t, script)), "\n") {
		name, version, _ := strings.Cut(line, "\t")
		versions[name] = version
	}
	return versions
}

// dapRecordRules replace what is different in every run. Each value of a kind gets the same
// replacement wherever a rule finds it: the first one the first number, and so on. Without a
// kind all values get the same text. The guide in dapRecordFolder has the same list.
var dapRecordRules = []struct {
	kind    string
	pattern *regexp.Regexp          // the value is its first group
	name    func(number int) string // of the value that comes so many places after the first one
}{
	{"process", regexp.MustCompile(`"systemProcessId":\s*(\d+)`), dapRecordNumber},
	{"process", regexp.MustCompile(`"name":\s*"[^"\[]+ \[(\d+)\]"`), dapRecordNumber}, // as js-debug calls them
	{"process", regexp.MustCompile(`Process (\d+) has exited`), dapRecordNumber},
	{"process", regexp.MustCompile(`\(node:(\d+)\)`), dapRecordNumber},
	{"port", regexp.MustCompile(`"host":\s*"127\.0\.0\.1",\s*"port":\s*(\d+)`), dapRecordNumber}, // of debugpy
	{"", regexp.MustCompile(`\(Thread (\d+)\)`), dapRecordText("1001")},                          // the goroutines change it
	{dapRecordGoroutine, regexp.MustCompile(`\[Go (\d+)\]`), dapRecordNext},
	{dapRecordGoroutine, regexp.MustCompile(`"id":\s*(\d+),\s*"name":\s*"(?:\* )?\[Go`), dapRecordNext},
	{dapRecordGoroutine, regexp.MustCompile(`"threadId":\s*(\d+)`), dapRecordNext},
	{"address", regexp.MustCompile(`0x([0-9a-f]{9,16})\b`), func(number int) string { return fmt.Sprintf("%012x", 0xc000000000+16*number) }},
	{"", regexp.MustCompile(`\b(?:stackguard[01]|lo|hi|sp): (\d{12,15})\b`), dapRecordText("824633720832")}, // the stack of a goroutine
	{"target", regexp.MustCompile(`"__pendingTargetId":\s*"([0-9a-f]{24})`), func(number int) string { return fmt.Sprintf("%024x", 1+number) }},
	{"", regexp.MustCompile(`\((\d+\.\d+)s\)`), dapRecordDuration},
	{"", regexp.MustCompile(` in (\d+\.\d+)s`), dapRecordDuration},
	{"", regexp.MustCompile(`"output":\s*"(\d+\.\d+)s - `), dapRecordDuration}, // of debugpy
	{"", regexp.MustCompile(`duration_ms:? (\d+(?:\.\d+)?)`), dapRecordDuration},
	{"", regexp.MustCompile(` \((\d+(?:\.\d+)?) m?s\)`), dapRecordDuration},                             // of jest
	{"", regexp.MustCompile(`Time: +(\d+(?:\.\d+)? s(?:, estimated \d+ s)?)`), dapRecordText("0.00 s")}, // of jest
	{"", regexp.MustCompile(`Duration [^ ]+ (\d+(?:\.\d+)?m?s)`), dapRecordText("0.00s")},               // of vitest, as the next two
	{"", regexp.MustCompile(`\(([a-z]+ \d+%[^)]*)\)`), dapRecordText("transform 50%, import 45%, worker 5%")},
	{"", regexp.MustCompile(`(\d+)\\u001b\[2mms`), dapRecordText("0")},
	{"", regexp.MustCompile(`Start at [^"]{0,12}?(\d\d:\d\d:\d\d)`), dapRecordText("12:00:00")},
	{"", regexp.MustCompile(`/tmp/aurago-dap-([A-Za-z0-9]+)`), dapRecordText("folder")},
}

const dapRecordGoroutine = "goroutine" // these rules are for Go only

func dapRecordNext(number int) string   { return fmt.Sprint(number) }
func dapRecordNumber(number int) string { return fmt.Sprint(1001 + number) }
func dapRecordDuration(int) string      { return "0.00" }

func dapRecordText(text string) func(int) string { return func(int) string { return text } }

// dapRecordContent returns the content of a recording: the head, then one line for each message.
func dapRecordContent(t *testing.T, head map[string]any, lines []dapRecordLine) []byte {
	t.Helper()
	var text bytes.Buffer
	encoder := json.NewEncoder(&text)
	encoder.SetEscapeHTML(false)
	for _, line := range lines {
		if err := encoder.Encode(line); err != nil {
			t.Fatal(err)
		}
	}
	content := text.String()
	known := map[string]map[string]string{dapRecordGoroutine: {"0": "0", "1": "1"}} // none, and that of main
	for _, rule := range dapRecordRules {
		if rule.kind == dapRecordGoroutine && !strings.HasPrefix(fmt.Sprint(head["recording"]), "go-") {
			continue
		}
		if known[rule.kind] == nil {
			known[rule.kind] = map[string]string{}
		}
		content = replaceDAPRecordValues(content, rule.pattern, func(value string) string {
			if rule.kind == "" {
				return rule.name(0)
			}
			if known[rule.kind][value] == "" {
				known[rule.kind][value] = rule.name(len(known[rule.kind]))
			}
			return known[rule.kind][value]
		})
	}
	var first bytes.Buffer
	encoder = json.NewEncoder(&first)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(head); err != nil {
		t.Fatal(err)
	}
	return append(first.Bytes(), content...)
}

func replaceDAPRecordValues(content string, pattern *regexp.Regexp, replacement func(value string) string) string {
	var out strings.Builder
	last := 0
	for _, at := range pattern.FindAllStringSubmatchIndex(content, -1) {
		out.WriteString(content[last:at[2]])
		out.WriteString(replacement(content[at[2]:at[3]]))
		last = at[3]
	}
	out.WriteString(content[last:])
	return out.String()
}

// The recordings are read by tests in JavaScript. This one keeps them whole: every answer has its
// request, every socket ends, and nothing in them comes from the run or the computer that made
// them.
func TestCodeStudioDAPRecordings(t *testing.T) {
	files, err := filepath.Glob(filepath.Join(dapRecordFolder, "*.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, recording := range slices.Concat(dapRecordings, dapRecordNodeRuns) {
		names = append(names, recording.name+".jsonl")
	}
	slices.Sort(names)
	for i, file := range files {
		files[i] = filepath.Base(file)
	}
	if !slices.Equal(files, names) {
		t.Fatalf("recordings: %v\nthe recorder makes: %v", files, names)
	}
	private := regexp.MustCompile(`(?i)[a-z]:\\\\|/mnt/c|/Users/|/tmp/aurago-dap-[^f"]|ws://`)
	guide, err := os.ReadFile(filepath.Join(dapRecordFolder, "README.md"))
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range names {
		content, err := os.ReadFile(filepath.Join(dapRecordFolder, name))
		if err != nil {
			t.Fatal(err)
		}
		if found := private.Find(content); found != nil {
			t.Errorf("%s contains %q", name, found)
		}
		if !bytes.Contains(guide, []byte("`"+name+"`")) {
			t.Errorf("the guide does not mention %s", name)
		}
		lines := strings.Split(strings.TrimSpace(string(content)), "\n")
		open := map[int]map[int]string{}
		var head map[string]any
		if err := json.Unmarshal([]byte(lines[0]), &head); err != nil {
			t.Fatalf("%s:1: %v", name, err)
		}
		var all []dapRecordLine
		for i, raw := range lines[1:] {
			var line dapRecordLine
			var m dapTestMessage
			if err := json.Unmarshal([]byte(raw), &line); err != nil || line.Message != nil && json.Unmarshal(line.Message, &m) != nil {
				t.Fatalf("%s:%d: %v", name, i+2, err)
			}
			all = append(all, line)
			switch {
			case line.Open != nil:
				open[line.Socket] = map[int]string{}
			case line.Close != nil:
				delete(open, line.Socket)
				if code := line.Close["code"]; code != float64(websocket.CloseNormalClosure) && code != float64(codeStudioDAPCloseStartFailed) {
					t.Errorf("%s:%d: a socket closed with %v", name, i+2, line.Close)
				}
			case open[line.Socket] == nil:
				t.Errorf("%s:%d: a message on a socket that is not open", name, i+2)
			case line.From == "page" && m.Type == "request":
				open[line.Socket][m.Seq] = m.Command
			case line.From == "adapter" && m.Type == "response":
				if open[line.Socket][m.RequestSeq] != m.Command {
					t.Errorf("%s:%d: an answer to nothing", name, i+2)
				}
			}
		}
		if len(open) > 0 {
			t.Errorf("%s: %d sockets stay open", name, len(open))
		}
		if !bytes.Equal(dapRecordContent(t, head, all), content) {
			t.Errorf("%s was changed by hand or made before the last change of dapRecordRules", name)
		}
	}
}
