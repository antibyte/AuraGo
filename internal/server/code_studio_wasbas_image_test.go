package server

import (
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"
)

func readCodeStudioDockerfile(t *testing.T) string {
	t.Helper()
	content, err := os.ReadFile(filepath.Join("..", "..", "deploy", "docker", "Dockerfile.code-studio"))
	if err != nil {
		t.Fatalf("read code studio Dockerfile: %v", err)
	}
	return string(content)
}

// codeStudioWasBasStageLines returns the Dockerfile lines between the WasBas
// marker comments.
func codeStudioWasBasStageLines(dockerfile string) []string {
	var out []string
	inside := false
	for _, line := range strings.Split(dockerfile, "\n") {
		switch strings.TrimSpace(line) {
		case codeStudioWasBasStageStart:
			inside = true
		case codeStudioWasBasStageEnd:
			inside = false
		default:
			if inside {
				out = append(out, line)
			}
		}
	}
	return out
}

func TestCodeStudioWasBasImageStage(t *testing.T) {
	lines := codeStudioWasBasStageLines(readCodeStudioDockerfile(t))
	text := strings.Join(lines, "\n")
	for _, want := range []string{
		"FROM node:22-bookworm-slim AS wasbas-tools",
		"COPY go.mod go.sum ./",
		`go build -trimpath -ldflags="-s -w" -o /out/wasbas-dev ./cmd/wasbas-dev`,
		`go build -trimpath -ldflags="-s -w" -o /out/wasbas-lsp ./cmd/wasbas-lsp`,
		"COPY --from=wasbas-tools /out/wasbas-dev /out/wasbas-lsp /usr/local/bin/",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("the WasBas stage lacks %q", want)
		}
	}
	var copied []string
	for _, line := range lines {
		fields := strings.Fields(line)
		if len(fields) != 3 || fields[0] != "COPY" || strings.HasPrefix(fields[1], "--") {
			continue
		}
		copied = append(copied, strings.TrimSuffix(fields[1], "/"))
	}
	sort.Strings(copied)
	want := append([]string(nil), codeStudioWasBasSourceDirs...)
	sort.Strings(want)
	if strings.Join(copied, " ") != strings.Join(want, " ") {
		t.Errorf("the stage copies %v, want %v", copied, want)
	}
}

// TestCodeStudioWasBasImageStageMatchesPackageClosure keeps the directories of
// the WasBas stage equal to the packages the two commands import: a package
// the tools gain without a COPY line would break the image build, and a COPY
// line no package needs only bloats the layer.
func TestCodeStudioWasBasImageStageMatchesPackageClosure(t *testing.T) {
	if _, err := exec.LookPath("go"); err != nil {
		t.Skipf("go is not on PATH: %v", err)
	}
	root, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatalf("repository root: %v", err)
	}
	list := exec.Command("go", "list", "-deps", "-f", `{{if .Module}}{{if eq .Module.Path "aurago"}}{{.Dir}}{{end}}{{end}}`, "./cmd/wasbas-dev", "./cmd/wasbas-lsp")
	list.Dir = root
	out, err := list.CombinedOutput()
	if err != nil {
		t.Skipf("go list cannot resolve the package closure here: %v\n%s", err, out)
	}
	dirs := map[string]bool{}
	for _, line := range strings.Split(strings.TrimSpace(string(out)), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		rel, err := filepath.Rel(root, line)
		if err != nil {
			t.Fatalf("relative path of %s: %v", line, err)
		}
		dirs[filepath.ToSlash(rel)] = true
	}
	var closure []string
	for dir := range dirs {
		closure = append(closure, dir)
	}
	sort.Strings(closure)
	want := append([]string(nil), codeStudioWasBasSourceDirs...)
	sort.Strings(want)
	// A COPY line covers every package at or below its directory: the stage
	// copies roots such as internal/wasbas, which is no package itself.
	covers := func(src, dir string) bool {
		return dir == src || strings.HasPrefix(dir, src+"/")
	}
	for _, dir := range closure {
		covered := false
		for _, src := range want {
			if covers(src, dir) {
				covered = true
				break
			}
		}
		if !covered {
			t.Errorf("the stage copies no directory that holds %s", dir)
		}
	}
	for _, src := range want {
		needed := false
		for _, dir := range closure {
			if covers(src, dir) {
				needed = true
				break
			}
		}
		if !needed {
			t.Errorf("the stage copies %s, which no package of the closure needs", src)
		}
		for _, other := range want {
			if src != other && covers(other, src) {
				t.Errorf("the stage copies %s, which %s already covers", src, other)
			}
		}
	}
}

