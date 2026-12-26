package svggen

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"aurago/internal/decisions"
	"aurago/internal/llamacpp"
	"aurago/internal/onnxrt"

	"golang.org/x/image/draw"
)

func TestWaitReadyImmediateAndBoundedGrace(t *testing.T) {
	var healthy atomic.Bool
	healthy.Store(true)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/health" || !healthy.Load() {
			http.Error(w, "loading", http.StatusServiceUnavailable)
		}
	}))
	defer server.Close()
	never := make(chan struct{})

	for _, tc := range []struct {
		name  string
		after int // ready() turns true on this call; 0: never
		calls func(int) bool
	}{
		{"no report check", -1, func(n int) bool { return n == 0 }},
		{"report already there", 1, func(n int) bool { return n == 1 }},
		{"report arrives during the grace window", 3, func(n int) bool { return n == 3 }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			var ready func() bool
			if tc.after > 0 {
				ready = func() bool { calls++; return calls >= tc.after }
			}
			if err := waitReady(t.Context(), server.Client(), server.URL, never, ready); err != nil || !tc.calls(calls) {
				t.Fatalf("err=%v after %d report checks", err, calls)
			}
		})
	}

	t.Run("missing report ends the grace window", func(t *testing.T) {
		calls := 0
		start := time.Now()
		err := waitReady(t.Context(), server.Client(), server.URL, never, func() bool { calls++; return false })
		if elapsed := time.Since(start); err != nil || calls < 2 || elapsed < 250*time.Millisecond || elapsed > 10*time.Second {
			t.Fatalf("err=%v calls=%d elapsed=%v", err, calls, elapsed)
		}
	})

	t.Run("exited process", func(t *testing.T) {
		healthy.Store(false)
		defer healthy.Store(true)
		done := make(chan struct{})
		close(done)
		if err := waitReady(t.Context(), server.Client(), server.URL, done, nil); !errors.Is(err, ErrRuntime) {
			t.Fatalf("err=%v", err)
		}
	})

	t.Run("cancelled", func(t *testing.T) {
		healthy.Store(false)
		defer healthy.Store(true)
		ctx, cancel := context.WithCancel(t.Context())
		cancel()
		if err := waitReady(ctx, server.Client(), server.URL, never, nil); !errors.Is(err, ErrRuntime) {
			t.Fatalf("err=%v", err)
		}
	})
}

func TestCachingResolverKeepsOnlyOpenedBackends(t *testing.T) {
	opened := map[string]int{}
	cudaReady := false
	resolve := cachingResolver(func(_ context.Context, _ string, backend string, _ func(onnxrt.DownloadStatus)) (llamacpp.SVGRuntime, error) {
		opened[backend]++
		if backend == "cuda" && !cudaReady {
			return llamacpp.SVGRuntime{}, llamacpp.ErrPreparedRuntime
		}
		return llamacpp.SVGRuntime{Path: backend + "-server"}, nil
	})
	busy := true
	probe := func(_ context.Context, exe llamacpp.SVGRuntime, backend string) (Device, error) {
		device := Device{Backend: backend, id: "Dev", TotalMiB: 8192, FreeMiB: 8000}
		if busy {
			device.FreeMiB = 10
			return device, ErrVRAMBusy
		}
		return device, nil
	}
	// First probe of a conversion: CUDA does not open, Vulkan does, memory is busy.
	if _, _, err := probeRuntimeWith(t.Context(), "data", nil, nil, nil, resolve, probe); !errors.Is(err, ErrVRAMBusy) {
		t.Fatalf("first probe: %v", err)
	}
	// Memory was freed meanwhile: the Vulkan runtime is not opened (hashed) again.
	busy = false
	exe, _, err := probeRuntimeWith(t.Context(), "data", nil, nil, nil, resolve, probe)
	if err != nil || exe.Path != "vulkan-server" {
		t.Fatalf("second probe: %+v, %v", exe, err)
	}
	if opened["vulkan"] != 1 || opened["cuda"] != 2 {
		t.Fatalf("opened %v, want vulkan once and the unopened cuda retried", opened)
	}
	// Once CUDA opens it is remembered too.
	cudaReady = true
	probeRuntimeWith(t.Context(), "data", nil, nil, nil, resolve, probe)
	probeRuntimeWith(t.Context(), "data", nil, nil, nil, resolve, probe)
	if opened["cuda"] != 3 || opened["vulkan"] != 1 {
		t.Fatalf("opened %v", opened)
	}
}

