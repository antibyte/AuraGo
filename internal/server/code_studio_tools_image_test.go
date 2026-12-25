package server

import (
	"log/slog"
	"os"
	"os/exec"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/dockerutil"
	"aurago/internal/tools"
)

// TestCodeStudioToolsRealImage checks the tools in a container of a real Code Studio image,
// without a network. It is opt-in: AURAGO_STUDIO_IMAGE names the image,
// AURAGO_STUDIO_DOCKER_HOST overrides the Docker endpoint. The docker CLI creates and
// removes the container.
func TestCodeStudioToolsRealImage(t *testing.T) {
	image := strings.TrimSpace(os.Getenv("AURAGO_STUDIO_IMAGE"))
	if image == "" {
		t.Skip("set AURAGO_STUDIO_IMAGE to the tag of a Code Studio image to check its tools")
	}
	tools.ConfigureRuntimePermissions(tools.RuntimePermissions{DockerEnabled: true})
	t.Cleanup(tools.ClearRuntimePermissionsForTest)
	nonce, err := newContainerTerminalNonce()
	if err != nil {
		t.Fatal(err)
	}
	name := "aurago-tools-it-" + nonce[:12]
	// The same isolation as the managed Code Studio container.
	codeStudioLSPDockerCLI(t, nil, "run", "-d", "--name", name, "--network", "none", "--user", "developer",
		"--security-opt", "no-new-privileges:true", "--cap-drop", "ALL", "--cap-add", "CHOWN", "--cap-add", "FOWNER",
		"--memory", "4096m", "--pids-limit", "1024",
		"-e", "HOME=/home/developer", "-e", "USER=developer", "-e", "GOPATH=/home/developer/go", image, "sleep", "infinity")
	t.Cleanup(func() { _ = exec.Command("docker", "rm", "-f", name).Run() })
	state := func() string {
		return codeStudioLSPDockerCLI(t, nil, "exec", name, "sh", "-c",
			`find /home/developer /workspace | sort; for d in /proc/[0-9]*; do cat "$d/comm" 2>/dev/null; done | grep -v -e '^sh$' -e '^cat$' -e '^grep$' | sort`)
	}
	before := state()
	notInImage := []string{"bun", "cargo", "docker", "poetry", "uv"}
	h := codeStudioHandlers{server: &Server{Logger: slog.Default()}, docker: codeStudioDockerAdapter{
		cfg: tools.DockerConfig{Host: dockerutil.NormalizeHost(os.Getenv("AURAGO_STUDIO_DOCKER_HOST"))}, logger: slog.Default()}}
	for range 2 {
		began := time.Now()
		report, err := checkCodeStudioTools(t.Context(), &codeStudioLocalBackend{h: h, containerID: name})
		if err != nil {
			t.Fatal(err)
		}
		have := report.tools
		t.Logf("%v: %v", time.Since(began).Round(time.Millisecond), have)
		for _, check := range codeStudioToolChecks {
			if want := !slices.Contains(notInImage, check.name); have[check.name] != want {
				t.Errorf("%s = %v, want %v", check.name, have[check.name], want)
			}
		}
	}
	if after := state(); after != before {
		t.Errorf("the checks left files or processes behind:\n%s\nbefore:\n%s", after, before)
	}
}
