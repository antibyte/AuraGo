package ui

import (
	"os/exec"
	"path/filepath"
	"testing"
)

func TestDesktopESPSDRProtocolFixtures(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node is required for ESP-SDR fixtures")
	}
	cmd := exec.CommandContext(t.Context(), node, "--test", filepath.Join("..", "scripts", "test-espsdr.mjs"))
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("ESP-SDR protocol fixtures: %v\n%s", err, output)
	}
}