func TestProbeRuntimeWaitsOnTheVerifiedBackend(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		resolved, probed := 0, 0
		resolve := func(_ context.Context, _ string, backend string, _ func(onnxrt.DownloadStatus)) (llamacpp.SVGRuntime, error) {
			if backend == "cuda" {
				return llamacpp.SVGRuntime{}, llamacpp.ErrPreparedRuntime
			}
			resolved++
			return llamacpp.SVGRuntime{Path: "vulkan-server"}, nil
		}
		probe := func(context.Context, llamacpp.SVGRuntime, string) (Device, error) {
			probed++
			if probed < 3 {
				return Device{Backend: "vulkan", TotalMiB: 8192, FreeMiB: probed}, ErrVRAMBusy
			}
			return Device{Backend: "vulkan", TotalMiB: 8192, FreeMiB: 6000}, nil
		}
		exe, device, err := probeRuntimeWith(t.Context(), "data", nil, nil, func(Device) {}, resolve, probe)
		if err != nil || exe.Path != "vulkan-server" || device.FreeMiB != 6000 || resolved != 1 {
			t.Fatalf("exe=%+v device=%+v err=%v resolved=%d probed=%d", exe, device, err, resolved, probed)
		}
	})
}

func TestServerArgs(t *testing.T) {
	for _, tc := range []struct{ cpus, want int }{{0, 1}, {1, 1}, {2, 1}, {8, 4}, {16, 8}, {64, 8}} {
		if got := svgThreads(tc.cpus); got != tc.want {
			t.Errorf("svgThreads(%d) = %d, want %d", tc.cpus, got, tc.want)
		}
	}
	args := serverArgs("root", "4242", Device{id: "Vulkan1"}, 24576, "--no-warmup")
	joined := " " + strings.Join(args, " ") + " "
	for _, want := range []string{
		" --device Vulkan1 ", " --mmproj-device Vulkan1 ", " --n-gpu-layers 999 ", " --split-mode none ",
		" --ctx-size 24576 ", " --flash-attn on ", " --no-context-shift ", " --parallel 1 ", " --port 4242 ",
	} {
		if !strings.Contains(joined, want) {
			t.Errorf("missing %q in %v", want, args)
		}
	}
	if args[len(args)-1] != "--no-warmup" || !slices.Contains(args, "--threads-batch") {
		t.Errorf("extra flag or thread settings missing: %v", args)
	}
	if without := serverArgs("root", "1", Device{}, 16384); slices.Contains(without, "--no-warmup") {
		t.Error("production arguments carry an experiment flag")
	}
}

var (
	refSVGID      = regexp.MustCompile(`^[a-zA-Z0-9_.-]{1,128}$`)
	refSVGMeasure = regexp.MustCompile(`^[0-9.,eE% +\-\s]+(?:px|pt|em)?$`)
	refSVGPath    = regexp.MustCompile(`^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$`)
	refSVGName    = regexp.MustCompile(`^[a-zA-Z0-9_, '"-]{1,120}$`)
)

func TestSVGValidatorsMatchOriginalRegexes(t *testing.T) {
	check := func(s string) {
		t.Helper()
		if got, want := validSVGID(s), refSVGID.MatchString(s); got != want {
			t.Fatalf("validSVGID(%q) = %v, want %v", s, got, want)
		}
		if got, want := validSVGName(s), refSVGName.MatchString(s); got != want {
			t.Fatalf("validSVGName(%q) = %v, want %v", s, got, want)
		}
		if got, want := validSVGPath(s), refSVGPath.MatchString(s); got != want {
			t.Fatalf("validSVGPath(%q) = %v, want %v", s, got, want)
		}
		if got, want := validSVGMeasure(s), refSVGMeasure.MatchString(s); got != want {
			t.Fatalf("validSVGMeasure(%q) = %v, want %v", s, got, want)
		}
	}
	for _, s := range []string{
		"", " ", "a", "em", "px", "pt", "5em", "5e", "5ee", "5eem", "e", "ee", "5 em", "5px ", "px5", "5pxx", "1e5pt", "-.5em",
		"M0 0L1 1z", "M\v0", "a\nb", "a\u00e9", "\u00e9", "id-1_x.y", "'\"", "a b", "5%", "5%px", "1,2 3,4", "a\x00", "10 \t 5",
		strings.Repeat("a", 119), strings.Repeat("a", 120), strings.Repeat("a", 121),
		strings.Repeat("a", 127), strings.Repeat("a", 128), strings.Repeat("a", 129),
	} {
		check(s)
	}
	const alphabet = "aZ09_.- ,'\"eEmpxt\n\t\f\r\v+%/MLz\u00e9\x00"
	runes := []rune(alphabet)
	random := rand.New(rand.NewSource(1))
	for i := 0; i < 40000; i++ {
		var sb strings.Builder
		for n := random.Intn(8); n > 0; n-- {
			sb.WriteRune(runes[random.Intn(len(runes))])
		}
		check(sb.String())
	}
}

