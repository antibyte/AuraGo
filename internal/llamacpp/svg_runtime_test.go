package llamacpp

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"aurago/internal/onnxrt"
)

func TestSVGServerInstallsAndReusesPinnedPackage(t *testing.T) {
	if runtime.GOARCH != "amd64" || (runtime.GOOS != "linux" && runtime.GOOS != "windows") {
		t.Skip("the native SVG packages target Linux and Windows on amd64")
	}
	dir := t.TempDir()
	data := []byte("portable llama-server")
	digest := sha256.Sum256(data)
	receipt, err := json.Marshal(preparedReceipt{
		Commit: PreparedCommit, Target: runtime.GOOS + "-" + runtime.GOARCH, Backend: "vulkan",
		Bytes: int64(len(data)), SHA256: hex.EncodeToString(digest[:]),
	})
	if err != nil {
		t.Fatal(err)
	}
	name := "llama-server"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	archive := filepath.Join(dir, "test.zip")
	file, err := os.Create(archive)
	if err != nil {
		t.Fatal(err)
	}
	z := zip.NewWriter(file)
	for filename, content := range map[string][]byte{name: data, "runtime.json": receipt} {
		entry, err := z.Create(filename)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := entry.Write(content); err != nil {
			t.Fatal(err)
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	if err := file.Close(); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(archive)
	if err != nil {
		t.Fatal(err)
	}
	pin := fmt.Sprintf("%d:%x", len(raw), sha256.Sum256(raw))
	oldTag, oldWin, oldLinux := svgRuntimeRelease, svgRuntimeWindowsVulkan, svgRuntimeLinuxVulkan
	t.Cleanup(func() {
		svgRuntimeRelease, svgRuntimeWindowsVulkan, svgRuntimeLinuxVulkan = oldTag, oldWin, oldLinux
	})
	svgRuntimeRelease, svgRuntimeWindowsVulkan, svgRuntimeLinuxVulkan = "v2026.12.05", pin, pin
	spec, ok := installedSVGAsset("vulkan")
	if !ok || spec.Size != int64(len(raw)) || !strings.Contains(spec.URL, "/v2026.12.05/") {
		t.Fatalf("release asset was not preferred: %+v", spec)
	}
	cached := onnxrt.ArchivePath(svgRuntimeCache(dir), spec)
	if err := os.MkdirAll(filepath.Dir(cached), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(archive, cached); err != nil {
		t.Fatal(err)
	}
	if _, err := SVGServer(t.Context(), dir, "vulkan", nil); err == nil {
		t.Fatal("conversion lookup installed an unprepared archive")
	}
	installed, err := SVGServer(t.Context(), dir, "vulkan", func(onnxrt.DownloadStatus) {})
	if err != nil || !SVGServerPresent(dir, "vulkan") {
		t.Fatalf("setup failed: %v", err)
	}
	reused, err := SVGServer(t.Context(), dir, "vulkan", nil)
	if err != nil || reused != installed {
		t.Fatalf("installed package was not reused: %+v, %v", reused, err)
	}
}

func TestSVGSourceBuildSelectsPinnedVulkanPackage(t *testing.T) {
	if runtime.GOARCH != "amd64" || (runtime.GOOS != "linux" && runtime.GOOS != "windows") || svgRuntimeRelease != "" {
		t.Skip("checks a Linux or Windows x64 source build with no linked package")
	}
	spec, ok := installedSVGAsset("vulkan")
	if !ok || !strings.HasSuffix(spec.URL, "/svg-runtime-"+runtime.GOOS+"-amd64.zip") {
		t.Fatalf("source build has no matching Vulkan package: %+v", spec)
	}
	if err := onnxrt.ValidateAssetSpec(spec); err != nil {
		t.Fatal(err)
	}
}

func TestSVGCUDASelectsCompatibleDevice(t *testing.T) {
	uuid, family := pickSVGCUDADevice("GPU-disabled, 12.0, 16384, 4000\nGPU-turing, 7.5, 6144, 5700\nGPU-selected, 8.6, 8192, 7000\nGPU-unsupported, 8.7, 8192, 7150")
	if uuid != "GPU-selected" || family != "ampere" {
		t.Fatalf("selected %q, %q", uuid, family)
	}
	uuid, family = pickSVGCUDADevice("GPU-small, 8.6, 4999, 4900\nGPU-busy, 8.6, 5120, 4499\nGPU-five, 7.5, 5120, 4500")
	if uuid != "GPU-five" || family != "turing" {
		t.Fatalf("5 GB admission selected %q, %q", uuid, family)
	}
	for family := range svgCUDAEngines {
		if err := onnxrt.ValidateAssetSpec(svgCUDAEngine(family)); err != nil {
			t.Error(err)
		}
	}
	if err := onnxrt.ValidateAssetSpec(svgCUDALibraries); err != nil {
		t.Error(err)
	}
}
