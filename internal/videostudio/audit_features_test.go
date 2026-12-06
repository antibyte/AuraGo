package videostudio

import (
	"context"
	"errors"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestChromaKeyBeforeBlurAndVignettePreservesAlpha(t *testing.T) {
	clip := effectTestClip(30,
		EffectInstance{ID: "chroma_key", On: true, Params: map[string]any{"color": "#00ff00", "similarity": 0.25, "blend": 0.05}},
		EffectInstance{ID: "blur", On: true, Params: map[string]any{"radius": 0.05}},
		EffectInstance{ID: "vignette", On: true, Params: map[string]any{"strength": 0.5, "softness": 0.4}},
	)
	chain := effectTestChain(clip, false, nil)
	blurSpec, ok := EffectByID("blur")
	if !ok {
		t.Fatal("missing blur spec")
	}
	vigSpec, ok := EffectByID("vignette")
	if !ok {
		t.Fatal("missing vignette spec")
	}
	blurIn := chain.entryInput(1, blurSpec)
	if !blurIn.alphaBelowFull() {
		t.Fatal("blur after enabled chroma_key must report alphaBelowFull() == true")
	}
	blurStage := buildBlurEffect(blurIn)
	if !strings.Contains(partFilters(blurStage.parts), "gblur") {
		t.Fatalf("expected gblur stage, got %q", partFilters(blurStage.parts))
	}
	vigIn := chain.entryInput(2, vigSpec)
	if !vigIn.alphaBelowFull() {
		t.Fatal("vignette after enabled chroma_key must report alphaBelowFull() == true")
	}
	vigStage := buildVignetteEffect(vigIn)
	if !strings.Contains(partFilters(vigStage.parts), "vignette") {
		t.Fatalf("expected vignette stage, got %q", partFilters(vigStage.parts))
	}
}

func TestCoverBoundForPictureClampsSmallSide(t *testing.T) {
	if got := coverClampMinSide(100, 100, 0.1, 0.01); got != minClampSide {
		t.Fatalf("coverClampMinSide(100,100,0.1,0.01) = %d, want %d", got, minClampSide)
	}
	w, h := coverBoundForPicture([]int{320}, []int{180}, 320, 180, 0.5, 2.0, 1920, 1080)
	if w < 320 || h < 180 || w%2 != 0 || h%2 != 0 {
		t.Fatalf("coverBoundForPicture = (%d,%d), want positive even >= (320,180)", w, h)
	}
}

func TestFFmpegFilterNamesExactTokenMatch(t *testing.T) {
	present := ffmpegFilterNames(" .. gblur            V->V       Gaussian blur.\n TSC xfade_opencl    VV->V      OpenCL xfade.\n TS  loudnorm        A->A       EBU R128 loudness normalization.\n")
	if !present["gblur"] {
		t.Fatal("expected gblur to be present")
	}
	if !present["loudnorm"] {
		t.Fatal("expected loudnorm to be present")
	}
	if present["blur"] {
		t.Fatal("gblur must not match blur substring")
	}
	if present["xfade"] {
		t.Fatal("xfade_opencl must not match xfade substring")
	}
}

func TestRenderFrameCapabilityRejection(t *testing.T) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg is not installed")
	}
	origCmd := capabilityCommand
	defer func() {
		capabilityCommand = origCmd
		capabilityMemo.Lock()
		capabilityMemo.entries = make(map[capabilityKey][]string)
		capabilityMemo.Unlock()
	}()
	capabilityMemo.Lock()
	capabilityMemo.entries = make(map[capabilityKey][]string)
	capabilityMemo.Unlock()
	capabilityCommand = func(ctx context.Context, path string, args ...string) ([]byte, error) {
		if len(args) >= 2 && args[1] == "-filters" {
			return []byte(" TS gblur V->V blur\n"), nil
		}
		return []byte("transition <int> dissolve\n"), nil
	}
	dir := t.TempDir()
	img := filepath.Join(dir, "in.png")
	makeImageFixture(t, context.Background(), ffmpeg, img)
	project := Project{
		Version: CurrentVersion,
		Name:    "Cap check",
		Width:   1280,
		Height:  720,
		FPS:     25,
		Assets:  []Asset{{ID: "i", Name: "in.png", Kind: AssetImage, DurationFrames: 150, Width: 64, Height: 32}},
		Tracks: []Track{{ID: "v1", Name: "Video 1", Kind: TrackVideo, Clips: []Clip{{
			ID: "c1", AssetID: "i", Start: 0, Duration: 25, Width: 1, Height: 1, Opacity: 1, Volume: 1, Fit: FitContain,
			Effects: []EffectInstance{{ID: "lut", On: true, Params: map[string]any{"lut": "builtin:warm", "intensity": 1.0}}},
		}}}},
	}
	err = RenderFrame(context.Background(), FrameOptions{
		FFmpegPath: ffmpeg,
		Project:    project,
		AssetPaths: map[string]string{"i": img},
		Output:     filepath.Join(dir, "out.png"),
		Frame:      0,
	})
	if !errors.Is(err, ErrFeatureUnavailable) {
		t.Fatalf("RenderFrame() error = %v, want ErrFeatureUnavailable", err)
	}
}

