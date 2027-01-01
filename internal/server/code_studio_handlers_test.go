package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/dockerutil"
)

func TestSanitizeCodeStudioPathRejectsTraversalAndEscapesWorkspace(t *testing.T) {
	tests := []struct {
		name    string
		raw     string
		want    string
		wantErr bool
	}{
		{name: "empty is workspace root", raw: "", want: "/workspace"},
		{name: "valid nested path", raw: "/workspace/src/main.go", want: "/workspace/src/main.go"},
		{name: "backslashes normalize", raw: `\workspace\src\main.go`, want: "/workspace/src/main.go"},
		{name: "reject traversal", raw: "/workspace/../etc/passwd", wantErr: true},
		{name: "reject outside workspace", raw: "/etc/passwd", wantErr: true},
		{name: "reject null byte", raw: "/workspace/main.go\x00", wantErr: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := sanitizeCodeStudioPath(tt.raw)
			if tt.wantErr {
				if err == nil {
					t.Fatalf("sanitizeCodeStudioPath(%q) returned nil error", tt.raw)
				}
				return
			}
			if err != nil {
				t.Fatalf("sanitizeCodeStudioPath(%q): %v", tt.raw, err)
			}
			if got != tt.want {
				t.Fatalf("sanitizeCodeStudioPath(%q) = %q, want %q", tt.raw, got, tt.want)
			}
		})
	}
}

func TestParseCodeStudioFindOutputSortsFoldersFirst(t *testing.T) {
	output := strings.Join([]string{
		"f|12|1710000001.0000000000|/workspace/main.go",
		"d|4096|1710000000.0000000000|/workspace/src",
		"f|8|1710000002.0000000000|/workspace/README.md",
	}, "\x00") + "\x00"

	entries, err := parseCodeStudioFindOutput(output)
	if err != nil {
		t.Fatalf("parseCodeStudioFindOutput: %v", err)
	}
	if len(entries) != 3 {
		t.Fatalf("len(entries) = %d, want 3", len(entries))
	}
	if entries[0].Name != "src" || entries[0].Type != "directory" {
		t.Fatalf("first entry = %#v, want src directory", entries[0])
	}
	if entries[1].Name != "main.go" || entries[2].Name != "README.md" {
		t.Fatalf("file order = %q, %q", entries[1].Name, entries[2].Name)
	}
	if entries[1].Modified.IsZero() {
		t.Fatal("modified timestamp was not parsed")
	}
}

func TestNormalizeCodeStudioExecTimeoutCapsAt300Seconds(t *testing.T) {
	if got := normalizeCodeStudioExecTimeout(999); got != 300*time.Second {
		t.Fatalf("timeout = %s, want 300s", got)
	}
	if got := normalizeCodeStudioExecTimeout(0); got != 30*time.Second {
		t.Fatalf("default timeout = %s, want 30s", got)
	}
}

func TestDemuxDockerAttachStream(t *testing.T) {
	var raw bytes.Buffer
	writeAttachFrame(t, &raw, 1, []byte("hello\n"))
	writeAttachFrame(t, &raw, 2, []byte("err\n"))

	frames, err := demuxDockerAttachStream(&raw)
	if err != nil {
		t.Fatalf("demuxDockerAttachStream: %v", err)
	}
	if len(frames) != 2 {
		t.Fatalf("len(frames) = %d, want 2", len(frames))
	}
	if frames[0].Stream != 1 || string(frames[0].Payload) != "hello\n" {
		t.Fatalf("stdout frame = %#v", frames[0])
	}
	if frames[1].Stream != 2 || string(frames[1].Payload) != "err\n" {
		t.Fatalf("stderr frame = %#v", frames[1])
	}
}

func TestParseCodeStudioGrepOutput(t *testing.T) {
	output := "/workspace/main.go\x0012:func main() {\n/workspace/pkg/app.go\x008:func Run() error {\n"

	results, truncated, err := parseCodeStudioGrepRecords(output, codeStudioSearchResultLimit)
	if err != nil {
		t.Fatalf("parseCodeStudioGrepRecords: %v", err)
	}
	if truncated {
		t.Fatal("two results should not be truncated")
	}
	if len(results) != 2 {
		t.Fatalf("len(results) = %d, want 2", len(results))
	}
	if results[0].Path != "/workspace/main.go" || results[0].Line != 12 || results[0].Preview != "func main() {" {
		t.Fatalf("first result = %#v", results[0])
	}
	if results[1].Path != "/workspace/pkg/app.go" || results[1].Line != 8 || results[1].Preview != "func Run() error {" {
		t.Fatalf("second result = %#v", results[1])
	}
}

