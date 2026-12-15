package svggen

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

func TestPrepareSVGImage(t *testing.T) {
	sample := image.NewNRGBA(image.Rect(0, 0, 80, 40))
	sample.Set(40, 20, color.NRGBA{R: 255, A: 255})
	var input bytes.Buffer
	if err := png.Encode(&input, sample); err != nil {
		t.Fatal(err)
	}
	prepared, area, err := prepareImage(input.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	if want := image.Rect(0, 512, 2048, 1536); area != want {
		t.Fatalf("picture area %v, want %v", area, want)
	}
	decoded, err := png.Decode(bytes.NewReader(prepared))
	if err != nil {
		t.Fatal(err)
	}
	if got := color.GrayModel.Convert(decoded.At(0, 0)); got != (color.Gray{Y: 127}) {
		t.Errorf("padding = %v", got)
	}
	if got := color.GrayModel.Convert(decoded.At(0, 512)); got != (color.Gray{Y: 255}) {
		t.Errorf("transparent pixel = %v", got)
	}
	if _, _, err := prepareImage([]byte("<svg/>")); !errors.Is(err, ErrImage) {
		t.Fatalf("SVG input = %v", err)
	}
}

func TestSafeSVG(t *testing.T) {
	area := image.Rect(0, 512, 2048, 1536)
	input := "SVG:\n" + `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
<defs><linearGradient id="paint"><stop offset="0%" stop-color="#abcdef"/></linearGradient></defs>
<path d="M 0 0 L 10 10 Z" fill="url(#paint)"/><text x="10" y="12">4 &amp; 5</text></svg>`
	svg, err := safeSVG(input, area)
	if err != nil || !strings.Contains(svg, `viewBox="0 256 1024 512"`) || !strings.Contains(svg, `4 &amp; 5`) {
		t.Fatalf("SVG=%s err=%v", svg, err)
	}
	for name, child := range map[string]string{
		"script": `<script/>`, "foreign element": `<foreignObject/>`,
		"remote":  `<path fill="url(https://example.invalid/a)" d="M 1 1"/>`,
		"handler": `<rect width="10" height="10" onclick="example"/>`,
		"style":   `<style/>`, "entity": `<text>&unknown;</text>`,
		"missing reference": `<rect fill="url(#missing)" width="10" height="10"/>`,
		"chained reference": `<defs><clipPath id="clip"><rect clip-path="url(#clip)" width="9" height="9"/></clipPath></defs>`,
	} {
		t.Run(name, func(t *testing.T) {
			raw := `<svg viewBox="0 0 1024 1024"><rect width="1" height="1"/>` + child + `</svg>`
			if _, err := safeSVG(raw, area); !errors.Is(err, ErrSVG) {
				t.Fatalf("error %v", err)
			}
		})
	}
	for _, input := range []string{
		`<!DOCTYPE svg><svg viewBox="0 0 20 20"><path d="M 1 1"/></svg>`,
		`<svg viewBox="0 0 20 20"><path d="M 1 1"/>`,
		`<svg viewBox="0 0 20 20"><path d="M 1 1"/></svg><svg viewBox="0 0 20 20"><circle r="1"/></svg>`,
	} {
		if _, err := safeSVG(input, area); !errors.Is(err, ErrSVG) {
			t.Errorf("error %v for %s", err, input)
		}
	}
}

func TestSVGDeviceAdmission(t *testing.T) {
	devices := "ggml_vulkan: 0 = integrated | uma: 1 |\nggml_vulkan: 1 = discrete | uma: 0 |\nggml_vulkan: 2 = busy | uma: 0 |\n" +
		"  Vulkan0: integrated (32551 MiB, 32551 MiB free)\n  Vulkan1: discrete (5120 MiB, 4500 MiB free)\n  Vulkan2: busy (12288 MiB, 3000 MiB free)"
	device, err := availableDevice(devices, "vulkan", "")
	if err != nil || device.id != "Vulkan1" || device.FreeMiB != 4500 {
		t.Fatalf("device=%+v err=%v", device, err)
	}
	if _, err := availableDevice(devices, "cuda", ""); !errors.Is(err, ErrNoGPU) {
		t.Errorf("CUDA error=%v", err)
	}
	if _, err := availableDevice(strings.ReplaceAll(devices, "4500", "4499"), "vulkan", ""); Code(err) != "vram_busy" {
		t.Errorf("busy device error=%v, code=%s", err, Code(err))
	}
	log := "offloaded 13/13 layers to GPU\nmtmd: using Vulkan1 backend"
	if !gpuOffloaded(log, "Vulkan1") || gpuOffloaded(strings.ReplaceAll(log, "13/13", "12/13"), "Vulkan1") ||
		gpuOffloaded(strings.ReplaceAll(log, "Vulkan1", "CPU"), "Vulkan1") {
		t.Fatal("invalid offload attestation")
	}
}

func TestSVGDeviceAdmissionUsesAMDReservedVRAM(t *testing.T) {
	drmRoot := t.TempDir()
	deviceDir := filepath.Join(drmRoot, "renderD128", "device")
	if err := os.MkdirAll(deviceDir, 0o700); err != nil {
		t.Fatal(err)
	}
	for name, value := range map[string]string{"vendor": "0x1002", "mem_info_vram_total": "8589934592"} {
		if err := os.WriteFile(filepath.Join(deviceDir, name), []byte(value), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	const devices = "ggml_vulkan: 0 = AMD Radeon Graphics (RADV RENOIR) (radv) | uma: 1 | rebar: 1 |\n" +
		"  Vulkan0: AMD Radeon Graphics (RADV RENOIR) (19887 MiB, 5874 MiB free)"
	for _, tc := range []struct {
		name string
		used string
		free int
		err  error
	}{
		{"busy reservation", "8581971968", 7, ErrVRAMBusy},
		{"available reservation", "3221225472", 5120, nil},
		{"Vulkan budget is smaller", "0", 5874, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if err := os.WriteFile(filepath.Join(deviceDir, "mem_info_vram_used"), []byte(tc.used), 0o600); err != nil {
				t.Fatal(err)
			}
			device, err := availableDevice(devices, "vulkan", drmRoot)
			if !errors.Is(err, tc.err) || device.id != "Vulkan0" || device.TotalMiB != 8192 || device.FreeMiB != tc.free {
				t.Fatalf("device=%+v err=%v", device, err)
			}
			if tc.err == ErrVRAMBusy && setupErrorCode(err, setupGPU) != "vram_busy" {
				t.Fatal("an occupied reservation must report a busy GPU")
			}
		})
	}
	if _, err := availableDevice(devices, "vulkan", ""); !errors.Is(err, ErrNoGPU) {
		t.Fatalf("accepted shared memory without a VRAM reservation: %v", err)
	}
	ambiguous := "ggml_vulkan: 1 = Another Radeon (radv) | uma: 0 | rebar: 1 |\n" + devices
	if _, err := availableDevice(ambiguous, "vulkan", drmRoot); !errors.Is(err, ErrNoGPU) {
		t.Fatalf("assigned VRAM with ambiguous Vulkan device identity: %v", err)
	}
	otherDevice := filepath.Join(drmRoot, "renderD129", "device")
	if err := os.MkdirAll(otherDevice, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(otherDevice, "vendor"), []byte("0x1002"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := availableDevice(devices, "vulkan", drmRoot); !errors.Is(err, ErrNoGPU) {
		t.Fatalf("assigned VRAM with ambiguous AMD render nodes: %v", err)
	}
}

func TestSVGCompletionProtocol(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test-key" {
			t.Error("missing loopback credential")
		}
		switch r.URL.Path {
		case "/props":
			_ = json.NewEncoder(w).Encode(map[string]any{"media_marker": "<__media_fixture__>"})
		case "/completion":
			var payload struct {
				Prompt struct {
					Text string   `json:"prompt_string"`
					Data []string `json:"multimodal_data"`
				} `json:"prompt"`
				Temp   int      `json:"temperature"`
				Limit  int      `json:"n_predict"`
				Stop   []string `json:"stop"`
				Stream bool     `json:"stream"`
			}
			if err := json.NewDecoder(r.Body).Decode(&payload); err != nil ||
				payload.Prompt.Text != "<__media_fixture__> SVG:" || len(payload.Prompt.Data) != 1 ||
				payload.Prompt.Data[0] != "cG5n" || payload.Limit != 14000 || payload.Temp != 0 ||
				len(payload.Stop) != 1 || payload.Stop[0] != "</svg>" || !payload.Stream {
				t.Errorf("Unexpected completion request %+v", payload)
			}
			w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
			_, _ = w.Write([]byte("data: {\"content\":\"<svg>\",\"stop\":false}\n\n" +
				"data: {\"stop\":true,\"stop_type\":\"word\",\"stopping_word\":\"</svg>\"}\n\n"))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	var draft string
	svg, err := complete(t.Context(), server.Client(), server.URL, "test-key", []byte("png"), 14000, func(raw string) { draft = raw })
	if err != nil || draft != "<svg>" || svg != "<svg></svg>" {
		t.Fatalf("draft=%s SVG=%s error=%v", draft, svg, err)
	}
}

func TestSVGSlotWaitsForRuntimeExit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var m Manager
		dir := t.TempDir()
		if !m.begin(dir, "generating") {
			t.Fatal("could not acquire the initial slot")
		}
		done := make(chan struct{})
		gpuReleased := make(chan struct{})
		m.releaseGPU = func() { close(gpuReleased) }
		killRequested := make(chan struct{})
		start := time.Now()
		err := stopRuntime(done, func() error {
			close(killRequested)
			return nil
		}, context.Canceled)
		<-killRequested
		var stopping *runtimeStopping
		if time.Since(start) != runtimeStopTimeout || !errors.As(err, &stopping) || !errors.Is(err, context.Canceled) {
			t.Fatalf("shutdown took %v and returned %v", time.Since(start), err)
		}
		m.finish(err)
		select {
		case <-gpuReleased:
			t.Fatal("released GPU reservation before the child exited")
		default:
		}
		if state := m.Status(dir).State; state != "busy" || m.begin(dir, "generating") {
			t.Errorf("unexpected state %q before the child exited", state)
		}
		close(done)
		synctest.Wait()
		select {
		case <-gpuReleased:
		default:
			t.Fatal("GPU reservation remained held after reaping the child")
		}
		if code := m.Status(dir).Error; code != "cancelled" || !m.begin(dir, "generating") {
			t.Fatalf("slot did not recover after exit, status error %q", code)
		}
	})
}

// Opt-in test uses the operator's verified Q4 files and an already prepared GPU runtime.
func TestRealSVGMagicGPU(t *testing.T) {
	dir := os.Getenv("AURAGO_SVG_SMOKE_DATA")
	if dir == "" {
		t.Skip("set AURAGO_SVG_SMOKE_DATA to an installed SVG Magic data directory")
	}
	raster := image.NewRGBA(image.Rect(0, 0, 384, 256))
	for y := 0; y < 256; y++ {
		for x := 0; x < 384; x++ {
			paint := color.RGBA{R: 255, G: 255, B: 255, A: 255}
			if (x-192)*(x-192)+(y-128)*(y-128) < 70*70 {
				paint = color.RGBA{R: 220, A: 255}
			}
			raster.SetRGBA(x, y, paint)
		}
	}
	rasterBytes := func(img image.Image) []byte {
		t.Helper()
		var input bytes.Buffer
		if err := png.Encode(&input, img); err != nil {
			t.Fatal(err)
		}
		return input.Bytes()
	}
	fixtures := map[string][]byte{"logo": rasterBytes(raster)}
	if os.Getenv("AURAGO_SVG_SMOKE_FIXTURES") == "1" {
		diagram := image.NewRGBA(image.Rect(0, 0, 384, 256))
		draw.Draw(diagram, diagram.Bounds(), image.White, image.Point{}, draw.Src)
		draw.Draw(diagram, image.Rect(60, 110, 325, 117), image.Black, image.Point{}, draw.Src)
		for _, x := range []int{40, 260} {
			box := image.Rect(x, 75, x+90, 150)
			draw.Draw(diagram, box, image.NewUniform(color.RGBA{R: 18, G: 63, B: 145, A: 255}), image.Point{}, draw.Src)
		}
		fixtures["diagram"] = rasterBytes(diagram)
		photo, err := os.ReadFile(filepath.Join("..", "..", "assets", "media_samples", "astronaut.jpeg"))
		if err != nil {
			t.Fatal(err)
		}
		fixtures["photo"] = photo
	}
	var manager Manager
	setupCtx, cancel := context.WithTimeout(t.Context(), 5*time.Minute)
	defer cancel()
	if err := manager.Prepare(setupCtx, dir); err != nil {
		t.Fatalf("Automatic GPU setup: %v (status %+v)", err, manager.Status(dir))
	}
	for name, input := range fixtures {
		t.Run(name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), 5*time.Minute)
			defer cancel()
			previews := 0
			svg, err := manager.ConvertWithPreview(ctx, dir, input, func(phase string) { t.Log(phase) }, func(draft string) {
				if !strings.HasPrefix(draft, "<svg ") || !strings.HasSuffix(draft, "</svg>") {
					t.Error("incomplete preview")
				}
				previews++
			})
			t.Logf("%d live previews", previews)
			if err != nil {
				t.Fatalf("GPU conversion: %v (status %+v)", err, manager.Status(dir))
			}
			if !strings.HasPrefix(svg, "<svg ") || !strings.Contains(svg, "</svg>") {
				t.Fatal("missing SVG")
			}
			device := manager.Status(dir).Device
			t.Logf("%s, %d MiB total, %d output bytes", device.Name, device.TotalMiB, len(svg))
		})
	}
}

func TestSVGRejectsAmbiguousGPUForParking(t *testing.T) {
	log := "CUDA0: NVIDIA GPU (8192 MiB, 7200 MiB free)\nCUDA1: NVIDIA GPU (8192 MiB, 7100 MiB free)\n"
	device, err := availableDevice(log, "cuda", "")
	if err != nil || device.SingleAdapter() || device.MatchesAdapter("NVIDIA GPU") {
		t.Fatal(device, err)
	}
}
