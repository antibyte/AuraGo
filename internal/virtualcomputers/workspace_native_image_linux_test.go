package virtualcomputers

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestNativeDesktopImageSmokeIsolatesInstallerInput(t *testing.T) {
	bash, err := exec.LookPath("bash")
	if err != nil {
		t.Skip("bash is required to exercise the image verifier")
	}
	script, err := workspaceAssets.ReadFile("guest_workspace_agent/verify-native-image.sh")
	if err != nil {
		t.Fatal(err)
	}
	image := filepath.Join(t.TempDir(), "image.ext4")
	if err := os.WriteFile(image, []byte("mock image"), 0600); err != nil {
		t.Fatal(err)
	}
	const firecracker = `mode=$2
timeout() {
  if IFS= read -r line; then
    echo 'guest console received installer input' >&2
    return 2
  fi
  if [ "$mode" != missing ]; then
    printf 'AURAGO_NATIVE_DESKTOP_OK\r\n'
    awk 'BEGIN { for (i = 0; i < 12000; i++) print "guest shutdown output" }'
  fi
  if [ "$mode" = running ]; then
    trap 'exit 143' TERM
    for ((attempt = 0; attempt < 60; attempt++)); do sleep 0.1; done
    return 124
  fi
  return 1
}
`
	for _, mode := range []string{"reaped", "running", "missing"} {
		t.Run(mode, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			cmd := exec.CommandContext(ctx, bash, "-c", firecracker+string(script), "verify-native-image", image, mode)
			cmd.Stdin = strings.NewReader("unread installer commands\n")
			out, err := cmd.CombinedOutput()
			if mode == "missing" && err != nil && strings.Contains(string(out), "Firecracker exit 1") {
				return
			}
			if mode == "missing" || err != nil {
				t.Fatalf("unexpected image verification result: %v\n%s", err, out)
			}
		})
	}
}