func TestParseCodeStudioGrepOutputCapsResults(t *testing.T) {
	line := "/workspace/main.go\x001:hit\n"
	results, truncated, err := parseCodeStudioGrepRecords(strings.Repeat(line, codeStudioSearchResultLimit), codeStudioSearchResultLimit)
	if err != nil || truncated || len(results) != codeStudioSearchResultLimit {
		t.Fatalf("exact cap: n=%d truncated=%v err=%v", len(results), truncated, err)
	}
	results, truncated, err = parseCodeStudioGrepRecords(strings.Repeat(line, codeStudioSearchResultLimit)+line, codeStudioSearchResultLimit)
	if err != nil || !truncated || len(results) != codeStudioSearchResultLimit {
		t.Fatalf("over cap: n=%d truncated=%v err=%v", len(results), truncated, err)
	}
	if _, _, err = parseCodeStudioGrepRecords("not valid\n"+strings.Repeat(line, codeStudioSearchResultLimit), codeStudioSearchResultLimit); err == nil {
		t.Fatal("an invalid line before the cap should fail the search")
	}
	results, truncated, err = parseCodeStudioGrepRecords("", codeStudioSearchResultLimit)
	if err != nil || truncated || len(results) != 0 {
		t.Fatalf("empty: n=%d truncated=%v err=%v", len(results), truncated, err)
	}
}

