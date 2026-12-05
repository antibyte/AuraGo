package audit

import (
	"slices"
	"strings"
	"testing"
)

// The wasbas tool reads (check, run and docs; path reads below WasBas/), writes (save) and changes the desktop (open).
// It has no switch of its own: inline code is always on, so the matrix entry names the desktop gates of path reads,
// save and open, the read-only gate of save and the operations an A2A peer may use.
func TestToolPermissionMatrixDescribesWasBas(t *testing.T) {
	t.Parallel()

	found := false
	for _, entry := range ToolPermissionMatrix() {
		if entry.Name != "wasbas" {
			continue
		}
		found = true
		if !slices.Equal(entry.Capabilities, []Capability{CapabilityRead, CapabilityWrite, CapabilityChange}) {
			t.Fatalf("wasbas capabilities = %v, want read, write and change", entry.Capabilities)
		}
		for _, want := range []string{"always on", "virtual_desktop.enabled", "virtual_desktop.allow_agent_control", "tools.virtual_desktop.enabled", "A2A", "check, run and docs only"} {
			if !strings.Contains(entry.ConfigGate, want) {
				t.Fatalf("wasbas gate %q lacks %q", entry.ConfigGate, want)
			}
		}
		if entry.ReadOnlyGate != "virtual_desktop.readonly" {
			t.Fatalf("wasbas read-only gate = %q", entry.ReadOnlyGate)
		}
	}
	if !found {
		t.Fatal("wasbas is missing from ToolPermissionMatrix")
	}
}
