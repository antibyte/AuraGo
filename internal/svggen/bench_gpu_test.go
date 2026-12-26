package svggen

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"aurago/internal/llamacpp"
)

// gpuVariant is one set of extra llama-server flags. need lists text that the runtime's
// --help must contain, otherwise the variant is skipped as unsupported.
type gpuVariant struct {
	name string
	args []string
	need []string
}

func gpuVariants() []gpuVariant {
	noWarmup := gpuVariant{"no_warmup", []string{"--no-warmup"}, []string{"--no-warmup"}}
	sampling := gpuVariant{"backend_sampling", []string{"--backend-sampling"}, []string{"--backend-sampling"}}
	ubatch := gpuVariant{"ubatch_1024", []string{"--batch-size", "2048", "--ubatch-size", "1024"}, []string{"--ubatch-size"}}
	spec := func(kind string) gpuVariant {
		return gpuVariant{"spec_" + strings.ReplaceAll(kind, "-", "_"),
			[]string{"--spec-type", kind, "--spec-draft-n-max", "16"}, []string{"--spec-type", kind}}
	}
	combined := gpuVariant{name: "combined"}
	for _, v := range []gpuVariant{noWarmup, sampling, ubatch, spec("ngram-simple")} {
		combined.args = append(combined.args, v.args...)
		combined.need = append(combined.need, v.need...)
	}
	return []gpuVariant{
		{name: "baseline"},
		noWarmup,
		{"verbosity_2", []string{"--verbosity", "2"}, nil},
		sampling,
		{"kv_q8", []string{"--cache-type-k", "q8_0", "--cache-type-v", "q8_0"}, []string{"--cache-type-k"}},
		ubatch,
		spec("ngram-simple"), spec("ngram-mod"), spec("ngram-map-k4v"),
		combined,
	}
}

type gpuTiming struct {
	startup, firstToken, generation, total time.Duration
	svg                                    string
	err                                    error
}

// TestBenchmarkSVGMagicGPUFlags times llama-server flag experiments on the local GPU. It
// needs the prepared runtime and models of TestRealSVGMagicGPU and
// AURAGO_SVG_BENCH_FLAGS=1. Every variant converts the same plate with the same limits as
// production, so the SVG text of a variant can be compared with the baseline.
//
//	AURAGO_SVG_SMOKE_DATA=<data dir> AURAGO_SVG_BENCH_FLAGS=1 [AURAGO_SVG_BENCH_RUNS=3] [AURAGO_SVG_SMOKE_FIXTURES=1] \
//	  go test ./internal/svggen -run '^TestBenchmarkSVGMagicGPUFlags$' -v -count=1 -timeout 60m
func TestBenchmarkSVGMagicGPUFlags(t *testing.T) {
	dir := os.Getenv("AURAGO_SVG_SMOKE_DATA")
	if dir == "" || os.Getenv("AURAGO_SVG_BENCH_FLAGS") != "1" {
		t.Skip("set AURAGO_SVG_SMOKE_DATA and AURAGO_SVG_BENCH_FLAGS=1 to time llama-server flag variants")
	}
	runs := 1
	if n, err := strconv.Atoi(os.Getenv("AURAGO_SVG_BENCH_RUNS")); err == nil && n > 0 {
		runs = n
	}
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Minute)
	defer cancel()
	if err := verifyModelAssets(ctx, modelRoot(dir)); err != nil {
		t.Fatalf("models are not installed or do not match their pins: %v", err)
	}
	exe, device, err := probeRuntime(ctx, dir, nil, nil, nil)
	if err != nil {
		t.Fatalf("no prepared GPU runtime (run TestRealSVGMagicGPU first): %v", err)
	}
	helpCmd := runtimeCommand(ctx, exe, "--help")
	help, err := helpCmd.CombinedOutput()
	if err != nil && len(help) == 0 {
		t.Fatalf("llama-server --help: %v", err)
	}
	helpText := string(help)
	contextSize, tokens := generationLimits(device.FreeMiB)
	t.Logf("%s %s, %d MiB total, %d MiB free, context %d, %d tokens", device.Backend, device.Name, device.TotalMiB, device.FreeMiB, contextSize, tokens)

	fixtures := map[string][]byte{"logo": gpuLogoPNG(t)}
	if os.Getenv("AURAGO_SVG_SMOKE_FIXTURES") == "1" {
		fixtures["diagram"] = gpuDiagramPNG(t)
		photo, err := os.ReadFile(filepath.Join("..", "..", "assets", "media_samples", "astronaut.jpeg"))
		if err != nil {
			t.Fatal(err)
		}
		fixtures["photo"] = photo
	}
	for name, input := range fixtures {
		plate, area, err := prepareImage(input)
		if err != nil {
			t.Fatal(err)
		}
		t.Run(name, func(t *testing.T) {
			var baseline string
			for _, variant := range gpuVariants() {
				if missing := unsupportedFlag(helpText, variant.need); missing != "" {
					t.Logf("%-18s skipped, the runtime does not list %q", variant.name, missing)
					continue
				}
				for run := 1; run <= runs; run++ {
					timing := timeVariant(ctx, exe, device, modelRoot(dir), plate, contextSize, tokens, variant.args)
					verdict := "n/a"
					valid := false
					if timing.err == nil {
						_, svgErr := safeSVG(timing.svg, area)
						valid = svgErr == nil
						switch {
						case variant.name == "baseline" && run == 1:
							baseline, verdict = timing.svg, "baseline"
						case timing.svg == baseline:
							verdict = "identical"
						default:
							verdict = "differs"
						}
					}
					t.Logf("%-18s run %d: startup %6d ms, first token %6d ms, generation %6d ms, total %6d ms, %7d bytes, valid=%v, %s, err=%v",
						variant.name, run, timing.startup.Milliseconds(), timing.firstToken.Milliseconds(),
						timing.generation.Milliseconds(), timing.total.Milliseconds(), len(timing.svg), valid, verdict, timing.err)
				}
			}
		})
	}
}

