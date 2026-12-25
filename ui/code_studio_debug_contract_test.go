package ui

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// The page translates every code of the debugger bridge and knows its limits. Both are compared with the files of the
// server here. CODE_STUDIO_SERVER_DIR: see code_studio_templates_contract_test.go.

type codeStudioDebugFacts struct {
	Ends, Texts []string          // the codes that have a rule, and those with a sentence of their own
	Forbidden   map[string]string // the sentence of a close frame -> its code
	Closes      map[string]string // number -> code
	Unexplained string
	Processes   int
	Requests    []string
	Output      string // of a Go launch in the session "ID"
	MaxRequest  int
}

func codeStudioDebugPage(t *testing.T) codeStudioDebugFacts {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("NOT CHECKED: node is not installed")
	}
	const script = `const { pureModel } = require('./js/desktop/apps/code-studio/commands.fixture.cjs');
const { MACHINE } = require('./js/desktop/apps/code-studio/dap-stage.fixture.cjs');
const ends = pureModel('debug-ends.js'), wire = pureModel('dap-wire.js'), adapters = pureModel('dap-adapters.js');
const Closes = Object.fromEntries([1000, 1008, 1011, 1012, 4401, 4403, 4404, 4429, 4500].map(code => [code, ends.closeCode({ code, reason: '' })]));
process.stdout.write(JSON.stringify({ Ends: Object.keys(ends.ENDS), Texts: Object.keys(ends.TEXTS), Forbidden: ends.FORBIDDEN, Closes, Unexplained: ends.closeCode({ code: 4999, reason: '' }),
    Processes: MACHINE.PROCESSES, Requests: [...wire.REQUESTS], MaxRequest: wire.MAX_REQUEST, Output: adapters.launchArguments('go', { mode: 'debug', program: '.' }, 'ID').output }));`
	cmd := exec.CommandContext(t.Context(), node, "-e", script)
	var problems strings.Builder
	cmd.Stderr = &problems
	output, err := cmd.Output()
	if err != nil {
		t.Fatalf("read the models of the page: %v\n%s", err, problems.String())
	}
	var facts codeStudioDebugFacts
	if err := json.Unmarshal(output, &facts); err != nil {
		t.Fatal(err)
	}
	return facts
}

// codeStudioDebugSources returns the files of the server that belong to the debugger, as one text.
func codeStudioDebugSources(t *testing.T) string {
	t.Helper()
	var all strings.Builder
	for _, pattern := range []string{"code_studio_dap*.go", "code_studio_debug*.go"} {
		names, err := filepath.Glob(filepath.Join(codeStudioServerDir(), pattern))
		if err != nil {
			t.Fatal(err)
		}
		for _, name := range names {
			if strings.HasSuffix(name, "_test.go") {
				continue
			}
			content, err := os.ReadFile(name)
			if err != nil {
				t.Fatal(err)
			}
			all.Write(content)
		}
	}
	if all.Len() == 0 {
		t.Skip("NOT CHECKED: this checkout has no debugger bridge yet")
	}
	return strings.ReplaceAll(all.String(), "\r\n", "\n")
}

func serverMatch(t *testing.T, name, pattern string) string {
	t.Helper()
	found := regexp.MustCompile(pattern).FindStringSubmatch(codeStudioServerFile(t, name))
	if found == nil {
		t.Fatalf("%s has nothing like %s any more", name, pattern)
	}
	return found[1]
}

func TestCodeStudioDebugEndsAreThoseOfTheServer(t *testing.T) {
	source := codeStudioDebugSources(t)
	page := codeStudioDebugPage(t)

	var codes []string
	for _, found := range regexp.MustCompile(`"(debugger_[a-z_]+)"`).FindAllStringSubmatch(source, -1) {
		codes = append(codes, found[1])
	}
	slices.Sort(codes)
	codes = slices.Compact(codes)
	if len(codes) < 10 {
		t.Fatalf("only %d codes found: %q", len(codes), codes)
	}
	for _, code := range codes {
		if !slices.Contains(page.Ends, code) || !slices.Contains(page.Texts, code) {
			t.Errorf("debug-ends.js has no sentence for %s", code)
		}
	}
	for _, code := range page.Ends {
		if strings.HasPrefix(code, "debugger_") && !slices.Contains(codes, code) {
			t.Errorf("debug-ends.js knows %s, the server does not", code)
		}
	}
	// The reasons that the debugger shares with the programs.
	for name, patterns := range map[string][]string{
		"code_studio_runs_life.go":       {`codeStudioRunCauseTime\s+= "([a-z_]+)"`, `codeStudioRunCauseShutdown\s+= "([a-z_]+)"`},
		"code_studio_process_scripts.go": {`codeStudioCodeStartTimeout\s+= "([a-z_]+)"`, `errCodeStudioContainerStopped\s+= &codeStudioLostError\{"([a-z_]+)"`, `errCodeStudioConnectionLost\s+= &codeStudioLostError\{"([a-z_]+)"`},
	} {
		for _, pattern := range patterns {
			if code := serverMatch(t, name, pattern); !slices.Contains(page.Ends, code) {
				t.Errorf("debug-ends.js does not know %s of %s", code, name)
			}
		}
	}
}

