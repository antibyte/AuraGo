package ui

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// The page has commands that install a debugger into an image of the user (debug-remedies.js). They have to be those the server
// gives an SSH host, with the versions and checksums of the image AuraGo publishes.

type codeStudioDebugRemedies struct {
	Versions map[string]string `json:"VERSIONS"`
	SHA256   map[string]string `json:"SHA256"`
	Installs map[string]struct {
		Needs   []string `json:"needs"`
		Command string   `json:"command"`
	} `json:"INSTALLS"`
}

func codeStudioDebugRemediesOfPage(t *testing.T) codeStudioDebugRemedies {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("NOT CHECKED: node is not installed")
	}
	const script = `const { pureModel } = require('./js/desktop/apps/code-studio/commands.fixture.cjs');
const { VERSIONS, SHA256, INSTALLS } = pureModel('debug-remedies.js');
process.stdout.write(JSON.stringify({ VERSIONS, SHA256, INSTALLS }));`
	output, err := exec.CommandContext(t.Context(), node, "-e", script).Output()
	if err != nil {
		t.Fatalf("read the remedies of the page: %v", err)
	}
	var found codeStudioDebugRemedies
	if err := json.Unmarshal(output, &found); err != nil {
		t.Fatal(err)
	}
	if len(found.Installs) != 3 {
		t.Fatalf("the page can install %d debuggers, want 3", len(found.Installs))
	}
	return found
}

func TestCodeStudioDebugRemediesHaveTheVersionsOfTheImage(t *testing.T) {
	page := codeStudioDebugRemediesOfPage(t)
	path := filepath.Join(codeStudioServerDir(), "..", "..", "deploy", "docker", "Dockerfile.code-studio")
	text, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	image := map[string]string{}
	for _, found := range regexp.MustCompile(`(?m)^ARG (\w+)=(\S+)\r?$`).FindAllStringSubmatch(string(text), -1) {
		image[found[1]] = found[2]
	}
	if image["DELVE_VERSION"] == "" {
		t.Skip("NOT CHECKED: the image of this checkout has no debuggers yet")
	}
	for name, got := range map[string]string{
		"DELVE_VERSION": page.Versions["dlv"], "DEBUGPY_VERSION": page.Versions["debugpy"], "JS_DEBUG_VERSION": page.Versions["js_debug"],
		"DEBUGPY_SHA256": page.SHA256["debugpy"], "JS_DEBUG_SHA256": page.SHA256["js_debug"],
	} {
		if got != image[name] {
			t.Errorf("%s = %q in the page, %q in the image", name, got, image[name])
		}
	}
	for tool, install := range page.Installs {
		if !strings.Contains(install.Command, page.Versions[tool]) || !strings.Contains(install.Command, page.SHA256[tool]) {
			t.Errorf("the command for %s does not name its version and checksum: %s", tool, install.Command)
		}
	}
}

func TestCodeStudioDebugRemediesAreTheCommandsOfTheServer(t *testing.T) {
	page := codeStudioDebugRemediesOfPage(t)
	source, err := os.ReadFile(filepath.Join(codeStudioServerDir(), "code_studio_debug_adapters.go"))
	if err != nil {
		t.Skip("NOT CHECKED: this checkout has no commands for SSH hosts yet")
	}
	text := strings.ReplaceAll(string(source), "\r\n", "\n")
	values := map[string]string{}
	for _, found := range regexp.MustCompile(`(?m)^\s*(codeStudio\w+)\s*=\s*"([^"]*)"$`).FindAllStringSubmatch(text, -1) {
		values[found[1]] = found[2]
	}
	// What stands in quotation marks of either kind and in constants, in one piece.
	join := func(expression string) string {
		var all strings.Builder
		for _, part := range regexp.MustCompile("`[^`]*`|\"[^\"]*\"|\\w+").FindAllString(expression, -1) {
			switch {
			case strings.ContainsAny(part[:1], "`\""):
				all.WriteString(part[1 : len(part)-1])
			default:
				all.WriteString(values[part])
			}
		}
		return all.String()
	}
	if archive := regexp.MustCompile(`(?s)const archive = (.*?)\n\treturn`).FindStringSubmatch(text); archive != nil {
		values["archive"] = join(archive[1])
	}
	entries := regexp.MustCompile("(?s)\"(\\w+)\": \\{Version: [^\n]*?Needs: \\[\\]string\\{([^}]*)\\}[^\n]*?Command: line\\((.*?)\\)\\},\n").FindAllStringSubmatch(text, -1)
	if len(entries) != len(page.Installs) {
		t.Fatalf("%d commands were found in the server, the page has %d", len(entries), len(page.Installs))
	}
	for _, entry := range entries {
		var steps []string
		for _, step := range splitGoArguments(entry[3]) {
			steps = append(steps, join(step))
		}
		want := `sh -c 'umask 022; d="$HOME/.local/share/aurago"; ` + strings.Join(steps, " && ") + `'`
		got := page.Installs[entry[1]]
		if got.Command != want {
			t.Errorf("%s\nin the page:   %s\nin the server: %s", entry[1], got.Command, want)
		}
		needs := regexp.MustCompile(`\w+`).FindAllString(entry[2], -1)
		if !slices.Equal(got.Needs, needs) {
			t.Errorf("%s needs %v in the page, %v in the server", entry[1], got.Needs, needs)
		}
	}
}

// splitGoArguments splits the arguments of a call at the commas outside of its strings.
func splitGoArguments(text string) []string {
	var found []string
	begin, quote := 0, rune(0)
	for at, sign := range text {
		switch {
		case quote != 0:
			if sign == quote {
				quote = 0
			}
		case sign == '`' || sign == '"':
			quote = sign
		case sign == ',':
			found = append(found, text[begin:at])
			begin = at + 1
		}
	}
	return append(found, text[begin:])
}