func unsupportedFlag(help string, need []string) string {
	for _, want := range need {
		if !strings.Contains(help, want) {
			return want
		}
	}
	return ""
}

// timeVariant runs one conversion and measures when the server became ready, when the
// first draft arrived and how long the rest took.
func timeVariant(ctx context.Context, exe llamacpp.SVGRuntime, device Device, root string, plate []byte, contextSize, tokens int, extra []string) gpuTiming {
	var timing gpuTiming
	start := time.Now()
	var generating, first time.Time
	job := modelJob{
		exe: exe, device: device, root: root, png: plate,
		update: func(state string, _ Device) {
			if state == "generating" && generating.IsZero() {
				generating = time.Now()
			}
		},
		preview:   func(string) { first = firstTime(first) },
		extraArgs: extra,
	}
	timing.svg, timing.err = job.generate(ctx, contextSize, tokens, func() { first = firstTime(first) })
	end := time.Now()
	timing.total = end.Sub(start)
	if !generating.IsZero() {
		timing.startup = generating.Sub(start)
		timing.generation = end.Sub(generating)
		if !first.IsZero() {
			timing.firstToken = first.Sub(generating)
		}
	}
	return timing
}

func firstTime(t time.Time) time.Time {
	if t.IsZero() {
		return time.Now()
	}
	return t
}

func gpuLogoPNG(t *testing.T) []byte {
	t.Helper()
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
	return encodeTestPNG(t, raster)
}

func gpuDiagramPNG(t *testing.T) []byte {
	t.Helper()
	diagram := image.NewRGBA(image.Rect(0, 0, 384, 256))
	draw.Draw(diagram, diagram.Bounds(), image.White, image.Point{}, draw.Src)
	draw.Draw(diagram, image.Rect(60, 110, 325, 117), image.Black, image.Point{}, draw.Src)
	for _, x := range []int{40, 260} {
		box := image.Rect(x, 75, x+90, 150)
		draw.Draw(diagram, box, image.NewUniform(color.RGBA{R: 18, G: 63, B: 145, A: 255}), image.Point{}, draw.Src)
	}
	return encodeTestPNG(t, diagram)
}

func encodeTestPNG(t *testing.T, img image.Image) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}