func TestCodeStudioDebugCloseFramesAreThoseOfTheServer(t *testing.T) {
	codeStudioDebugSources(t)
	page := codeStudioDebugPage(t)
	for name, facts := range map[string]map[string]string{
		"code_studio_lsp.go":    {"NotInstalled": "debugger_missing", "TooMany": "debugger_limit", "StartFailed": "debugger_start_failed"},
		"code_studio_access.go": {"SignedOut": "unauthorized", "Forbidden": "access_ended"},
	} {
		for constant, code := range facts {
			number := serverMatch(t, name, `codeStudio(?:LSP)?Close`+constant+`\s+= (\d+)`)
			if page.Closes[number] != code {
				t.Errorf("%s of %s is %s, the page takes it for %q", constant, name, number, page.Closes[number])
			}
		}
	}
	if page.Closes["1000"] != "" || page.Closes["1012"] != "settings_changed" || page.Unexplained != "unexplained" {
		t.Errorf("closes: %v, unknown: %q", page.Closes, page.Unexplained)
	}
	// 4403 says why only in its text.
	access := codeStudioServerFile(t, "code_studio_access.go")
	sentences := map[string]string{}
	for _, found := range regexp.MustCompile(`forbidden\("([a-z_]+)", "([^"]+)"\)`).FindAllStringSubmatch(access, -1) {
		sentences[found[2]] = found[1]
	}
	off := regexp.MustCompile(`Code: "(code_studio_disabled)", Message: "([^"]+)"`).FindStringSubmatch(access)
	if len(sentences) < 4 || off == nil {
		t.Fatalf("the reasons of the server were not found: %v, %q", sentences, off)
	}
	sentences[off[2]] = off[1]
	for sentence, code := range sentences {
		if page.Forbidden[sentence] != code {
			t.Errorf("the page takes %q for %q, it is %s", sentence, page.Forbidden[sentence], code)
		}
	}
	if len(page.Forbidden) != len(sentences) {
		t.Errorf("the page knows %d reasons, the server has %d", len(page.Forbidden), len(sentences))
	}
}

func TestCodeStudioDebugLimitsAreThoseOfTheServer(t *testing.T) {
	source := codeStudioDebugSources(t)
	page := codeStudioDebugPage(t)
	number := func(pattern string) int {
		t.Helper()
		found := regexp.MustCompile(pattern).FindStringSubmatch(source)
		if found == nil {
			t.Fatalf("the debugger of the server has nothing like %s any more", pattern)
		}
		value, err := strconv.Atoi(found[1])
		if err != nil {
			t.Fatal(err)
		}
		return value
	}
	if processes := number(`codeStudioDAPProcesses\s+= (\d+)`); page.Processes != processes {
		t.Errorf("the page opens %d processes, the server %d", page.Processes, processes)
	}
	if limit := number(`codeStudioDAPMessageLimit\s+= (\d+) << 20`) << 20; page.MaxRequest > limit {
		t.Errorf("the page sends up to %d bytes, the server takes %d", page.MaxRequest, limit)
	}
	program := regexp.MustCompile(`session\.program = "([^"]+)" \+ request\.session`).FindStringSubmatch(source)
	if program == nil || page.Output != program[1]+"ID" {
		t.Errorf("the page builds into %q, the server wants %q", page.Output, program)
	}
	for _, command := range []string{"attach", "restart", "runInTerminal", "startDebugging"} {
		if slices.Contains(page.Requests, command) {
			t.Errorf("the page may send %s", command)
		}
	}
}