func TestCodeStudioStatusOmitsHostPathAndReportsInspectedNetwork(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	if err := s.DesktopService.Init(t.Context()); err != nil {
		t.Fatal(err)
	}
	h := codeStudioHandlers{server: s}
	rec := httptest.NewRecorder()
	h.handleStatus(rec, httptest.NewRequest(http.MethodGet, "/api/code-studio/status", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		CodeStudio map[string]any `json:"code_studio"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if _, ok := body.CodeStudio["workspace_host_path"]; ok {
		t.Fatalf("status JSON exposes the host path: %s", rec.Body.String())
	}
	if body.CodeStudio["network"] != "none" || body.CodeStudio["running"] != true {
		t.Fatalf("code studio status = %#v", body.CodeStudio)
	}
}

func TestCodeStudioSearchCapsResults(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	output := strings.Repeat("/workspace/main.go\x001:hit\n", codeStudioSearchResultLimit+1)
	docker := &recordingCodeStudioDockerAPI{results: []codeStudioExecResult{{ExitCode: 0, Output: output}}}
	h := codeStudioHandlers{server: s, docker: docker}
	rec := httptest.NewRecorder()
	h.handleSearch(rec, httptest.NewRequest(http.MethodGet, "/api/code-studio/search?q=hit", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Results   []codeStudioSearchResult `json:"results"`
		Truncated bool                     `json:"truncated"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if !body.Truncated || len(body.Results) != codeStudioSearchResultLimit {
		t.Fatalf("truncated=%v results=%d", body.Truncated, len(body.Results))
	}
}

func TestCodeStudioSearchUnreadableChildren(t *testing.T) {
	for _, tc := range []struct {
		name, query, output string
		exit                int
		partial             bool
	}{
		{"readable matches", "&allow_partial=true", "/workspace/main.go\x001:hit\n", 3, true},
		{"no readable match", "&allow_partial=true", "", 3, true},
		{"oversized and readable matches", "&allow_partial=true", "/workspace/main.go\x001:hit\n", 4, true},
		{"oversized only", "&allow_partial=true", "", 4, true},
		{"oversized and unreadable", "&allow_partial=true", "/workspace/main.go\x001:hit\n", 5, true},
		{"strict caller rejects oversized results", "", "/workspace/main.go\x001:hit\n", 4, false},
		{"caller expects complete results", "", "/workspace/main.go\x001:hit\n", 3, false},
		{"requested path denied", "&allow_partial=true", "Permission denied", 2, false},
		{"bad output", "&allow_partial=true", "not a record", 3, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			docker := &recordingCodeStudioDockerAPI{results: []codeStudioExecResult{{ExitCode: tc.exit, Output: tc.output}}}
			h := codeStudioHandlers{server: testCodeStudioServerWithFakeCodeContainer(t, 1), docker: docker}
			rec := httptest.NewRecorder()
			h.handleSearch(rec, httptest.NewRequest(http.MethodGet, "/api/code-studio/search?q=hit"+tc.query, nil))
			if !tc.partial {
				if rec.Code == http.StatusOK || strings.Contains(rec.Body.String(), "main.go") {
					t.Fatalf("unexpected success or exposed partial output: %d %s", rec.Code, rec.Body.String())
				}
				return
			}
			var body struct {
				Results    []codeStudioSearchResult
				Unreadable bool
				Truncated  bool
				Oversized  bool
			}
			if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &body) != nil || body.Unreadable != (tc.exit == 3 || tc.exit == 5) || body.Oversized != (tc.exit == 4 || tc.exit == 5) || body.Truncated != body.Oversized || (len(body.Results) == 1) != (tc.output != "") {
				t.Fatalf("partial search: %d %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestBuildCodeStudioSearchCommandEscapesUserInput(t *testing.T) {
	cmd, err := buildCodeStudioSearchCommand(codeStudioSearchOptions{
		Query:         "func main",
		Path:          "/workspace/src",
		CaseSensitive: false,
		WholeWord:     true,
		Include:       "*.go",
		Exclude:       "vendor/",
	})
	if err != nil {
		t.Fatalf("buildCodeStudioSearchCommand: %v", err)
	}
	var options struct {
		Args             []string
		Include, Exclude string
		Limit            int
	}
	if err := json.Unmarshal([]byte(cmd[len(cmd)-1]), &options); err != nil {
		t.Fatal(err)
	}
	joined := strings.Join(options.Args, " ")
	for _, want := range []string{"grep", "-n", "-I", "-i", "-w", "-e func main --"} {
		if !strings.Contains(joined, want) {
			t.Fatalf("grep arguments missing %q: %s", want, joined)
		}
	}
	if strings.Contains(joined, "-R") || options.Include != "*.go" || options.Exclude != "vendor" || options.Limit != 201 || cmd[5] != "/workspace/src" {
		t.Fatalf("unexpected rooted search options: %+v", options)
	}
}

func TestCodeStudioTerminalSessionRunsCommandsAndTracksDirectory(t *testing.T) {
	session := newCodeStudioTerminalSession("/workspace")
	line, output, complete, err := session.consume("pwd\r")
	if err != nil || !complete || line != "pwd" || output != "pwd\r\n" {
		t.Fatalf("consume pwd = %q, %q, %v, %v", line, output, complete, err)
	}
}

func TestCodeStudioDockerfileDoesNotSelfUpdateNPM(t *testing.T) {
	content, err := os.ReadFile(filepath.Join("..", "..", "deploy", "docker", "Dockerfile.code-studio"))
	if err != nil {
		t.Fatalf("read code studio Dockerfile: %v", err)
	}
	dockerfile := string(content)
	if strings.Contains(dockerfile, "npm@latest") {
		t.Fatal("Dockerfile must not self-update npm during image build")
	}
	if strings.Contains(dockerfile, "corepack enable") && strings.Contains(dockerfile, "npm install -g pnpm yarn") {
		t.Fatal("Dockerfile must not enable Corepack and then globally install pnpm/yarn; the generated shims conflict during buildx")
	}
	for _, tool := range []string{"pnpm", "yarn", "typescript", "tsx"} {
		if !strings.Contains(dockerfile, tool) {
			t.Fatalf("Dockerfile should still install %s", tool)
		}
	}
}

func TestCodeStudioDockerfileIncludesRunButtonRuntimes(t *testing.T) {
	content, err := os.ReadFile(filepath.Join("..", "..", "deploy", "docker", "Dockerfile.code-studio"))
	if err != nil {
		t.Fatalf("read code studio Dockerfile: %v", err)
	}
	dockerfile := string(content)
	for _, tool := range []string{"python3", "python3-venv", "python3-pip", "ln -s python3 /usr/bin/python", "ARG GO_VERSION=1.27.5", "https://go.dev/dl/go${GO_VERSION}.linux-${go_arch}.tar.gz", "ENV PATH=/usr/local/go/bin:$PATH"} {
		if !strings.Contains(dockerfile, tool) {
			t.Fatalf("Dockerfile must install %s so Code Studio run buttons work", tool)
		}
	}
	if strings.Contains(dockerfile, "\n        golang-go \\") {
		t.Fatal("Dockerfile must not use Bookworm's outdated golang-go package")
	}
}

func TestCodeStudioDockerfileHandlesExistingUID1000User(t *testing.T) {
	content, err := os.ReadFile(filepath.Join("..", "..", "deploy", "docker", "Dockerfile.code-studio"))
	if err != nil {
		t.Fatalf("read code studio Dockerfile: %v", err)
	}
	dockerfile := string(content)
	if strings.Contains(dockerfile, "RUN useradd -m -u 1000 -s /bin/bash developer") {
		t.Fatal("Dockerfile must not assume UID 1000 is unused")
	}
	for _, want := range []string{"getent passwd 1000", "usermod -l developer", "id -gn developer"} {
		if !strings.Contains(dockerfile, want) {
			t.Fatalf("Dockerfile should handle existing UID 1000 user with %q", want)
		}
	}
}

func TestDockerImageIncludesCodeStudioDockerfile(t *testing.T) {
	rootDockerfile, err := os.ReadFile(filepath.Join("..", "..", "Dockerfile"))
	if err != nil {
		t.Fatalf("read root Dockerfile: %v", err)
	}
	if !strings.Contains(string(rootDockerfile), "COPY deploy/docker") {
		t.Fatal("root Dockerfile must copy deploy/docker into the runtime image")
	}

	dockerignore, err := os.ReadFile(filepath.Join("..", "..", ".dockerignore"))
	if err != nil {
		t.Fatalf("read .dockerignore: %v", err)
	}
	ignoreText := string(dockerignore)
	for _, want := range []string{"!deploy/", "!deploy/docker/", "!deploy/docker/**"} {
		if !strings.Contains(ignoreText, want) {
			t.Fatalf(".dockerignore must keep %s in the Docker build context", want)
		}
	}
}

func TestReleaseScriptsPreserveCodeStudioDockerfile(t *testing.T) {
	root := filepath.Join("..", "..")

	makeDeploy, err := os.ReadFile(filepath.Join(root, "scripts/make_deploy.sh"))
	if err != nil {
		t.Fatalf("read scripts/make_deploy.sh: %v", err)
	}
	makeDeployText := string(makeDeploy)
	if strings.Contains(makeDeployText, `rm -rf "$DEPLOY_DIR"`) {
		t.Fatal("scripts/make_deploy.sh must not delete the whole deploy directory because deploy/docker is versioned source")
	}
	for _, marker := range []string{
		`for asset in "${CLEANUP_DEPLOY_ASSETS[@]}"; do`,
		`rm -f "$DEPLOY_DIR/$asset"`,
	} {
		if !strings.Contains(makeDeployText, marker) {
			t.Fatalf("scripts/make_deploy.sh must clean generated deploy files without deleting deploy/docker; missing %q", marker)
		}
	}
	if strings.Contains(makeDeployText, "CLEANUP_DEPLOY_ASSETS+=(docker)") {
		t.Fatal("scripts/make_deploy.sh must not add deploy/docker to generated cleanup artifacts")
	}

	makeRelease, err := os.ReadFile(filepath.Join(root, "scripts/make_release.bat"))
	if err != nil {
		t.Fatalf("read scripts/make_release.bat: %v", err)
	}
	makeReleaseText := string(makeRelease)
	if strings.Contains(makeReleaseText, "rmdir /s /q deploy") {
		t.Fatal("scripts/make_release.bat must not delete the whole deploy directory because deploy/docker is versioned source")
	}
	if !strings.Contains(makeReleaseText, "$_.Name -notin @('docker', 'dyndns', 'phonon')") {
		t.Fatal("scripts/make_release.bat must preserve deploy/docker, deploy/dyndns and prepared Phonon inputs while cleaning generated deploy artifacts")
	}
}

func TestCodeStudioTerminalRejectsUnauthenticatedBeforeUpgrade(t *testing.T) {
	s := testCodeStudioServer(t)
	handler := codeStudioHandlers{server: s, docker: fakeCodeStudioDockerAPI{}}
	req := httptest.NewRequest(http.MethodGet, "/api/code-studio/terminal", nil)
	req.Header.Set("Connection", "Upgrade")
	req.Header.Set("Upgrade", "websocket")
	req.Header.Set("Sec-Websocket-Version", "13")
	req.Header.Set("Sec-Websocket-Key", "dGhlIHNhbXBsZSBub25jZQ==")
	rec := httptest.NewRecorder()

	handler.handleTerminal(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusUnauthorized)
	}
	if rec.Header().Get("Upgrade") != "" {
		t.Fatalf("handler upgraded unauthenticated websocket")
	}
}

func TestCodeStudioReadRejectsSymlinkEscape(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	docker := &recordingCodeStudioDockerAPI{
		results: []codeStudioExecResult{{
			ExitCode: 1,
			Output:   "directory is outside the workspace or unavailable\n",
		}},
	}
	handler := codeStudioHandlers{server: s, docker: docker}
	req := httptest.NewRequest(http.MethodGet, "/api/code-studio/file?path=/workspace/escape", nil)
	rec := httptest.NewRecorder()

	handler.handleReadFile(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusBadRequest, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "root:x") {
		t.Fatal("escaped symlink content was returned")
	}
	if len(docker.commands) != 1 || docker.commands[0][4] != "probe" {
		t.Fatalf("commands = %v, want one probe without base64", docker.commands)
	}
}

func TestCodeStudioReadFollowsSymlinkInsideWorkspace(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	docker := &recordingCodeStudioDockerAPI{
		results: []codeStudioExecResult{
			{ExitCode: 0, Output: "5|1710000000\n/workspace/real.txt\x00"},
			{ExitCode: 0, Output: base64.StdEncoding.EncodeToString([]byte("hello"))},
		},
	}
	handler := codeStudioHandlers{server: s, docker: docker}
	req := httptest.NewRequest(http.MethodGet, "/api/code-studio/file?path=/workspace/link", nil)
	rec := httptest.NewRecorder()

	handler.handleReadFile(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusOK, rec.Body.String())
	}
	var body struct {
		Path    string `json:"path"`
		Content string `json:"content"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	if body.Path != "/workspace/real.txt" || body.Content != "hello" {
		t.Fatalf("body = %+v, want physical path and target content", body)
	}
	if got := docker.commands[1]; len(got) != 7 || got[4] != "read" || got[5] != "/workspace/real.txt" {
		t.Fatalf("content command = %q, want the physical path", got)
	}
}

func TestCodeStudioReadRejectsProbePathOutsideWorkspace(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	docker := &recordingCodeStudioDockerAPI{
		results: []codeStudioExecResult{{
			ExitCode: 0,
			Output:   "4|1710000000\n/etc/passwd\x00",
		}},
	}
	handler := codeStudioHandlers{server: s, docker: docker}
	req := httptest.NewRequest(http.MethodGet, "/api/code-studio/file?path=/workspace/escape", nil)
	rec := httptest.NewRecorder()

	handler.handleReadFile(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusBadRequest, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "root:x") || len(docker.commands) != 1 {
		t.Fatalf("outside probe was read: status body=%s commands=%v", rec.Body.String(), docker.commands)
	}
}

func TestCodeStudioTerminalRejectsEmptyOrForeignOrigin(t *testing.T) {
	s := testCodeStudioServer(t)
	handler := codeStudioHandlers{server: s, docker: &recordingCodeStudioDockerAPI{}}
	session := &http.Cookie{Name: sessionCookieName, Value: createSessionValue(s.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour))}
	for _, origin := range []string{"", "http://evil.example"} {
		req := httptest.NewRequest(http.MethodGet, "/api/code-studio/terminal", nil)
		req.Host = "aurago.example"
		req.AddCookie(session)
		req.Header.Set("Connection", "Upgrade")
		req.Header.Set("Upgrade", "websocket")
		req.Header.Set("Sec-Websocket-Version", "13")
		req.Header.Set("Sec-Websocket-Key", "dGhlIHNhbXBsZSBub25jZQ==")
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		rec := httptest.NewRecorder()
		handler.handleTerminal(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("origin %q status = %d, want %d; body=%s", origin, rec.Code, http.StatusForbidden, rec.Body.String())
		}
		if rec.Header().Get("Upgrade") != "" {
			t.Fatalf("origin %q upgraded the websocket", origin)
		}
	}
}

func TestCodeStudioDefaultImageDoesNotRequireDockerAPIBuild(t *testing.T) {
	source, err := os.ReadFile("code_studio_docker_adapter.go")
	if err != nil {
		t.Fatalf("read code studio docker adapter: %v", err)
	}
	text := string(source)
	if !strings.Contains(text, "ghcr.io/antibyte/aurago-code-studio:latest") {
		t.Fatal("Code Studio default image should be pulled from the published registry image")
	}
	if strings.Contains(text, `image == "aurago/code-studio:latest"`) {
		t.Fatal("Code Studio default image must not be the locally built legacy image")
	}
	for _, forbidden := range []string{"exec.Command", "exec.CommandContext", `"docker", "build"`} {
		if strings.Contains(text, forbidden) {
			t.Fatalf("Code Studio default image build must not require local docker CLI: found %s", forbidden)
		}
	}
}

func TestCodeStudioDefaultImageRefreshesCachedLatest(t *testing.T) {
	source, err := os.ReadFile("code_studio_docker_adapter.go")
	if err != nil {
		t.Fatalf("read code studio docker adapter: %v", err)
	}
	text := string(source)
	for _, want := range []string{
		"refreshPublishedCodeStudioImage",
		"published Code Studio image refresh failed; using cached image",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("Code Studio docker adapter must refresh cached latest images, missing %q", want)
		}
	}
}

func TestCodeStudioRuntimeFallbackImageBuildsFromBundledDockerfile(t *testing.T) {
	source, err := os.ReadFile("code_studio_docker_adapter.go")
	if err != nil {
		t.Fatalf("read code studio docker adapter: %v", err)
	}
	text := string(source)
	for _, want := range []string{
		`runtimeFallbackCodeStudioImage = "aurago/code-studio-runtime:latest"`,
		"strings.EqualFold(image, runtimeFallbackCodeStudioImage)",
		"a.buildDefaultImage(ctx, image)",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("Code Studio docker adapter must build local runtime fallback image, missing %q", want)
		}
	}
}

func writeAttachFrame(t *testing.T, buf *bytes.Buffer, stream byte, payload []byte) {
	t.Helper()
	header := make([]byte, 8)
	header[0] = stream
	binary.BigEndian.PutUint32(header[4:8], uint32(len(payload)))
	buf.Write(header)
	buf.Write(payload)
}

// noDockerEngine is an address where no engine is. An empty one is the engine of this
// computer, and a test reaches it without its fake as soon as a changed setting gives the
// server a new desktop service: that one replaces a container of the user.
var noDockerEngine = dockerutil.DefaultHost() + "-of-no-test"

func testCodeStudioServer(t *testing.T) *Server {
	t.Helper()
	cfg := &config.Config{}
	cfg.Auth.Enabled = true
	cfg.Auth.SessionSecret = "test-secret"
	cfg.Auth.PasswordHash = "present"
	cfg.Docker.Enabled, cfg.Docker.Host = true, noDockerEngine
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.CodeStudio.Enabled = true
	cfg.Directories.DataDir = filepath.Join(t.TempDir(), "data") // otherwise ./data next to the tests
	cfg.VirtualDesktop.WorkspaceDir = filepath.Join(t.TempDir(), "desktop")
	cfg.SQLite.VirtualDesktopPath = filepath.Join(t.TempDir(), "desktop.db")
	return &Server{Cfg: cfg, Logger: slog.Default()}
}

func testCodeStudioServerWithFakeCodeContainer(t *testing.T, maxFileSizeMB int) *Server {
	t.Helper()
	return testCodeStudioServerWithDockerHost(t, maxFileSizeMB, noDockerEngine)
}

// testCodeStudioServerWithDockerHost is for tests that do not replace the Docker client of
// the handlers: they talk to host, never to the Docker of this computer.
func testCodeStudioServerWithDockerHost(t *testing.T, maxFileSizeMB int, host string) *Server {
	t.Helper()
	s := testCodeStudioServer(t)
	s.Cfg.Docker.Host = host
	s.Cfg.Auth.Enabled = false
	s.Cfg.VirtualDesktop.MaxFileSizeMB = maxFileSizeMB
	svc, err := desktop.NewService(desktop.ConfigFromAuraConfig(s.Cfg))
	if err != nil {
		t.Fatalf("NewService: %v", err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	normalized := svc.Config()
	s.Cfg.VirtualDesktop.WorkspaceDir = normalized.WorkspaceDir
	s.Cfg.SQLite.VirtualDesktopPath = normalized.DBPath
	s.Cfg.Directories.DataDir = normalized.DataDir
	s.Cfg.Tools.DocumentCreator.OutputDir = normalized.DocumentDir
	s.Cfg.SQLite.MediaRegistryPath = normalized.MediaRegistryPath
	s.Cfg.SQLite.ImageGalleryPath = normalized.ImageGalleryPath
	svc.CodeContainer().SetDockerClient(&fakeServerCodeContainerDocker{
		containers: []desktop.CodeDockerContainer{{ID: "code-1", Names: []string{"/aurago-code-studio"}}},
		inspectByName: map[string]desktop.CodeDockerInspect{
			"code-1": {ID: "code-1", Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"},
		},
	})
	s.DesktopService = svc
	t.Cleanup(s.closeCodeStudioHistory) // before the desktop service and the folders go away
	return s
}

type fakeCodeStudioDockerAPI struct{}

func (fakeCodeStudioDockerAPI) PutArchive(context.Context, string, []byte) error { return nil }

func (fakeCodeStudioDockerAPI) Exec(ctx context.Context, containerID string, cmd []string, timeout time.Duration) (codeStudioExecResult, error) {
	return codeStudioExecResult{}, nil
}

type recordingCodeStudioDockerAPI struct {
	commands [][]string
	results  []codeStudioExecResult
}

func (*recordingCodeStudioDockerAPI) PutArchive(context.Context, string, []byte) error { return nil }

func (f *recordingCodeStudioDockerAPI) Exec(ctx context.Context, containerID string, cmd []string, timeout time.Duration) (codeStudioExecResult, error) {
	if len(cmd) > 5 && cmd[0] == "sh" && cmd[2] == codeStudioGitRootScript {
		cmd = cmd[5:] // the check in front of every Git command, see TestCodeStudioGitStaysInItsOwnFolder
	}
	f.commands = append(f.commands, append([]string(nil), cmd...))
	if len(f.results) == 0 {
		return codeStudioExecResult{}, nil
	}
	result := f.results[0]
	f.results = f.results[1:]
	return result, nil
}

func (f *recordingCodeStudioDockerAPI) ExecWithStdin(ctx context.Context, containerID string, cmd []string, _ []byte, timeout time.Duration) (codeStudioExecResult, error) {
	return f.Exec(ctx, containerID, cmd, timeout)
}

type fakeServerCodeContainerDocker struct {
	containers    []desktop.CodeDockerContainer
	inspectByName map[string]desktop.CodeDockerInspect
}

func (f *fakeServerCodeContainerDocker) ListContainers(ctx context.Context, all bool) ([]desktop.CodeDockerContainer, error) {
	return append([]desktop.CodeDockerContainer(nil), f.containers...), nil
}

func (f *fakeServerCodeContainerDocker) InspectContainer(ctx context.Context, container string) (desktop.CodeDockerInspect, error) {
	return f.inspectByName[container], nil
}

func (f *fakeServerCodeContainerDocker) EnsureImage(context.Context, string) error {
	return nil
}

func (f *fakeServerCodeContainerDocker) CreateContainer(context.Context, desktop.CodeDockerCreateRequest) (string, error) {
	return "code-1", nil
}

func (f *fakeServerCodeContainerDocker) ContainerAction(context.Context, string, string) error {
	return nil
}

func (f *fakeServerCodeContainerDocker) ExecContainer(context.Context, string, []string, string, time.Duration) (desktop.CodeDockerExecResult, error) {
	return desktop.CodeDockerExecResult{}, nil
}