func TestRenderWithOptionsQualityNormalizeAndAudioOnly(t *testing.T) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg is not installed")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	dir := t.TempDir()
	vidPath := filepath.Join(dir, "v.mp4")
	audPath := filepath.Join(dir, "a.wav")
	makeVideoFixture(t, ctx, ffmpeg, vidPath, "red")
	makeAudioFixture(t, ctx, ffmpeg, audPath)

	silentProject := Project{
		Version: CurrentVersion,
		Name:    "Silent",
		Width:   1280,
		Height:  720,
		FPS:     30,
		Assets:  []Asset{{ID: "v", Name: "v.mp4", Kind: AssetVideo, DurationFrames: 30, Width: 64, Height: 32, HasAudio: false}},
		Tracks:  []Track{{ID: "v1", Name: "Video 1", Kind: TrackVideo, Clips: []Clip{{ID: "c1", AssetID: "v", Start: 0, Duration: 30, Width: 1, Height: 1, Opacity: 1, Volume: 1, Fit: FitContain}}}},
	}
	err = RenderWithOptions(ctx, RenderOptions{
		FFmpegPath: ffmpeg,
		Project:    silentProject,
		AssetPaths: map[string]string{"v": vidPath},
		Output:     filepath.Join(dir, "silent.m4a"),
		AudioOnly:  true,
	})
	if !errors.Is(err, ErrNoAudioToRender) {
		t.Fatalf("AudioOnly on silent project = %v, want ErrNoAudioToRender", err)
	}

	audioProject := silentProject
	audioProject.Assets = append(audioProject.Assets, Asset{ID: "a", Name: "a.wav", Kind: AssetAudio, DurationFrames: 60, HasAudio: true})
	audioProject.Tracks = append(audioProject.Tracks, Track{ID: "a1", Name: "Audio 1", Kind: TrackAudio, Clips: []Clip{{ID: "ca", AssetID: "a", Start: 0, Duration: 30, Width: 1, Height: 1, Opacity: 1, Volume: 1}}})

	m4aOut := filepath.Join(dir, "out.m4a")
	err = RenderWithOptions(ctx, RenderOptions{
		FFmpegPath:     ffmpeg,
		Project:        audioProject,
		AssetPaths:     map[string]string{"v": vidPath, "a": audPath},
		Output:         m4aOut,
		AudioBitrate:   "256k",
		NormalizeAudio: true,
		AudioOnly:      true,
	})
	if err != nil {
		t.Fatalf("RenderWithOptions(AudioOnly) failed: %v", err)
	}
	probed, err := Probe(ctx, ffmpeg, m4aOut)
	if err != nil {
		t.Fatalf("Probe(m4a) failed: %v", err)
	}
	if probed.Kind != AssetAudio || !probed.HasAudio {
		t.Fatalf("probed audio-only output = %+v, want AssetAudio with audio", probed)
	}

	mp4Out := filepath.Join(dir, "draft.mp4")
	err = RenderWithOptions(ctx, RenderOptions{
		FFmpegPath:   ffmpeg,
		Project:      audioProject,
		AssetPaths:   map[string]string{"v": vidPath, "a": audPath},
		Output:       mp4Out,
		Quality:      "draft",
		AudioBitrate: "128k",
	})
	if err != nil {
		t.Fatalf("RenderWithOptions(draft) failed: %v", err)
	}
	probedVid, err := Probe(ctx, ffmpeg, mp4Out)
	if err != nil || probedVid.Kind != AssetVideo || !probedVid.HasAudio {
		t.Fatalf("probed draft mp4 = (%+v, %v), want AssetVideo with audio", probedVid, err)
	}
}
