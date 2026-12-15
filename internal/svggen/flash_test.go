package svggen

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLocalAMDDeviceRequiresOneMatchingPCIAdapter(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "renderD128", "device")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	for name, value := range map[string]string{
		"vendor": "0x1002", "uevent": "DRIVER=amdgpu\nPCI_SLOT_NAME=0000:05:00.0\n",
		"mem_info_vram_total": "8589934592", "mem_info_vram_used": "3221225472", "mem_info_gtt_total": "12264030208",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(value), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	got, ok := localAMDDevice(root, "0000:05:00.0", "Radeon")
	if !ok || !got.SingleAdapter() || !got.MatchesAdapter("Radeon") || got.TotalMiB != 8192 || got.FreeMiB != 5120 {
		t.Fatalf("unexpected AMD budget %+v", got)
	}
	if _, ok := localAMDDevice(root, "0000:06:00.0", "Radeon"); ok {
		t.Fatal("foreign PCI device matched")
	}
	if err := os.Mkdir(filepath.Join(root, "renderD129"), 0o700); err != nil {
		t.Fatal(err)
	}
	if _, ok := localAMDDevice(root, "0000:05:00.0", "Radeon"); ok {
		t.Fatal("ambiguous device matched")
	}
}
