package server

import (
	"regexp"
	"strings"
	"testing"
)

// codeStudioDockerfileInstructions joins continued lines, as Docker does before it runs them.
func codeStudioDockerfileInstructions(dockerfile string) []string {
	var out []string
	now := ""
	for line := range strings.Lines(dockerfile) {
		line = strings.TrimRight(line, " \t\r\n")
		if strings.HasPrefix(strings.TrimSpace(line), "#") {
			continue
		}
		head, continued := strings.CutSuffix(line, `\`)
		now += head
		if !continued {
			if strings.TrimSpace(now) != "" {
				out = append(out, now)
			}
			now = ""
		}
	}
	return out
}

func TestCodeStudioDockerfileChecksWhatItDownloads(t *testing.T) {
	dockerfile := readCodeStudioDockerfile(t)
	downloads, checksums := 0, map[string]bool{}
	checksum := regexp.MustCompile(`^ARG (\w+_SHA256(?:_\w+)?)=([0-9a-f]{64})$`)
	for _, instruction := range codeStudioDockerfileInstructions(dockerfile) {
		if match := checksum.FindStringSubmatch(instruction); match != nil {
			checksums[match[1]] = true
		}
		run, ok := strings.CutPrefix(instruction, "RUN ")
		if !ok {
			// The Engine API builds with the classic builder, which knows no ADD --checksum.
			if strings.HasPrefix(instruction, "ADD ") {
				t.Errorf("a download without a check: %s", instruction)
			}
			continue
		}
		if strings.HasPrefix(run, "--") || strings.Contains(run, "<<") {
			t.Errorf("only BuildKit understands %.60s", run)
		}
		if strings.Contains(run, "curl -") {
			downloads++
			check, unpack := strings.Index(run, "| sha256sum -c -;"), strings.Index(run, "tar -C")
			if !strings.HasPrefix(run, "set -eux;") || check < 0 || unpack < check || !strings.Contains(run, "rm ") {
				t.Errorf("a download must be checked before it is unpacked, and removed in the same layer: %s", run)
			}
		}
		if strings.Contains(run, "go install") && (!strings.Contains(run, "GOTOOLCHAIN=local") || !strings.Contains(run, "rm -rf /tmp/")) {
			t.Errorf("go install must use the Go of the image and remove its caches: %s", run)
		}
		if strings.Contains(run, "pip install") {
			for _, option := range []string{"--require-hashes", "--only-binary :all:", "--no-deps", "--no-cache-dir", "--target /opt/aurago-debug/debugpy", "--hash=sha256:${DEBUGPY_SHA256}"} {
				if !strings.Contains(run, option) {
					t.Errorf("pip install lacks %s", option)
				}
			}
		}
	}
	if downloads != 3 {
		t.Errorf("%d downloads with curl, want Go twice and js-debug", downloads)
	}
	for _, name := range []string{"GO_SHA256_AMD64", "GO_SHA256_ARM64", "DEBUGPY_SHA256", "JS_DEBUG_SHA256"} {
		if !checksums[name] {
			t.Errorf("%s is not pinned", name)
		}
	}
	if stripped, _ := stripCodeStudioWasBasStage([]byte(dockerfile)); !strings.Contains(string(stripped), "\nARG GO_SHA256_AMD64=") {
		t.Error("a build without the WasBas stage loses the checksums of Go")
	}
}

// The container has no-new-privileges, so a sudo in the image only promises what never works.
func TestCodeStudioDockerfileHasNoSudo(t *testing.T) {
	for _, instruction := range codeStudioDockerfileInstructions(readCodeStudioDockerfile(t)) {
		if regexp.MustCompile(`(^|[ /])sudo(ers)?([ ./]|$)`).MatchString(instruction) {
			t.Errorf("the image offers sudo: %.200s", instruction)
		}
	}
}

func TestCodeStudioDockerfileHasDebuggersAndPytest(t *testing.T) {
	dockerfile := readCodeStudioDockerfile(t)
	for _, want := range []string{
		"ARG DELVE_VERSION=v1.28.0", "ARG DEBUGPY_VERSION=1.8.23", "ARG JS_DEBUG_VERSION=1.151.0",
		"GOSUMDB=sum.golang.org", `"github.com/go-delve/delve/cmd/dlv@${DELVE_VERSION}"`, "\n        python3-pytest \\",
		// Each layer proves that its tool starts, and the last one that every adapter answers.
		"python3 -m pytest --version", "dlv version | grep -Fx", "python3 -m debugpy --version", "dapDebugServer.js --help",
		`await check("dlv"`, `await check("debugpy"`, `await check("js-debug"`,
	} {
		if !strings.Contains(strings.ReplaceAll(dockerfile, "\r\n", "\n"), want) {
			t.Errorf("the Dockerfile lacks %q", want)
		}
	}
	for _, path := range regexp.MustCompile(`/opt/aurago-debug/[\w./-]+`).FindAllString(codeStudioDebugAdapterPaths, -1) {
		if !strings.Contains(dockerfile, path) {
			t.Errorf("AuraGo looks for %s, which the image does not have", path)
		}
	}
	user, check, entry := strings.Index(dockerfile, "\nUSER developer"), strings.Index(dockerfile, "await check("), strings.Index(dockerfile, `ENTRYPOINT ["/usr/bin/tini", "--"]`)
	if user < 0 || check < user || entry < check {
		t.Error("the adapters must be checked as the user of the container, whose first process is tini")
	}
	if strings.Contains(dockerfile, "check-go-version") {
		t.Error("Delve must support the Go of the image")
	}
}