func TestCodeStudioWasBasBuildContext(t *testing.T) {
	root, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatalf("repository root: %v", err)
	}
	files, ok := codeStudioWasBasBuildContext(root)
	if !ok {
		t.Fatal("the repository has sources, so the context must be complete")
	}
	for _, want := range []string{
		"go.mod",
		"go.sum",
		"cmd/wasbas-dev/main.go",
		"cmd/wasbas-lsp/main.go",
		"internal/wasbas/lsp/server.go",
		"internal/wasbas/prelude/ai.bas",
		"internal/llm/catalog/ohmypi_metadata.json",
	} {
		if _, ok := files[want]; !ok {
			t.Errorf("the build context lacks %s", want)
		}
	}
	for name := range files {
		if strings.HasSuffix(name, "_test.go") || strings.Contains(name, "/testdata/") || strings.HasPrefix(name, "testdata/") {
			t.Errorf("the build context carries %s", name)
		}
	}
	if _, ok := codeStudioWasBasBuildContext(t.TempDir()); ok {
		t.Error("an installation without sources must report no context")
	}
}

func TestStripCodeStudioWasBasStage(t *testing.T) {
	stripped, ok := stripCodeStudioWasBasStage([]byte(readCodeStudioDockerfile(t)))
	if !ok {
		t.Fatal("the Dockerfile markers do not pair up")
	}
	text := string(stripped)
	if strings.Contains(text, "wasbas-tools") {
		t.Errorf("the stripped Dockerfile still names the stage:\n%s", text)
	}
	for _, want := range []string{"ARG GO_VERSION=1.27.5", "FROM node:22-bookworm-slim", "ENV PATH=/usr/local/go/bin:$PATH", `ENTRYPOINT ["/usr/bin/tini", "--"]`} {
		if !strings.Contains(text, want) {
			t.Errorf("the stripped Dockerfile lacks %q", want)
		}
	}
	if got := strings.Count(text, "\nFROM "); got != 1 {
		t.Errorf("the stripped Dockerfile has %d stages, want one", got)
	}

	plain := []byte("FROM node:22-bookworm-slim\n")
	if got, ok := stripCodeStudioWasBasStage(plain); !ok || string(got) != string(plain) {
		t.Errorf("strip without markers = %q, %v; want the input", got, ok)
	}
	if _, ok := stripCodeStudioWasBasStage([]byte(codeStudioWasBasStageStart + "\nFROM x\n")); ok {
		t.Error("an open marker must be refused")
	}
	if _, ok := stripCodeStudioWasBasStage([]byte("FROM x\n" + codeStudioWasBasStageEnd + "\n")); ok {
		t.Error("a stray end marker must be refused")
	}
}

func TestCodeStudioLSPServerForWasBas(t *testing.T) {
	lsp, ok := codeStudioLSPServerFor("wasbas")
	if !ok || lsp.Lang != "wasbas" || lsp.Binary != "wasbas-lsp" || len(lsp.Command) != 1 || lsp.Command[0] != "wasbas-lsp" {
		t.Fatalf("wasbas language server = %+v, %v", lsp, ok)
	}
	if _, ok := codeStudioLSPServerFor("basic"); ok {
		t.Error("an unknown language must not resolve to a language server")
	}
}

func TestCodeStudioCapabilitiesReportWasBasServer(t *testing.T) {
	caps := parseCodeStudioCapabilities("has=wasbas-lsp\n", time.Unix(1, 0))
	if !caps.LSP.WasBas || caps.LSP.Go || caps.LSP.CPP {
		t.Fatalf("capabilities = %+v", caps)
	}
	if !strings.Contains(codeStudioCapabilitiesScript, "wasbas-lsp") {
		t.Fatal("the SSH capability probe must look for wasbas-lsp")
	}
}
