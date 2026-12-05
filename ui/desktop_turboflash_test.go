package ui

import (
	"os/exec"
	"path/filepath"
	"testing"
)

func TestDesktopTurboFlashProtocolFixtures(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node is required for TurboFlash protocol fixtures")
	}
	cmd := exec.CommandContext(t.Context(), node, "--test", filepath.Join("..", "scripts", "test-turboflash.mjs"))
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("TurboFlash protocol fixtures: %v\n%s", err, output)
	}
}
