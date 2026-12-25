package server

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/dockerutil"
	"aurago/internal/tools"
)

// TestCodeStudioFilesRealImage lists, copies and downloads folders and merges a branch in a
// container of a real Code Studio image. It is opt-in: AURAGO_STUDIO_IMAGE names the image,
// AURAGO_STUDIO_DOCKER_HOST overrides the Docker endpoint. The docker CLI creates and removes
// the container.
func TestCodeStudioFilesRealImage(t *testing.T) {
	image := strings.TrimSpace(os.Getenv("AURAGO_STUDIO_IMAGE"))
	if image == "" {
		t.Skip("set AURAGO_STUDIO_IMAGE to the tag of a Code Studio image to work with folders in a real container")
	}
	tools.ConfigureRuntimePermissions(tools.RuntimePermissions{DockerEnabled: true})
	t.Cleanup(tools.ClearRuntimePermissionsForTest)
	nonce, err := newContainerTerminalNonce()
	if err != nil {
		t.Fatal(err)
	}
	name := "aurago-files-it-" + nonce[:12]
	id := strings.TrimSpace(codeStudioLSPDockerCLI(t, nil, "run", "-d", "--init", "--name", name, "--network", "none", "--user", "developer",
		"--security-opt", "no-new-privileges:true", "--cap-drop", "ALL", "--cap-add", "CHOWN", "--cap-add", "FOWNER",
		"--memory", "2048m", "--pids-limit", "512", "-e", "HOME=/home/developer", "-e", "USER=developer", image, "sleep", "infinity"))
	t.Cleanup(func() { _ = exec.Command("docker", "rm", "-f", "-v", name).Run() })
	shell := func(script string) string {
		t.Helper()
		return strings.TrimSpace(codeStudioLSPDockerCLI(t, nil, "exec", name, "bash", "-c", "set -e; cd /workspace; "+script))
	}
	shell(`git init -q -b main; git config user.name T; git config user.email t@example.invalid
		mkdir -p many "odd $(printf '\n') name"; echo x >"odd $(printf '\n') name/ü"; ln -s /etc many/way
		seq 1 20000 | (cd many && xargs -n 500 sh -c 'for i; do echo "$i" >"f$i"; done' sh)
		git add -A; git commit -q -m one; git switch -q -c side; echo side >side.txt; git add -A; git commit -q -m side
		git switch -q main; echo main >main.txt; git add -A; git commit -q -m main`)

	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	s.DesktopService.CodeContainer().SetDockerClient(&fakeServerCodeContainerDocker{
		containers:    []desktop.CodeDockerContainer{{ID: id, Names: []string{"/aurago-code-studio"}}},
		inspectByName: map[string]desktop.CodeDockerInspect{id: {ID: id, Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"}},
	})
	if _, err := s.DesktopService.CodeContainer().EnsureContainer(t.Context()); err != nil {
		t.Fatal(err)
	}
	// The configuration keeps its address without an engine: with another one the routes would
	// make a new desktop service, and that would look for the container of the user.
	docker := codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: dockerutil.NormalizeHost(os.Getenv("AURAGO_STUDIO_DOCKER_HOST"))}, logger: s.Logger}
	h := codeStudioHandlers{server: s, docker: dapTestDocker{docker}}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/code-studio/files/list", h.handleFileList)
	mux.HandleFunc("/api/code-studio/file/copy", h.handleFileCopy)
	mux.HandleFunc("/api/code-studio/download", h.handleDownload)
	mux.HandleFunc("/api/code-studio/git/operation", h.handleGitOperation)
	aurago := httptest.NewServer(mux)
	defer aurago.Close()
	ask := func(ctx context.Context, method, path string, body any) (*http.Response, error) {
		raw, _ := json.Marshal(body)
		req, err := http.NewRequestWithContext(ctx, method, aurago.URL+"/api/code-studio/"+path, bytes.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Origin", aurago.URL)
		return http.DefaultClient.Do(req)
	}
	read := func(method, path string, body any) []byte {
		t.Helper()
		begin := time.Now()
		answer, err := ask(t.Context(), method, path, body)
		if err != nil {
			t.Fatal(err)
		}
		defer answer.Body.Close()
		data, err := io.ReadAll(answer.Body)
		if err != nil || answer.StatusCode != http.StatusOK {
			t.Fatalf("%s %s = %d %v %.500s", method, path, answer.StatusCode, err, data)
		}
		t.Logf("%s %s: %v, %d bytes", method, path, time.Since(begin).Round(time.Millisecond), len(data))
		return data
	}
	gone := func(what, program string) {
		t.Helper()
		for deadline := time.Now().Add(20 * time.Second); ; time.Sleep(200 * time.Millisecond) {
			left := shell("grep -la 'aurago-[" + program[:1] + "]" + program[1:] + "' /proc/[0-9]*/cmdline 2>/dev/null || true")
			if left == "" {
				return
			}
			if time.Now().After(deadline) {
				t.Fatalf("%s leaves programs: %s", what, left)
			}
		}
	}

	lines := strings.Split(strings.TrimSpace(string(read(http.MethodGet, "files/list", nil))), "\n")
	var last codeStudioFileListEnd
	if err := json.Unmarshal([]byte(lines[len(lines)-1]), &last); err != nil || !last.Complete || last.Count != 20003 {
		t.Errorf("list: %v, %+v", err, last)
	}
	read(http.MethodPost, "file/copy", map[string]any{"path": "/workspace/many", "new_path": "/workspace/copy"})
	if diff := shell("diff -r --no-dereference many copy && ls -A | grep -c aurago || true"); diff != "0" {
		t.Errorf("the copy differs: %s", diff)
	}
	data := read(http.MethodGet, "download?path=/workspace/many", nil)
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(archive.File) != 20002 {
		t.Fatalf("archive: %v, %d entries", err, len(archive.File))
	}
	shell("rm -rf copy")

	// The client leaves while tar still reads: a program that never ends would be found.
	shell("mkdir big; for i in $(seq 1 40); do head -c 20000000 /dev/urandom >big/$i; done")
	ctx, leave := context.WithCancel(t.Context())
	answer, err := ask(ctx, http.MethodGet, "download?path=/workspace/big", nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := io.CopyN(io.Discard, answer.Body, 1<<20); err != nil {
		t.Fatal(err)
	}
	leave()
	_ = answer.Body.Close()
	gone("a download that breaks off", "pack")
	ctx, leave = context.WithTimeout(t.Context(), 500*time.Millisecond)
	if answer, err = ask(ctx, http.MethodPost, "file/copy", map[string]any{"path": "/workspace/big", "new_path": "/workspace/copy"}); err == nil {
		_ = answer.Body.Close()
		t.Log("the copy was faster than the client")
		shell("rm -rf copy")
	}
	leave()
	gone("a copy that breaks off", "copy")
	if left := shell("ls -A | grep -e aurago -e copy || true"); left != "" {
		t.Errorf("a copy that breaks off leaves %s", left)
	}

	head := shell("rm -rf big; git rev-parse HEAD")
	var merged studioGitOperation
	if err := json.Unmarshal(read(http.MethodPost, "git/operation", map[string]any{"kind": "merge", "action": "start", "head": head, "ref": "side"}), &merged); err != nil || merged.Result != codeStudioGitDone {
		t.Errorf("merge: %v, %+v", err, merged)
	}
	if got := shell("git status --porcelain; git log -1 --format='%P %s'"); got != fmt.Sprintf("%s %s Merge branch 'side'", head, shell("git rev-parse side")) {
		t.Errorf("after the merge: %s", got)
	}
}