// prepareImageReference is the plate preparation before the opaque and same-size shortcuts.
func prepareImageReference(t *testing.T, data []byte) []byte {
	t.Helper()
	source, format, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	if format == "jpeg" {
		source = decisions.OrientImage(source, data)
	}
	src := source.Bounds()
	long := max(src.Dx(), src.Dy())
	width := max(1, (src.Dx()*encoderSize+long/2)/long)
	height := max(1, (src.Dy()*encoderSize+long/2)/long)
	left, top := (encoderSize-width)/2, (encoderSize-height)/2
	area := image.Rect(left, top, left+width, top+height)
	canvas := image.NewRGBA(image.Rect(0, 0, encoderSize, encoderSize))
	draw.Draw(canvas, canvas.Bounds(), image.NewUniform(color.Gray{Y: 127}), image.Point{}, draw.Src)
	draw.Draw(canvas, area, image.White, image.Point{}, draw.Src)
	draw.CatmullRom.Scale(canvas, area, source, src, draw.Over, nil)
	var buf bytes.Buffer
	if err := (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&buf, canvas); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestPrepareImageShortcutsMatchReference(t *testing.T) {
	soft := benchRaster(640, 480, 255)
	for y := 0; y < 480; y += 3 {
		for x := 0; x < 640; x += 5 {
			soft.SetNRGBA(x, y, color.NRGBA{R: 200, G: 10, B: 30, A: uint8(x % 251)})
		}
	}
	for name, data := range map[string][]byte{
		"opaque jpeg":             benchJPEG(t, benchRaster(1200, 800, 255)),
		"opaque jpeg portrait":    benchJPEG(t, benchRaster(300, 700, 255)),
		"opaque png":              benchPNG(t, benchRaster(1200, 800, 255)),
		"small opaque png":        benchPNG(t, benchRaster(300, 200, 255)),
		"transparent png":         benchPNG(t, benchRaster(1200, 800, 128)),
		"soft edges":              benchPNG(t, soft),
		"2048 opaque png":         benchPNG(t, benchRaster(2048, 2048, 255)),
		"2048 transparent png":    benchPNG(t, benchRaster(2048, 2048, 100)),
		"wide 2048 opaque png":    benchPNG(t, benchRaster(2048, 512, 255)),
		"wide 2048 soft edge png": benchPNG(t, benchRaster(2048, 512, 40)),
	} {
		t.Run(name, func(t *testing.T) {
			got, _, err := prepareImage(data)
			if err != nil {
				t.Fatal(err)
			}
			if want := prepareImageReference(t, data); !bytes.Equal(got, want) {
				gotImg, err1 := png.Decode(bytes.NewReader(got))
				wantImg, err2 := png.Decode(bytes.NewReader(want))
				if err1 != nil || err2 != nil {
					t.Fatalf("decode: %v, %v", err1, err2)
				}
				if !reflect.DeepEqual(gotImg.(*image.RGBA).Pix, wantImg.(*image.RGBA).Pix) {
					t.Fatal("plate differs from the reference preparation")
				}
				t.Fatal("pixels equal, but the PNG bytes differ")
			}
		})
	}
}

func TestEncodeCompletionRequestMatchesProtocol(t *testing.T) {
	random := rand.New(rand.NewSource(7))
	for _, size := range []int{0, 1, 2, 3, 4, 100, 1<<16 + 1} {
		raw := make([]byte, size)
		for i := range raw {
			raw[i] = byte(random.Intn(256))
		}
		for _, marker := range []string{"<__media_x__>", "<__media \"q\" \\ \u2028 </svg> é__>"} {
			body, err := encodeCompletionRequest(marker, raw, 22000)
			if err != nil {
				t.Fatal(err)
			}
			var got map[string]any
			if err := json.Unmarshal(body, &got); err != nil {
				t.Fatalf("size %d: invalid JSON: %v", size, err)
			}
			want, err := json.Marshal(map[string]any{
				"prompt": map[string]any{
					"prompt_string":   marker + " SVG:",
					"multimodal_data": []string{base64.StdEncoding.EncodeToString(raw)},
				},
				"temperature": 0, "n_predict": 22000, "cache_prompt": false, "stream": true,
				"stop": []string{"</svg>"},
			})
			if err != nil {
				t.Fatal(err)
			}
			var wantMap map[string]any
			if err := json.Unmarshal(want, &wantMap); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(got, wantMap) {
				t.Fatalf("size %d: request differs from the protocol:\n%s", size, body[:min(len(body), 300)])
			}
		}
	}
}

func TestVerifyModelAssets(t *testing.T) {
	root := t.TempDir()
	if err := verifyModelAssets(t.Context(), root); !errors.Is(err, ErrModel) {
		t.Fatalf("missing files: %v", err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := verifyModelAssets(ctx, root); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled: %v", err)
	}
}
